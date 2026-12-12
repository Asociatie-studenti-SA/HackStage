"""Primary trend score and the 4 deterministic sanity gates (SPEC 5.2).

Score = (views * 0.1) + likes

1. Freshness gate: publish_age_hours <= 72, relaxed to 168 when fewer than
   200 candidates survive the 72 h window.
2. Authenticity band: 0.02 <= likes / views <= 0.45.
3. Volume floor: views >= 10,000.
4. Momentum badge: velocity = Score / max(publish_age_hours, 1); clips at or
   above RISING_FAST_MIN_VELOCITY are tagged RISING_FAST and ranked first.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass, field

from .models import Candidate, MomentumBadge, ScoredCandidate

VIEW_WEIGHT = 0.1
FRESHNESS_MAX_HOURS = 72.0
FRESHNESS_RELAXED_MAX_HOURS = 168.0
FRESHNESS_RELAX_BELOW_POOL = 200
MIN_LIKE_RATIO = 0.02
MAX_LIKE_RATIO = 0.45
MIN_VIEWS = 10_000
RISING_FAST_MIN_VELOCITY = 500.0
"""Score points per hour. A clip with 100k views and 10k likes (Score 20,000)
earns the badge when it is at most 40 hours old."""

REJECT_STALE = "stale"
REJECT_LOW_VOLUME = "low_volume"
REJECT_LIKE_RATIO_LOW = "like_ratio_below_2pct"
REJECT_LIKE_RATIO_HIGH = "like_ratio_above_45pct"


@dataclass(frozen=True)
class GateReport:
    """Outcome of one gating pass, ordered best-first."""

    accepted: tuple[ScoredCandidate, ...]
    freshness_window_hours: float
    rejections: dict[str, int] = field(default_factory=dict)


def primary_score(views: int, likes: int) -> float:
    return views * VIEW_WEIGHT + likes


def like_ratio(views: int, likes: int) -> float:
    return likes / views if views > 0 else 0.0


def velocity(score: float, publish_age_hours: float) -> float:
    return score / max(publish_age_hours, 1.0)


def momentum_badge(candidate_velocity: float) -> MomentumBadge:
    return "RISING_FAST" if candidate_velocity >= RISING_FAST_MIN_VELOCITY else "STEADY"


def freshness_window(candidates: Iterable[Candidate]) -> float:
    """Return 72 h, or 168 h when the 72 h window holds fewer than 200 clips."""
    fresh = sum(1 for c in candidates if c.publish_age_hours <= FRESHNESS_MAX_HOURS)
    if fresh < FRESHNESS_RELAX_BELOW_POOL:
        return FRESHNESS_RELAXED_MAX_HOURS
    return FRESHNESS_MAX_HOURS


def rejection_reason(candidate: Candidate, window_hours: float) -> str | None:
    """Return the first failed gate for `candidate`, or ``None`` if it passes."""
    if candidate.publish_age_hours > window_hours:
        return REJECT_STALE
    if candidate.views < MIN_VIEWS:
        return REJECT_LOW_VOLUME
    ratio = like_ratio(candidate.views, candidate.likes)
    if ratio < MIN_LIKE_RATIO:
        return REJECT_LIKE_RATIO_LOW
    if ratio > MAX_LIKE_RATIO:
        return REJECT_LIKE_RATIO_HIGH
    return None


def score_candidate(candidate: Candidate) -> ScoredCandidate:
    score = primary_score(candidate.views, candidate.likes)
    candidate_velocity = velocity(score, candidate.publish_age_hours)
    return ScoredCandidate(
        candidate=candidate,
        score=score,
        velocity=round(candidate_velocity, 2),
        badge=momentum_badge(candidate_velocity),
    )


def ranking_key(scored: ScoredCandidate) -> tuple[int, float, str, str]:
    """RISING_FAST first, then higher score; ids break ties deterministically."""
    return (
        0 if scored.badge == "RISING_FAST" else 1,
        -scored.score,
        scored.candidate.platform,
        scored.candidate.video_id,
    )


def apply_sanity_gates(candidates: Iterable[Candidate]) -> GateReport:
    pool = list(candidates)
    window_hours = freshness_window(pool)
    rejections: Counter[str] = Counter()
    accepted: list[ScoredCandidate] = []
    for candidate in pool:
        reason = rejection_reason(candidate, window_hours)
        if reason is None:
            accepted.append(score_candidate(candidate))
        else:
            rejections[reason] += 1
    accepted.sort(key=ranking_key)
    return GateReport(
        accepted=tuple(accepted),
        freshness_window_hours=window_hours,
        rejections=dict(sorted(rejections.items())),
    )
