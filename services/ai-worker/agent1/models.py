"""Typed records that flow through the Agent 1 pipeline.

Only `Candidate` and later records cross module boundaries. Raw source
payloads (with creator handles, avatars and comments) are converted into a
`Candidate` by `agent1.privacy.strip_pii` the moment they are fetched, so
no downstream stage can see personal data.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

Category = Literal["prietenie", "dans", "mancare", "noapte", "general"]
MomentumBadge = Literal["RISING_FAST", "STEADY"]

CATEGORIES: tuple[Category, ...] = ("prietenie", "dans", "mancare", "noapte", "general")


@dataclass(frozen=True)
class Candidate:
    """A PII-free trend candidate: public song metadata plus engagement counters."""

    platform: str
    video_id: str
    region: str
    song_key: str
    song_title: str
    artist: str
    category: Category
    views: int
    likes: int
    publish_age_hours: float


@dataclass(frozen=True)
class ScoredCandidate:
    """A candidate that passed every sanity gate, with its ranking signals."""

    candidate: Candidate
    score: float
    velocity: float
    badge: MomentumBadge


@dataclass(frozen=True)
class TrendCluster:
    """All gated candidates that use one song in one content category."""

    trend_id: str
    song_key: str
    song_title: str
    artist: str
    category: Category
    members: tuple[ScoredCandidate, ...]
    total_score: float
    badge: MomentumBadge
