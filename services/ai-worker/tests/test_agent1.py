"""Offline unit tests for Modal Agent 1 (trend scanner + playbook synthesiser).

Run: python3 -m unittest discover -s services/ai-worker/tests -p 'test_agent1.py'
No API keys or network access are needed: every test passes an explicit
environment and, for live-source paths, a fake HTTP transport.
"""

from __future__ import annotations

import dataclasses
import json
import random
import re
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from agent1 import run_agent1  # noqa: E402
from agent1 import scanner  # noqa: E402
from agent1.clustering import MAX_TEMPLATES_PER_SONG, cluster_candidates  # noqa: E402
from agent1.models import CATEGORIES, Candidate, ScoredCandidate  # noqa: E402
from agent1.playbook import playbook_filename  # noqa: E402
from agent1.privacy import PII_FIELDS, strip_pii  # noqa: E402
from agent1.recipes import MAX_BROLL_RATIO, validate_recipe  # noqa: E402
from agent1.scoring import (  # noqa: E402
    FRESHNESS_MAX_HOURS,
    FRESHNESS_RELAXED_MAX_HOURS,
    REJECT_LIKE_RATIO_HIGH,
    REJECT_LIKE_RATIO_LOW,
    REJECT_LOW_VOLUME,
    REJECT_STALE,
    apply_sanity_gates,
    primary_score,
    rejection_reason,
    score_candidate,
)
from agent1.sources import HttpRequest, SourceError  # noqa: E402
from agent1.yaml_emit import dump_yaml  # noqa: E402

try:
    import yaml
except ImportError:  # PyYAML is optional; structural checks still run without it.
    yaml = None

NOW = datetime(2026, 7, 10, 12, 0, tzinfo=timezone.utc)
NO_KEYS: dict[str, str] = {}
VIDEO_TEMPLATE_COLUMNS = {
    "id",
    "trend_id",
    "trend_rank",
    "category",
    "title_i18n",
    "target_age_range",
    "theme_i18n",
    "duration_sec",
    "preview_video_url",
    "preview_card_theme",
    "usage_count",
    "recipe_yaml",
    "is_active",
    "updated_at",
}
YAML_BLOCK = re.compile(r"```yaml\n(.*?)\n```", re.DOTALL)


def make_candidate(
    video_id: str = "v1",
    views: int = 100_000,
    likes: int = 10_000,
    age_hours: float = 24.0,
    artist: str = "INNA",
    song: str = "Up",
    category: str = "dans",
) -> Candidate:
    return Candidate(
        platform="tiktok",
        video_id=video_id,
        region="RO",
        song_key=f"{artist.lower()}--{song.lower()}",
        song_title=song,
        artist=artist,
        category=category,
        views=views,
        likes=likes,
        publish_age_hours=age_hours,
    )


def run_offline(**kwargs):
    return run_agent1(now=NOW, environ=NO_KEYS, **kwargs)


class PrimaryScoreTest(unittest.TestCase):
    def test_score_is_views_times_point_one_plus_likes(self):
        self.assertEqual(primary_score(100_000, 10_000), 20_000.0)
        self.assertEqual(primary_score(10_000, 0), 1_000.0)

    def test_velocity_divides_by_age_with_one_hour_floor(self):
        self.assertEqual(score_candidate(make_candidate(age_hours=40.0)).velocity, 500.0)
        self.assertEqual(score_candidate(make_candidate(age_hours=0.25)).velocity, 20_000.0)

    def test_rising_fast_badge_threshold_is_inclusive(self):
        self.assertEqual(score_candidate(make_candidate(age_hours=40.0)).badge, "RISING_FAST")
        self.assertEqual(score_candidate(make_candidate(age_hours=40.1)).badge, "STEADY")


class SanityGateTest(unittest.TestCase):
    def test_volume_floor_is_ten_thousand_views(self):
        self.assertEqual(rejection_reason(make_candidate(views=9_999, likes=500), 72), REJECT_LOW_VOLUME)
        self.assertIsNone(rejection_reason(make_candidate(views=10_000, likes=500), 72))

    def test_authenticity_band_bounds_are_inclusive(self):
        self.assertIsNone(rejection_reason(make_candidate(views=100_000, likes=2_000), 72))
        self.assertIsNone(rejection_reason(make_candidate(views=100_000, likes=45_000), 72))
        self.assertEqual(
            rejection_reason(make_candidate(views=100_000, likes=1_999), 72), REJECT_LIKE_RATIO_LOW
        )
        self.assertEqual(
            rejection_reason(make_candidate(views=100_000, likes=45_001), 72), REJECT_LIKE_RATIO_HIGH
        )

    def test_freshness_gate_rejects_clips_older_than_window(self):
        self.assertIsNone(rejection_reason(make_candidate(age_hours=72.0), 72))
        self.assertEqual(rejection_reason(make_candidate(age_hours=72.01), 72), REJECT_STALE)

    def test_freshness_relaxes_to_168h_when_fresh_pool_is_small(self):
        pool = [make_candidate("fresh"), make_candidate("week-old", age_hours=150.0)]
        report = apply_sanity_gates(pool)
        self.assertEqual(report.freshness_window_hours, FRESHNESS_RELAXED_MAX_HOURS)
        self.assertEqual({s.candidate.video_id for s in report.accepted}, {"fresh", "week-old"})

    def test_freshness_stays_72h_when_200_fresh_clips_exist(self):
        pool = [make_candidate(f"fresh-{i}", song=f"Song {i}") for i in range(200)]
        pool.append(make_candidate("week-old", age_hours=150.0))
        report = apply_sanity_gates(pool)
        self.assertEqual(report.freshness_window_hours, FRESHNESS_MAX_HOURS)
        self.assertEqual(report.rejections, {REJECT_STALE: 1})
        self.assertNotIn("week-old", {s.candidate.video_id for s in report.accepted})

    def test_outliers_are_filtered_and_counted_per_gate(self):
        pool = [
            make_candidate("good"),
            make_candidate("stale", age_hours=200.0),
            make_candidate("tiny", views=4_000, likes=400),
            make_candidate("botted", views=2_000_000, likes=12_000),
            make_candidate("like-farm", views=50_000, likes=30_000),
        ]
        report = apply_sanity_gates(pool)
        self.assertEqual([s.candidate.video_id for s in report.accepted], ["good"])
        self.assertEqual(
            report.rejections,
            {REJECT_LIKE_RATIO_HIGH: 1, REJECT_LIKE_RATIO_LOW: 1, REJECT_LOW_VOLUME: 1, REJECT_STALE: 1},
        )

    def test_gating_order_is_independent_of_input_order(self):
        pool = [
            make_candidate(f"c{i}", views=20_000 + i * 7_919, likes=1_000 + i * 613, age_hours=1 + i * 3)
            for i in range(40)
        ]
        expected = apply_sanity_gates(pool).accepted
        shuffled = pool[:]
        random.Random(7).shuffle(shuffled)
        self.assertEqual(apply_sanity_gates(shuffled).accepted, expected)

    def test_rising_fast_clips_rank_before_higher_scoring_steady_clips(self):
        steady = make_candidate("steady-big", views=300_000, likes=15_000, age_hours=160.0)
        rising = make_candidate("rising-small", views=50_000, likes=5_000, age_hours=5.0)
        ranked = apply_sanity_gates([steady, rising]).accepted
        self.assertEqual([s.candidate.video_id for s in ranked], ["rising-small", "steady-big"])
        self.assertEqual([s.badge for s in ranked], ["RISING_FAST", "STEADY"])


class PiiStripTest(unittest.TestCase):
    RAW = {
        "platform": "TikTok",
        "video_id": "abc",
        "region": "ro",
        "title": "Dans la Costinești cu @ana.pop https://t.co/x ana@example.com",
        "music_title": "Up",
        "music_artist": "INNA",
        "views": "120000",
        "likes": 9000,
        "published_at": "2026-07-10T00:00:00Z",
        "author_handle": "@ana.pop",
        "author_name": "Ana Pop",
        "author_avatar_url": "https://cdn.example.invalid/ana.jpg",
        "comments": [{"author_handle": "@ion", "text": "super"}],
        "source_payload": {"authorMeta": {"name": "ana.pop"}},
    }

    def test_only_allowlisted_public_fields_survive(self):
        candidate = strip_pii(self.RAW, NOW)
        self.assertIsNotNone(candidate)
        field_names = {f.name for f in dataclasses.fields(Candidate)}
        self.assertTrue(field_names.isdisjoint(PII_FIELDS))
        serialized = json.dumps(dataclasses.asdict(candidate), ensure_ascii=False)
        for secret in ("ana.pop", "Ana Pop", "ana.jpg", "@ion", "super", "example.com", "t.co"):
            self.assertNotIn(secret, serialized)
        self.assertEqual((candidate.views, candidate.likes, candidate.publish_age_hours), (120_000, 9_000, 12.0))
        self.assertEqual((candidate.platform, candidate.region, candidate.category), ("tiktok", "RO", "dans"))

    def test_creator_original_sound_is_rejected_to_avoid_leaking_names(self):
        raw = {**self.RAW, "music_title": "original sound - ana.pop", "music_artist": "ana.pop"}
        self.assertIsNone(strip_pii(raw, NOW))

    def test_malformed_records_are_rejected(self):
        for broken in ({"likes": None}, {"views": -1}, {"published_at": "yesterday"}, {"video_id": " "}):
            with self.subTest(broken=broken):
                self.assertIsNone(strip_pii({**self.RAW, **broken}, NOW))

    def test_youtube_titles_are_split_into_artist_and_song(self):
        raw = {**self.RAW, "music_title": None, "music_artist": None, "title": "Delia - Da, mamă (Official Video)"}
        candidate = strip_pii(raw, NOW)
        self.assertEqual((candidate.artist, candidate.song_title), ("Delia", "Da, mamă"))

    def test_pii_is_stripped_before_scoring_and_clustering(self):
        seen_by_clustering = []

        def spy(scored):
            items = tuple(scored)
            seen_by_clustering.extend(items)
            return cluster_candidates(items)

        with mock.patch.object(scanner, "cluster_candidates", side_effect=spy):
            result = run_offline()
        self.assertTrue(seen_by_clustering)
        for item in seen_by_clustering:
            self.assertIsInstance(item, ScoredCandidate)
            self.assertIsInstance(item.candidate, Candidate)
        output = json.dumps(result, ensure_ascii=False)
        for secret in ("demo_fan", "demo_commenter", "demo_friend", "demo_creator", "cdn.example.invalid"):
            self.assertFalse(secret in output, f"PII leaked: {secret}")


class ClusteringTest(unittest.TestCase):
    def test_at_most_three_templates_per_song(self):
        scored = [
            score_candidate(make_candidate(f"v-{category}", category=category, likes=10_000 + i))
            for i, category in enumerate(CATEGORIES)
        ]
        clusters = cluster_candidates(scored)
        self.assertEqual(len(clusters), MAX_TEMPLATES_PER_SONG)
        self.assertEqual(
            [c.category for c in clusters], ["general", "noapte", "mancare"]
        )

    def test_same_song_and_category_merge_into_one_cluster(self):
        scored = [score_candidate(make_candidate("a")), score_candidate(make_candidate("b", likes=5_000))]
        (cluster,) = cluster_candidates(scored)
        self.assertEqual([m.candidate.video_id for m in cluster.members], ["a", "b"])
        self.assertEqual(cluster.total_score, 35_000.0)
        self.assertEqual(cluster.trend_id, "trend-inna-up-dans")

    def test_cluster_count_is_capped(self):
        scored = [score_candidate(make_candidate(f"v{i}", song=f"Song {i}")) for i in range(120)]
        self.assertEqual(len(cluster_candidates(scored)), 100)


class PlaybookTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.result = run_offline()
        cls.markdown = cls.result["playbook_markdown"]
        cls.templates = cls.result["templates"]

    def test_response_matches_spec_shape(self):
        self.assertEqual(
            set(self.result),
            {"playbook_version", "playbook_markdown", "templates", "candidates_scanned", "clusters_selected"},
        )
        self.assertEqual(self.result["playbook_version"], "v20260710T120000Z")
        self.assertEqual(self.result["candidates_scanned"], 18)
        self.assertEqual(self.result["clusters_selected"], len(self.templates))
        self.assertGreater(len(self.templates), 0)

    def test_offline_run_is_deterministic(self):
        self.assertEqual(run_offline(), self.result)

    def test_template_rows_follow_video_templates_contract(self):
        trend_ids = [row["trend_id"] for row in self.templates]
        self.assertEqual(len(set(trend_ids)), len(trend_ids))
        for rank, row in enumerate(self.templates, start=1):
            with self.subTest(trend_id=row["trend_id"]):
                self.assertEqual(set(row), VIDEO_TEMPLATE_COLUMNS)
                self.assertEqual(row["trend_rank"], rank)
                self.assertIn(row["category"], CATEGORIES)
                self.assertIn(row["preview_card_theme"], ("plum", "navy"))
                self.assertEqual(set(row["title_i18n"]), {"ro", "en"})
                self.assertEqual(set(row["theme_i18n"]), {"ro", "en"})
                self.assertEqual(row["recipe_yaml"]["trend_id"], row["trend_id"])
                self.assertLessEqual(row["recipe_yaml"]["broll_slot_rules"]["max_ratio"], MAX_BROLL_RATIO)
                sidecar = row["recipe_yaml"]["sidecar_caption_template"]
                self.assertIs(sidecar["burn_into_video"], False)
                self.assertLessEqual(len(sidecar["hashtags"]), 5)
                self.assertEqual(row["recipe_yaml"]["master_track_gain"], 0.80)
                self.assertEqual(row["recipe_yaml"]["live_crowd_ambience_gain"], 0.20)

    def test_max_three_templates_per_song_in_output(self):
        per_song: dict[str, int] = {}
        for row in self.templates:
            song = row["trend_id"].rsplit("-", 1)[0]
            per_song[song] = per_song.get(song, 0) + 1
        self.assertTrue(all(count <= MAX_TEMPLATES_PER_SONG for count in per_song.values()))
        self.assertNotIn("trend-inna-up-mancare", {row["trend_id"] for row in self.templates})

    def test_markdown_has_frontmatter_bilingual_tips_and_one_recipe_per_trend(self):
        self.assertTrue(self.markdown.startswith("---\nplaybook_version: \"v20260710T120000Z\"\n"))
        self.assertIn("\n---\n\n# StageBuddy Trends Playbook v20260710T120000Z", self.markdown)
        count = len(self.templates)
        self.assertEqual(self.markdown.count("**Sfat (RO):**"), count)
        self.assertEqual(self.markdown.count("**Tip (EN):**"), count)
        self.assertEqual(len(YAML_BLOCK.findall(self.markdown)), count)
        self.assertEqual(self.markdown.count("burn_into_video: false"), count)
        self.assertNotIn("burn_into_video: true", self.markdown)

    @unittest.skipIf(yaml is None, "PyYAML not installed")
    def test_fenced_yaml_recipes_parse_to_stored_recipe_yaml(self):
        blocks = YAML_BLOCK.findall(self.markdown)
        self.assertEqual([yaml.safe_load(b) for b in blocks], [row["recipe_yaml"] for row in self.templates])

    @unittest.skipIf(yaml is None, "PyYAML not installed")
    def test_frontmatter_is_valid_yaml(self):
        frontmatter = yaml.safe_load(self.markdown.split("---\n")[1])
        self.assertEqual(frontmatter["playbook_version"], "v20260710T120000Z")
        self.assertEqual(frontmatter["source_mode"], "sandbox")
        self.assertEqual(frontmatter["clusters_selected"], len(self.templates))
        self.assertEqual(frontmatter["freshness_window_hours"], 168.0)
        self.assertEqual(frontmatter["rejections"]["stale"], 1)

    def test_validate_recipe_rejects_contract_violations(self):
        recipe = self.templates[0]["recipe_yaml"]
        too_much_broll = {**recipe, "broll_slot_rules": {**recipe["broll_slot_rules"], "max_ratio": 0.31}}
        burned = {**recipe, "sidecar_caption_template": {**recipe["sidecar_caption_template"], "burn_into_video": True}}
        for broken in (too_much_broll, burned):
            with self.assertRaises(ValueError):
                validate_recipe(broken)

    def test_playbook_file_is_written_unless_dry_run(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            run_offline(output_dir=out)
            written = out / playbook_filename("v20260710T120000Z")
            self.assertEqual(written.name, "trends_playbook_v20260710T120000Z.md")
            self.assertEqual(written.read_text(encoding="utf-8"), self.markdown)
        with tempfile.TemporaryDirectory() as tmp:
            run_offline(output_dir=Path(tmp), dry_run=True)
            self.assertEqual(list(Path(tmp).iterdir()), [])


class YamlEmitterTest(unittest.TestCase):
    def test_emits_nested_structures_deterministically(self):
        data = {"a": 1, "b": [1, {"c": "x"}], "d": {}, "e": [], "f": None, "g": True}
        self.assertEqual(
            dump_yaml(data),
            'a: 1\nb:\n  - 1\n  - c: "x"\nd: {}\ne: []\nf: null\ng: true\n',
        )

    @unittest.skipIf(yaml is None, "PyYAML not installed")
    def test_tricky_strings_round_trip(self):
        data = {"t": 'Ce: "vibe" #festival — Mâncare, Hartă, Scenă', "n": [0.8, -3], "x": "yes"}
        self.assertEqual(yaml.safe_load(dump_yaml(data)), data)

    def test_rejects_unsupported_types(self):
        with self.assertRaises(TypeError):
            dump_yaml({"when": NOW})


class FakeTransport:
    """Routes requests by host and records them; never touches the network."""

    def __init__(self, routes):
        self.routes = routes
        self.requests: list[HttpRequest] = []

    def __call__(self, request: HttpRequest):
        self.requests.append(request)
        handler = self.routes[urlsplit(request.url).netloc]
        return handler(request)


def youtube_page(request: HttpRequest):
    query = parse_qs(urlsplit(request.url).query)
    region = query["regionCode"][0]
    page = query.get("pageToken", ["p0"])[0]
    published = (NOW - timedelta(hours=10)).isoformat().replace("+00:00", "Z")
    item = {
        "id": f"yt-{region}-{page}",
        "snippet": {
            "title": f"INNA - Up ({region} {page} Official Video)",
            "publishedAt": published,
            "channelTitle": "Private Channel Name",
            "channelId": "UC-private",
            "thumbnails": {"default": {"url": "https://i.ytimg.com/private.jpg"}},
        },
        "statistics": {"viewCount": "500000", "likeCount": "40000", "commentCount": "900"},
    }
    return {"items": [item], "nextPageToken": "p1" if page == "p0" else ""}


class LiveSourceTest(unittest.TestCase):
    def test_youtube_most_popular_music_is_scanned_with_pagination(self):
        transport = FakeTransport({"www.googleapis.com": youtube_page})
        result = run_agent1(
            regions=["ro", "GB"], now=NOW, environ={"YOUTUBE_API_KEY": "k"}, transport=transport
        )
        queries = [parse_qs(urlsplit(r.url).query) for r in transport.requests]
        self.assertEqual(len(queries), 4)
        self.assertEqual({q["chart"][0] for q in queries}, {"mostPopular"})
        self.assertEqual({q["videoCategoryId"][0] for q in queries}, {"10"})
        self.assertEqual([q["regionCode"][0] for q in queries], ["RO", "RO", "GB", "GB"])
        self.assertEqual(result["candidates_scanned"], 4)
        self.assertIn('source_mode: "live"', result["playbook_markdown"])
        self.assertEqual([t["trend_id"] for t in result["templates"]], ["trend-inna-up-general"])
        output = json.dumps(result)
        for secret in ("Private Channel Name", "UC-private", "private.jpg"):
            self.assertNotIn(secret, output)

    def test_bright_data_failure_fails_over_to_apify(self):
        def brightdata_down(_request):
            raise SourceError("api.brightdata.com answered HTTP 503")

        def apify_items(_request):
            return [
                {
                    "id": "tt-1",
                    "text": "Lasere la Costinești @someone",
                    "playCount": 300_000,
                    "diggCount": 30_000,
                    "createTimeISO": (NOW - timedelta(hours=6)).isoformat(),
                    "musicMeta": {"musicName": "Sub pielea mea", "musicAuthor": "Carla's Dreams"},
                    "authorMeta": {"name": "someone", "avatar": "https://x.invalid/a.jpg"},
                }
            ]

        transport = FakeTransport({"api.brightdata.com": brightdata_down, "api.apify.com": apify_items})
        env = {
            "BRIGHTDATA_API_TOKEN": "t",
            "BRIGHTDATA_DATASET_ID": "d",
            "APIFY_TOKEN": "a",
            "APIFY_ACTOR_ID": "clockworks~tiktok-scraper",
        }
        with self.assertLogs("agent1.sources", level="WARNING"):
            result = run_agent1(now=NOW, environ=env, transport=transport)
        self.assertEqual([urlsplit(r.url).netloc for r in transport.requests], ["api.brightdata.com", "api.apify.com"])
        self.assertEqual(
            [t["trend_id"] for t in result["templates"]], ["trend-carla-s-dreams-sub-pielea-mea-noapte"]
        )
        self.assertNotIn("someone", json.dumps(result))

    def test_failing_live_sources_fall_back_to_curated_pool(self):
        def down(_request):
            raise SourceError("www.googleapis.com answered HTTP 403")

        transport = FakeTransport({"www.googleapis.com": down})
        with self.assertLogs("agent1.scanner", level="WARNING") as logs:
            result = run_agent1(now=NOW, environ={"YOUTUBE_API_KEY": "k"}, transport=transport)
        self.assertIn("curated offline pool", "\n".join(logs.output))
        self.assertEqual(result["candidates_scanned"], 18)
        self.assertIn('source_mode: "sandbox"', result["playbook_markdown"])

    def test_dry_run_never_calls_live_sources(self):
        transport = FakeTransport({})
        run_agent1(now=NOW, environ={"YOUTUBE_API_KEY": "k"}, transport=transport, dry_run=True)
        self.assertEqual(transport.requests, [])


class InputValidationTest(unittest.TestCase):
    def test_max_candidates_caps_the_scanned_pool(self):
        self.assertEqual(run_offline(max_candidates=5)["candidates_scanned"], 5)

    def test_invalid_arguments_raise_value_error(self):
        for kwargs in ({"regions": []}, {"regions": "RO"}, {"regions": ["ROU"]}, {"max_candidates": 0},
                       {"max_candidates": True}, {"max_candidates": 5001}):
            with self.subTest(kwargs=kwargs), self.assertRaises(ValueError):
                run_offline(**kwargs)


if __name__ == "__main__":
    unittest.main()
