"""Offline unit tests for StageBuddy Stage & Leaderboard Python workers (S23).

Run: python -m unittest discover -s services/ai-worker/tests -p "test_stage_worker.py"
Zero network calls or external packages are required.
"""

from __future__ import annotations

import json
import random
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from stage_worker import (  # noqa: E402
    APPROVED_STATUS,
    COLD_INTERVAL_SEC,
    COSTINESTI_LAT,
    COSTINESTI_LNG,
    DRAIN_INTERVAL_SEC,
    HOT_INTERVAL_SEC,
    MAX_WEATHER_JSON_BYTES,
    POLL_INTERVAL_SEC,
    QUARANTINED_REVIEW_STATUS,
    SENTIMENT_CLAMP_MAX_PCT,
    SENTIMENT_CLAMP_MIN_PCT,
    SENTIMENT_QUORUM,
    VOTES_STREAM_KEY,
    WARM_INTERVAL_SEC,
    CreatorClipRecord,
    InMemoryVoteSink,
    RankScheduler,
    SandboxLeaderboardStore,
    SandboxVoteStreamBuffer,
    VoteDrainer,
    VoteStreamEntry,
    WeatherPoller,
    artist_status_key,
    assign_polling_tier,
    clamp_split_pct,
    compute_leaderboard_score,
    evaluate_anti_fraud,
    leaderboard_zset_key,
    map_weather_to_performance,
    normalize_vote_value,
    parse_business_use_case_usage,
    parse_meteoalarm_cap,
    parse_stream_entry,
    poll_costinesti_weather,
    tally_hash_key,
    today_reset_bucket_id,
    validate_weather_schema,
    votes_hash_key,
)
from stage_worker.rank_scheduler import HttpResponse as RankHttpResponse  # noqa: E402
from stage_worker.weather_poller import HttpRequest as WeatherHttpRequest  # noqa: E402

FESTIVAL_OPEN = datetime(2026, 7, 8, 12, 0, tzinfo=timezone.utc)
FESTIVAL_CLOSE = datetime(2026, 7, 13, 6, 0, tzinfo=timezone.utc)
NOW = datetime(2026, 7, 10, 18, 0, tzinfo=timezone.utc)


def make_clean_clip(**overrides) -> CreatorClipRecord:
    base = {
        "clip_id": "clip-clean-01",
        "user_id": "user-1",
        "handle": "@creator.ro",
        "platform": "tiktok",
        "views": 10_000,
        "likes": 1_000,
        "created_epoch_sec": int((NOW - timedelta(hours=2)).timestamp()),
        "published_at_utc": NOW - timedelta(hours=2),
        "current_rank": 10,
        "ticket_id": "tkt-0000-0001",
        "ticket_status": "VALID",
        "venue_attested": True,
        "caption": "Costinești vibes #stagebuddy",
        "hashtags": ("#stagebuddy",),
        "has_watermark": False,
        "tmk_pdqf_hash": "tmk-pdqf-hash-001",
    }
    base.update(overrides)
    return CreatorClipRecord(**base)


class VoteDrainerTest(unittest.TestCase):
    def test_redis_keyspace_and_5s_interval_constants(self):
        self.assertEqual(DRAIN_INTERVAL_SEC, 5)
        self.assertEqual(VOTES_STREAM_KEY, "votes:stream")
        self.assertEqual(artist_status_key("art-1"), "artist:art-1:status")
        self.assertEqual(votes_hash_key("art-1"), "votes:art-1")
        self.assertEqual(tally_hash_key("art-1"), "tally:art-1")

    def test_deterministic_drain_independent_of_input_order(self):
        entries = [
            VoteStreamEntry("1700000001000-0", "art-live", "tkt-1", 1, 1000.0, user_id="u1"),
            VoteStreamEntry("1700000007000-0", "art-live", "tkt-1", -1, 1006.0, user_id="u1"),
            VoteStreamEntry("1700000008000-0", "art-live", "tkt-2", 1, 1008.0, user_id="u2"),
            VoteStreamEntry("1700000008000-1", "art-live", "tkt-3", 1, 1008.0, user_id="u3"),
        ]
        shuffled = entries[:]
        random.Random(42).shuffle(shuffled)

        buf_a = SandboxVoteStreamBuffer()
        buf_b = SandboxVoteStreamBuffer()
        buf_a.xadd_batch(entries)
        buf_b.xadd_batch(shuffled)

        report_a = VoteDrainer(buf_a, InMemoryVoteSink()).drain_once(now=NOW)
        report_b = VoteDrainer(buf_b, InMemoryVoteSink()).drain_once(now=NOW)

        self.assertEqual(report_a.tallies["art-live"], report_b.tallies["art-live"])
        tally = report_a.tallies["art-live"]
        self.assertEqual((tally.likes, tally.dislikes, tally.total_votes), (2, 1, 3))
        self.assertFalse(tally.quorum_met)
        self.assertFalse(tally.bar_visible)
        self.assertIsNone(tally.clamped_like_pct)

    def test_idempotent_redelivery_and_vote_toggle_cooldown(self):
        buf = SandboxVoteStreamBuffer()
        sink = InMemoryVoteSink()
        drainer = VoteDrainer(buf, sink)

        buf.xadd("art-1", "tkt-1", 1, event_epoch_sec=1000.0, entry_id="1000-0")
        buf.xadd("art-1", "tkt-1", -1, event_epoch_sec=1003.0, entry_id="1003-0")  # < 5s cooldown
        buf.xadd("art-1", "tkt-1", -1, event_epoch_sec=1006.0, entry_id="1006-0")  # >= 5s cooldown
        buf.xadd("art-1", "tkt-1", -1, event_epoch_sec=1012.0, entry_id="1012-0")  # same vote noop

        first = drainer.drain_once(now=NOW)
        self.assertEqual(first.applied_count, 2)
        self.assertEqual(first.rejected_count, 1)
        self.assertEqual(first.noop_count, 1)
        self.assertEqual(first.rejected[0].reason, "COOLDOWN_ACTIVE")
        self.assertEqual(first.rejected[0].http_status, 429)
        self.assertEqual((sink.tallies["art-1"].likes, sink.tallies["art-1"].dislikes), (0, 1))
        self.assertEqual(buf.pending_count(), 0)

        # Replaying identical entries or idempotency keys must be strictly idempotent.
        buf.xadd("art-1", "tkt-1", -1, event_epoch_sec=1006.0, entry_id="1006-0")
        buf.xadd(
            "art-1",
            "tkt-2",
            1,
            event_epoch_sec=1020.0,
            entry_id="1020-0",
            idempotency_key="idem-tkt-2-up",
        )
        second = drainer.drain_once(now=NOW)
        self.assertEqual(second.applied_count, 1)
        self.assertEqual(second.noop_count, 1)
        self.assertEqual((sink.tallies["art-1"].likes, sink.tallies["art-1"].dislikes), (1, 1))

        # Different stream entry_id carrying the same idempotency_key is also a no-op.
        buf.xadd(
            "art-1",
            "tkt-2",
            1,
            event_epoch_sec=1021.0,
            entry_id="1021-0",
            idempotency_key="idem-tkt-2-up",
        )
        third = drainer.drain_once(now=NOW)
        self.assertEqual(third.applied_count, 0)
        self.assertEqual(third.noop_count, 1)
        self.assertEqual((sink.tallies["art-1"].likes, sink.tallies["art-1"].dislikes), (1, 1))

        # Simulating Redis PEL redelivery is also strictly idempotent.
        self.assertEqual(buf.redeliver(["1006-0"]), 1)
        fourth = drainer.drain_once(now=NOW)
        self.assertEqual(fourth.applied_count, 0)
        self.assertEqual(fourth.noop_count, 1)
        self.assertEqual((sink.tallies["art-1"].likes, sink.tallies["art-1"].dislikes), (1, 1))

    def test_private_foh_pulse_and_entry_validation(self):
        buf = SandboxVoteStreamBuffer()
        buf.seed_quorum("foh-artist", likes=15, dislikes=10, base_epoch_sec=900.0)
        buf.set_artist_status("foh-artist", "LIVE", voting_visibility="PRIVATE_FOH_PULSE")
        report = VoteDrainer(buf, InMemoryVoteSink()).drain_once(now=NOW)
        tally = report.tallies["foh-artist"]
        self.assertTrue(tally.quorum_met)
        self.assertFalse(tally.bar_visible)
        self.assertEqual(tally.voting_visibility, "PRIVATE_FOH_PULSE")
        self.assertEqual((tally.likes, tally.dislikes), (15, 10))

        self.assertEqual(normalize_vote_value("like"), 1)
        self.assertEqual(normalize_vote_value("down"), -1)
        for bad in (
            {"entry_id": "", "artist_id": "a", "ticket_id": "t", "vote": 1, "event_epoch_sec": 1},
            {"entry_id": "1-0", "artist_id": "a", "ticket_id": "t", "vote": True, "event_epoch_sec": 1},
            {"entry_id": "1-0", "artist_id": "a", "ticket_id": "t", "vote": 2, "event_epoch_sec": 1},
            {"entry_id": "1-0", "artist_id": "a", "ticket_id": "t", "vote": 1, "event_epoch_sec": -5},
        ):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                parse_stream_entry(bad)

    def test_ended_grace_buffer_quorum_and_split_bar_clamp(self):
        buf = SandboxVoteStreamBuffer()
        buf.seed_quorum("albert-nbn", likes=24, dislikes=1, base_epoch_sec=900.0)
        buf.set_artist_status("albert-nbn", "ENDED", ended_at_epoch_sec=1000.0)

        # Within +5s grace window -> accepted; > +5s -> rejected with 409.
        buf.xadd("albert-nbn", "tkt-grace", 1, event_epoch_sec=1005.0, entry_id="1005000-0")
        buf.xadd("albert-nbn", "tkt-late", -1, event_epoch_sec=1006.0, entry_id="1006000-0")

        buf.set_artist_status("upcoming-act", "UPCOMING")
        buf.xadd("upcoming-act", "tkt-early", 1, event_epoch_sec=950.0, entry_id="950000-0")

        report = VoteDrainer(buf, InMemoryVoteSink()).drain_once(now=NOW)
        tally = report.tallies["albert-nbn"]
        self.assertEqual(tally.total_votes, 26)
        self.assertGreaterEqual(tally.total_votes, SENTIMENT_QUORUM)
        self.assertTrue(tally.quorum_met)
        self.assertTrue(tally.bar_visible)
        self.assertEqual(tally.clamped_like_pct, SENTIMENT_CLAMP_MAX_PCT)
        self.assertEqual(clamp_split_pct(1, 99), SENTIMENT_CLAMP_MIN_PCT)
        self.assertEqual(
            {r.reason for r in report.rejected},
            {"LIVE_SET_ENDED", "ARTIST_NOT_LIVE"},
        )
        self.assertTrue(all(r.http_status == 409 for r in report.rejected))

    def test_offline_retry_buffer_recovers_after_sink_outage_without_duplicates(self):
        with tempfile.TemporaryDirectory() as tmp:
            retry_file = Path(tmp) / "vote_retry_buffer.json"
            buf = SandboxVoteStreamBuffer()
            buf.xadd("art-live", "tkt-1", 1, event_epoch_sec=1000.0, entry_id="1000-0")
            buf.xadd("art-live", "tkt-2", -1, event_epoch_sec=1001.0, entry_id="1001-0")

            failing_sink = InMemoryVoteSink(fail_next_flush=True)
            drainer = VoteDrainer(buf, failing_sink, retry_buffer_path=retry_file)

            with self.assertLogs("stage_worker.vote_drainer", level="WARNING"):
                failed_report = drainer.drain_once(now=NOW)

            self.assertEqual(failed_report.buffered_retry_count, 2)
            self.assertEqual(buf.pending_count(), 2)
            self.assertTrue(retry_file.exists())

            # Simulate worker restart reading the persisted retry buffer against the same sink.
            restarted_drainer = VoteDrainer(buf, failing_sink, retry_buffer_path=retry_file)
            recovered = restarted_drainer.drain_once(now=NOW)
            self.assertEqual(recovered.buffered_retry_count, 0)
            self.assertEqual(recovered.applied_count, 2)
            self.assertEqual((failing_sink.tallies["art-live"].likes, failing_sink.tallies["art-live"].dislikes), (1, 1))
            self.assertEqual(buf.pending_count(), 0)

    def test_upstash_live_transport_and_5s_loop(self):
        requests = []

        def fake_transport(req):
            requests.append(req)
            if "upstash.test" in req.url:
                body = json.loads(req.body.decode("utf-8"))
                cmd = body[0][0]
                if cmd == "XRANGE":
                    return [
                        {
                            "result": [
                                [
                                    "1700000000000-0",
                                    [
                                        "artist_id",
                                        "art-live",
                                        "ticket_id",
                                        "tkt-99",
                                        "vote",
                                        "1",
                                        "event_epoch_sec",
                                        "1700000000",
                                    ],
                                ]
                            ]
                        }
                    ]
                if cmd == "GET":
                    return [{"result": "LIVE"}]
                if cmd == "XDEL":
                    return [{"result": 1}]
            if "supabase.test" in req.url:
                return []
            raise AssertionError(f"Unexpected request: {req.url}")

        env = {
            "UPSTASH_REDIS_REST_URL": "https://upstash.test",
            "UPSTASH_REDIS_REST_TOKEN": "tok",
            "SUPABASE_URL": "https://supabase.test",
            "SUPABASE_SERVICE_ROLE_KEY": "svc",
        }
        drainer = VoteDrainer(environ=env, transport=fake_transport)
        sleeps: list[float] = []
        reports = drainer.run_loop(max_iterations=2, sleep_fn=sleeps.append)
        self.assertEqual(len(reports), 2)
        self.assertEqual(sleeps, [float(DRAIN_INTERVAL_SEC)])
        self.assertEqual(reports[0].mode, "live")
        self.assertEqual(reports[0].applied_count, 1)


class WeatherPollerTest(unittest.TestCase):
    def test_offline_weather_json_matches_costinesti_schema_and_size_budget(self):
        doc = poll_costinesti_weather(now=NOW, environ={})
        size_bytes = validate_weather_schema(doc)
        self.assertLessEqual(size_bytes, MAX_WEATHER_JSON_BYTES)
        self.assertEqual(doc["mode"], "sandbox")
        self.assertEqual(doc["poll_interval_sec"], POLL_INTERVAL_SEC)
        self.assertEqual(doc["venue"]["lat"], COSTINESTI_LAT)
        self.assertEqual(doc["venue"]["lng"], COSTINESTI_LNG)
        self.assertEqual(doc["meteoalarm"]["level"], "NONE")
        self.assertFalse(doc["meteoalarm"]["storm_mode_recommended"])
        self.assertEqual(poll_costinesti_weather(now=NOW, environ={}), doc)

        slot_summary = map_weather_to_performance(
            doc,
            effective_start_utc="2026-07-10T18:30:00Z",
            effective_end_utc="2026-07-10T19:30:00Z",
        )
        self.assertEqual(slot_summary["summary_pill"], "Clear 20°C")
        self.assertIn("Rain", slot_summary["card_summary"])
        self.assertIn("Gusts", slot_summary["card_summary"])

    def test_meteoalarm_cap_xml_and_json_levels_and_region_filter(self):
        cap_xml = """<?xml version="1.0" encoding="UTF-8"?>
<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
  <identifier>RO-ANM-CT-001</identifier>
  <info>
    <event>Thunderstorm and coastal wind</event>
    <severity>Severe</severity>
    <onset>2026-07-10T17:00:00Z</onset>
    <expires>2026-07-10T23:00:00Z</expires>
    <headline>Cod Portocaliu de furtună pe litoralul județului Constanța</headline>
    <parameter>
      <valueName>awareness_level</valueName>
      <value>3; orange; Severe</value>
    </parameter>
    <area>
      <areaDesc>Constanța coastal zone (Costinești)</areaDesc>
      <geocode><valueName>EMMA_ID</valueName><value>RO-CT</value></geocode>
    </area>
  </info>
</alert>"""
        parsed_orange = parse_meteoalarm_cap(cap_xml, now=NOW)
        self.assertEqual(parsed_orange["level"], "ORANGE")
        self.assertEqual(parsed_orange["level_numeric"], 3)
        self.assertTrue(parsed_orange["storm_mode_recommended"])
        self.assertIn("Cod Portocaliu", parsed_orange["banner_i18n"]["ro"])

        # Expired or non-Constanța alerts must not trigger Costinești warnings.
        unrelated = {
            "alerts": [
                {
                    "id": "cluj-red",
                    "awareness_level": "RED",
                    "areaDesc": "Cluj",
                    "geocodes": ["RO-CJ"],
                    "expires": "2026-07-10T23:00:00Z",
                },
                {
                    "id": "ct-expired",
                    "awareness_level": "YELLOW",
                    "areaDesc": "Constanța",
                    "expires": "2026-07-10T17:59:00Z",
                },
            ]
        }
        parsed_none = parse_meteoalarm_cap(unrelated, now=NOW)
        self.assertEqual(parsed_none["level"], "NONE")
        self.assertFalse(parsed_none["storm_mode_recommended"])

        # RED level from sandbox or JSON activates Storm Mode.
        red_doc = poll_costinesti_weather(now=NOW, environ={}, sandbox_meteoalarm_level="RED")
        self.assertEqual(red_doc["meteoalarm"]["level"], "RED")
        self.assertTrue(red_doc["meteoalarm"]["storm_mode_recommended"])
        self.assertIn("Cod Roșu", red_doc["meteoalarm"]["banner_i18n"]["ro"])

    def test_live_failover_chain_and_atomic_file_write(self):
        calls: list[str] = []

        def fake_transport(req: WeatherHttpRequest):
            calls.append(req.url)
            if "anm.test" in req.url:
                raise RuntimeError("ANM timeout")
            if "open-meteo" in req.url:
                return {
                    "hourly": {
                        "time": ["2026-07-10T18:00Z", "2026-07-10T19:00Z"],
                        "temperature_2m": [21.0, 20.0],
                        "apparent_temperature": [21.0, 20.0],
                        "precipitation_probability": [10, 15],
                        "precipitation": [0.0, 0.2],
                        "weather_code": [0, 1],
                        "wind_speed_10m": [16.0, 18.0],
                        "wind_gusts_10m": [24.0, 26.0],
                        "relative_humidity_2m": [60, 64],
                    }
                }
            if "meteoalarm.test" in req.url:
                return {
                    "alerts": [
                        {
                            "id": "ct-yellow-1",
                            "level": "YELLOW",
                            "event": "Wind gusts",
                            "areaDesc": "Costinești, Constanța",
                            "expires": "2026-07-10T22:00:00Z",
                        }
                    ]
                }
            raise AssertionError(f"Unexpected URL: {req.url}")

        with tempfile.TemporaryDirectory() as tmp:
            out_path = Path(tmp) / "weather_costinesti.json"
            env = {
                "ANM_ALARO_URL": "https://anm.test/alaro4",
                "OPEN_METEO_ENABLED": "1",
                "METEOALARM_FEED_URL": "https://meteoalarm.test/ro",
            }
            poller = WeatherPoller(environ=env, transport=fake_transport, output_path=out_path)
            with self.assertLogs("stage_worker.weather_poller", level="WARNING"):
                sleeps: list[float] = []
                docs = poller.run_loop(max_iterations=1, sleep_fn=sleeps.append, now_fn=lambda: NOW)

            self.assertEqual(len(docs), 1)
            self.assertEqual(docs[0]["mode"], "live")
            self.assertEqual(docs[0]["sources"]["forecast"], "open_meteo")
            self.assertEqual(docs[0]["meteoalarm"]["level"], "YELLOW")
            self.assertTrue(out_path.exists())
            disk_doc = json.loads(out_path.read_text(encoding="utf-8"))
            self.assertEqual(disk_doc["current"]["temp_c"], 21.0)
            self.assertLessEqual(out_path.stat().st_size, MAX_WEATHER_JSON_BYTES)
            self.assertEqual(len(calls), 3)

    def test_openweather_fallback_and_total_outage_sandbox_recovery(self):
        def owm_transport(req: WeatherHttpRequest):
            if "open-meteo" in req.url:
                raise RuntimeError("Open-Meteo down")
            if "openweathermap" in req.url:
                return {
                    "hourly": [
                        {
                            "dt": int(NOW.timestamp()),
                            "temp": 24.0,
                            "feels_like": 24.5,
                            "pop": 0.2,
                            "wind_speed": 5.0,
                            "wind_gust": 8.0,
                            "humidity": 55,
                            "weather": [{"id": 800}],
                        }
                    ]
                }
            raise AssertionError(f"Unexpected URL: {req.url}")

        with self.assertLogs("stage_worker.weather_poller", level="WARNING"):
            owm_doc = poll_costinesti_weather(
                now=NOW,
                environ={"OPEN_METEO_ENABLED": "1", "OPENWEATHER_API_KEY": "secret-owm"},
                transport=owm_transport,
            )
        self.assertEqual(owm_doc["sources"]["forecast"], "openweathermap_fallback")
        self.assertEqual(owm_doc["current"]["temp_c"], 24.0)

        def total_down(_req: WeatherHttpRequest):
            raise RuntimeError("all providers offline")

        with self.assertLogs("stage_worker.weather_poller", level="WARNING"):
            fallback_doc = poll_costinesti_weather(
                now=NOW,
                environ={"OPEN_METEO_ENABLED": "1", "METEOALARM_FEED_URL": "https://cap.test"},
                transport=total_down,
            )
        self.assertEqual(fallback_doc["mode"], "sandbox")
        self.assertEqual(fallback_doc["sources"]["forecast"], "alaro4_open_meteo_sandbox")
        self.assertLessEqual(validate_weather_schema(fallback_doc), MAX_WEATHER_JSON_BYTES)


class RankSchedulerTest(unittest.TestCase):
    def test_hot_warm_cold_cadences_and_dormant_pause(self):
        self.assertEqual(assign_polling_tier(1, 72.0).cadence_sec, HOT_INTERVAL_SEC)
        self.assertEqual(assign_polling_tier(500, 100.0).tier, "HOT")
        self.assertEqual(assign_polling_tier(4500, 5.99).tier, "HOT")

        self.assertEqual(assign_polling_tier(501, 6.0).tier, "WARM")
        self.assertEqual(assign_polling_tier(501, 6.0).cadence_sec, WARM_INTERVAL_SEC)
        self.assertEqual(assign_polling_tier(2000, 96.0).tier, "WARM")
        self.assertEqual(assign_polling_tier(3500, 48.0).tier, "WARM")

        self.assertEqual(assign_polling_tier(2001, 48.01).tier, "COLD")
        self.assertEqual(assign_polling_tier(2001, 48.01).cadence_sec, COLD_INTERVAL_SEC)
        self.assertEqual(assign_polling_tier(None, 72.0).tier, "COLD")

        dormant = assign_polling_tier(120, 12.0, is_dormant=True, now=NOW)
        self.assertFalse(dormant.is_due)
        self.assertEqual(dormant.paused_reason, "DORMANT_ZERO_IMPRESSIONS")

    def test_ieee754_tie_breaker_preserves_precision_and_orders_earlier_first(self):
        s_earlier = compute_leaderboard_score(90_000_000, 1_783_700_000)
        s_later = compute_leaderboard_score(90_000_000, 1_783_700_500)
        s_higher_metric = compute_leaderboard_score(90_000_001, 1_783_709_000)
        self.assertGreater(s_earlier, s_later)
        self.assertGreater(s_higher_metric, s_earlier)
        self.assertEqual(int(s_earlier), 90_000_000)

    def test_five_layer_anti_fraud_routes_suspicious_ratios_and_violations_to_quarantine(self):
        clean = make_clean_clip()
        clean_verdict = evaluate_anti_fraud(
            clean,
            festival_open_utc=FESTIVAL_OPEN,
            festival_close_utc=FESTIVAL_CLOSE,
        )
        self.assertEqual(clean_verdict.status, APPROVED_STATUS)
        self.assertFalse(clean_verdict.exclude_from_leaderboard)

        # Layer 5a: >35% likes/views ratio -> QUARANTINED_REVIEW
        high_ratio = make_clean_clip(clip_id="clip-high-ratio", views=1_000, likes=360)
        verdict_high = evaluate_anti_fraud(
            high_ratio, festival_open_utc=FESTIVAL_OPEN, festival_close_utc=FESTIVAL_CLOSE
        )
        self.assertEqual(verdict_high.status, QUARANTINED_REVIEW_STATUS)
        self.assertTrue(verdict_high.exclude_from_leaderboard)
        self.assertEqual(verdict_high.failed_layers, ("layer_5_ratio_anomaly",))
        self.assertEqual(verdict_high.message_i18n["ro"], "Verificare automată în curs")

        # Layer 5b: <0.1% likes/views on >50k spike -> QUARANTINED_REVIEW
        low_spike = make_clean_clip(clip_id="clip-low-spike", views=80_000, likes=40)
        verdict_low = evaluate_anti_fraud(
            low_spike, festival_open_utc=FESTIVAL_OPEN, festival_close_utc=FESTIVAL_CLOSE
        )
        self.assertEqual(verdict_low.status, QUARANTINED_REVIEW_STATUS)
        self.assertEqual(verdict_low.failed_layers, ("layer_5_ratio_anomaly",))

        # Layers 1..4 failures each route cleanly to QUARANTINED_REVIEW.
        violations = [
            ("layer_1_ticket_ownership", make_clean_clip(ticket_id=None), {}),
            ("layer_1_ticket_ownership", make_clean_clip(ticket_id="tkt-1"), {"known_ticket_owners": {"tkt-1": "user-other"}}),
            ("layer_2_time_window_attestation", make_clean_clip(published_at_utc=FESTIVAL_CLOSE + timedelta(hours=73)), {}),
            ("layer_2_time_window_attestation", make_clean_clip(venue_attested=False), {}),
            ("layer_3_hashtag_attribution", make_clean_clip(caption="No tags", hashtags=()), {}),
            ("layer_3_hashtag_attribution", make_clean_clip(has_watermark=True), {}),
            ("layer_3_hashtag_attribution", make_clean_clip(is_sponsored=True, hashtags=("#stagebuddy",)), {}),
            ("layer_4_export_lineage", make_clean_clip(tmk_pdqf_hash=None, pdq_thumbnail_hash=None), {}),
            (
                "layer_4_export_lineage",
                make_clean_clip(tmk_pdqf_hash="tmk-stolen"),
                {"known_export_hashes": {"tmk-stolen": "user-other"}},
            ),
        ]
        for expected_layer, bad_clip, extra_kwargs in violations:
            with self.subTest(expected_layer=expected_layer, clip=bad_clip.clip_id):
                verdict = evaluate_anti_fraud(
                    bad_clip,
                    festival_open_utc=FESTIVAL_OPEN,
                    festival_close_utc=FESTIVAL_CLOSE,
                    **extra_kwargs,
                )
                self.assertEqual(verdict.status, QUARANTINED_REVIEW_STATUS)
                self.assertIn(expected_layer, verdict.failed_layers)

        for bad_metric in (-1, True, 100_000_001):
            with self.assertRaises(ValueError):
                compute_leaderboard_score(bad_metric, 1_783_700_000)
        with self.assertRaises(ValueError):
            assign_polling_tier(0, 10.0)
        with self.assertRaises(ValueError):
            assign_polling_tier(1, -1.0)

    def test_rank_scheduler_sync_zsets_minor_filter_and_ig_usage_throttle(self):
        store = SandboxLeaderboardStore()
        scheduler = RankScheduler(store=store, festival_open_utc=FESTIVAL_OPEN, festival_close_utc=FESTIVAL_CLOSE)

        suspicious = make_clean_clip(clip_id="clip-bot", views=100_000, likes=50, current_rank=1)
        clean_tt = make_clean_clip(clip_id="clip-tt-ok", platform="tiktok", views=120_000, likes=12_000, current_rank=2)
        clean_18plus = make_clean_clip(
            clip_id="clip-tt-18p",
            user_id="user-2",
            handle="@sponsor18",
            platform="tiktok",
            views=95_000,
            likes=9_500,
            current_rank=3,
            ticket_id="tkt-0000-0002",
            tmk_pdqf_hash="tmk-18p",
            is_sponsored=True,
            hashtags=("#stagebuddy", "#publicitate"),
            age_restricted_18_plus=True,
        )
        dormant_ig = make_clean_clip(
            clip_id="clip-ig-dormant",
            platform="instagram",
            impressions_24h=0,
            current_rank=40,
        )
        not_due_cold = make_clean_clip(
            clip_id="clip-yt-cold",
            platform="youtube",
            published_at_utc=NOW - timedelta(hours=60),
            created_epoch_sec=int((NOW - timedelta(hours=60)).timestamp()),
            current_rank=3000,
            last_polled_at_utc=NOW - timedelta(hours=1),
        )

        # Pre-seed suspicious clip in ZSET to confirm quarantine removes it.
        zkey = leaderboard_zset_key("tiktok", "views", "today")
        store.write_zset_score(zkey, "clip-bot", 999999.0)

        report = scheduler.sync_once(
            [suspicious, clean_tt, clean_18plus, dormant_ig, not_due_cold],
            now=NOW,
        )
        self.assertEqual(report.quarantined_clip_ids, ("clip-bot",))
        self.assertEqual(report.paused_dormant_count, 1)
        self.assertEqual(report.skipped_not_due_count, 1)
        self.assertEqual(report.approved_count, 2)
        self.assertNotIn("clip-bot", store.zsets[zkey])
        self.assertIn("clip-bot", store.quarantined_reviews)
        self.assertGreater(len(report.milestones), 0)

        adult_board = store.get_board("tiktok", "views", "today", viewer_is_adult_18_plus=True)
        minor_board = store.get_board("tiktok", "views", "today", viewer_is_adult_18_plus=False)
        self.assertEqual([row["clip_id"] for row in adult_board], ["clip-tt-ok", "clip-tt-18p"])
        self.assertEqual([row["clip_id"] for row in minor_board], ["clip-tt-ok"])

        # Inspect Meta X-Business-Use-Case-Usage throttling and 05:00 Bucharest reset bucket.
        usage = parse_business_use_case_usage('{"123":[{"call_count":85,"total_cputime":12,"total_time":20}]}')
        self.assertTrue(usage["should_throttle"])
        self.assertEqual(today_reset_bucket_id(datetime(2026, 7, 10, 1, 30, tzinfo=timezone.utc)), "2026-07-09")
        self.assertEqual(today_reset_bucket_id(datetime(2026, 7, 10, 3, 0, tzinfo=timezone.utc)), "2026-07-10")

        # Verify live Instagram Graph API header throttling path without network calls.
        ig_clip_1 = make_clean_clip(clip_id="ig-1", platform="instagram", impressions_24h=100)
        ig_clip_2 = make_clean_clip(clip_id="ig-2", user_id="user-2", ticket_id="tkt-0000-0002", platform="instagram", impressions_24h=100)

        def fake_graph(_req):
            return RankHttpResponse(
                status=200,
                body={"data": [{"name": "views", "values": [{"value": 25000}]}, {"name": "likes", "values": [{"value": 2000}]}]},
                headers={"x-business-use-case-usage": '{"app":[{"call_count":90}]}'},
            )

        live_sched = RankScheduler(
            store=SandboxLeaderboardStore(),
            festival_open_utc=FESTIVAL_OPEN,
            festival_close_utc=FESTIVAL_CLOSE,
            environ={"IG_GRAPH_ACCESS_TOKEN": "tok"},
            transport=fake_graph,
        )
        live_report = live_sched.sync_once([ig_clip_1, ig_clip_2], now=NOW)
        self.assertIn("instagram", live_report.throttled_platforms)
        self.assertEqual(live_report.polled_count, 1)


if __name__ == "__main__":
    unittest.main()
