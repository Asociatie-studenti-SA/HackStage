"""Curated offline candidate pool (Costinești / Romanian festival season).

Used whenever no source credentials are configured, when `dry_run` is set, or
when every live source fails. The pool deliberately contains outliers (stale,
view-botted, like-farmed, tiny, creator "original sound", malformed) so that
the sanity gates and the PII strip are exercised on every offline run. Handles
and avatars are fictitious placeholders.
"""

from __future__ import annotations

from datetime import datetime, timedelta

from .sources import RawRecord

# (platform, video_id, artist, song, description, category_hint, hours_ago, views, likes)
_CURATED_ROWS: tuple[tuple[str, str, str, str, str, str, float, int, int], ...] = (
    ("tiktok", "cs-001", "INNA", "Up", "Dans pe plajă la Costinești", "dans", 20, 480_000, 52_000),
    ("tiktok", "cs-002", "INNA", "Up", "Squad-ul complet la festival", "prietenie", 30, 210_000, 18_000),
    ("instagram", "cs-003", "INNA", "Up", "Lasere la scena mare", "noapte", 50, 150_000, 9_000),
    ("tiktok", "cs-004", "INNA", "Up", "Langoși între concerte", "mancare", 60, 90_000, 4_000),
    ("tiktok", "cs-005", "Carla's Dreams", "Sub pielea mea", "Afterparty pe faleză", "noapte", 10, 320_000, 41_000),
    ("instagram", "cs-006", "Carla's Dreams", "Sub pielea mea", "Rave până dimineața", "noapte", 15, 120_000, 9_000),
    ("tiktok", "cs-007", "Carla's Dreams", "Sub pielea mea", "Gașca la apus", "prietenie", 90, 140_000, 11_000),
    ("tiktok", "cs-008", "Antonia", "Matame", "Provocare de coregrafie", "dans", 40, 260_000, 21_000),
    ("youtube", "cs-009", "Antonia", "Matame", "Vibe de festival", "general", 70, 80_000, 3_000),
    ("tiktok", "cs-010", "Delia", "Da, mamă", "Shaorma de festival", "mancare", 26, 110_000, 6_500),
    ("instagram", "cs-011", "Delia", "Da, mamă", "Prieteni la cort", "prietenie", 45, 60_000, 2_600),
    ("youtube", "cs-012", "Irina Rimes", "Visele", "Atmosferă la Costinești", "general", 35, 95_000, 7_600),
    ("tiktok", "cs-out-stale", "INNA", "Up", "Dans de anul trecut", "dans", 200, 900_000, 60_000),
    ("tiktok", "cs-out-botted", "Antonia", "Matame", "Mulțimea la scenă", "general", 12, 2_000_000, 12_000),
    ("tiktok", "cs-out-likefarm", "Delia", "Da, mamă", "Concurs de like-uri", "general", 18, 50_000, 30_000),
    ("instagram", "cs-out-tiny", "Irina Rimes", "Visele", "Doar noi doi", "prietenie", 8, 4_000, 900),
)


def curated_records(now: datetime) -> list[RawRecord]:
    """Return the curated pool as raw records relative to `now`."""
    records = [_record(row, index, now) for index, row in enumerate(_CURATED_ROWS, start=1)]
    records.extend(_unusable_records(now))
    return records


def _record(row: tuple[str, str, str, str, str, str, float, int, int], index: int, now: datetime) -> RawRecord:
    platform, video_id, artist, song, description, hint, hours_ago, views, likes = row
    return {
        "platform": platform,
        "video_id": video_id,
        "region": "RO",
        "title": f"{description} @demo_fan_{index:02d}",
        "music_title": song,
        "music_artist": artist,
        "category_hint": hint,
        "views": views,
        "likes": likes,
        "published_at": (now - timedelta(hours=hours_ago)).isoformat(),
        "author_handle": f"@demo_fan_{index:02d}",
        "author_avatar_url": f"https://cdn.example.invalid/avatars/demo_fan_{index:02d}.jpg",
        "comments": [{"author_handle": "@demo_commenter", "text": "Ce vibe! @demo_friend"}],
    }


def _unusable_records(now: datetime) -> list[RawRecord]:
    """A creator-owned original sound and a record without a like counter."""
    published_at = (now - timedelta(hours=5)).isoformat()
    return [
        {
            "platform": "tiktok",
            "video_id": "cs-out-original-sound",
            "region": "RO",
            "title": "Vlog de festival @demo_creator",
            "music_title": "original sound - demo_creator",
            "music_artist": "demo_creator",
            "views": 300_000,
            "likes": 30_000,
            "published_at": published_at,
            "author_handle": "@demo_creator",
        },
        {
            "platform": "youtube",
            "video_id": "cs-out-hidden-likes",
            "region": "RO",
            "title": "Smiley - Vals (Official Video)",
            "views": 500_000,
            "likes": None,
            "published_at": published_at,
        },
    ]
