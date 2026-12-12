"""Immediate GDPR PII strip.

Every raw record fetched by a source passes through `strip_pii` before it is
stored anywhere, scored, clustered or synthesised. The function copies an
explicit allowlist of public song metadata and engagement counters into an
immutable `Candidate`; everything else in the record (creator handles,
display names, avatars, comments, provider payloads) is discarded.
"""

from __future__ import annotations

from collections.abc import Mapping
from datetime import datetime, timezone
from typing import Any

from .models import Candidate
from .text import (
    classify_category,
    clean_song_title,
    fold_diacritics,
    scrub_personal_references,
    song_key,
    split_artist_and_song,
)

PII_FIELDS: frozenset[str] = frozenset(
    {
        "author_handle",
        "author_name",
        "author_id",
        "author_avatar_url",
        "channel_id",
        "channel_title",
        "comments",
        "source_payload",
    }
)
"""Known personal-data keys emitted by sources. Documented for audits; the
allowlist below drops them (and any unknown key) regardless."""

_ORIGINAL_SOUND_PREFIXES = ("original sound", "sunet original", "som original", "son original")


def strip_pii(record: Mapping[str, Any], now: datetime) -> Candidate | None:
    """Return a PII-free `Candidate`, or ``None`` when the record is malformed."""
    try:
        views = _non_negative_int(record["views"])
        likes = _non_negative_int(record["likes"])
        published_at = _parse_timestamp(str(record["published_at"]))
        video_id = str(record["video_id"]).strip()
        platform = str(record["platform"]).strip().lower()
    except (KeyError, TypeError, ValueError):
        return None
    if not video_id or not platform:
        return None

    title = scrub_personal_references(str(record.get("title", "")))
    artist, song_title = _song_identity(record, title)
    if not song_title:
        return None

    age_hours = max((now - published_at).total_seconds() / 3600.0, 0.0)
    return Candidate(
        platform=platform,
        video_id=video_id,
        region=str(record.get("region", "")).upper(),
        song_key=song_key(artist, song_title),
        song_title=song_title,
        artist=artist,
        category=classify_category(title, str(record.get("category_hint", ""))),
        views=views,
        likes=likes,
        publish_age_hours=round(age_hours, 2),
    )


def _song_identity(record: Mapping[str, Any], title: str) -> tuple[str, str]:
    """Return ``(artist, song_title)``; empty song title means "not a song".

    Creator "original sound" tracks are named after the uploader, so they are
    rejected instead of leaking the uploader's name as an artist.
    """
    music_title = scrub_personal_references(str(record.get("music_title") or ""))
    if fold_diacritics(music_title).startswith(_ORIGINAL_SOUND_PREFIXES):
        return "", ""
    if music_title:
        music_artist = scrub_personal_references(str(record.get("music_artist") or ""))
        return music_artist, clean_song_title(music_title)
    return split_artist_and_song(title)


def _non_negative_int(value: Any) -> int:
    number = int(value)
    if number < 0:
        raise ValueError("engagement counters cannot be negative")
    return number


def _parse_timestamp(value: str) -> datetime:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed
