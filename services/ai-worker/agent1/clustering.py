"""Deterministic trend clustering with the max-3-templates-per-song cap.

Candidates are grouped by (song, content category). Each group becomes one
`TrendCluster`, i.e. one future `video_templates` row. A song keeps at most
its 3 strongest clusters, and the playbook keeps the top 100 clusters.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable

from .models import Category, ScoredCandidate, TrendCluster
from .text import slugify

MAX_TEMPLATES_PER_SONG = 3
MAX_CLUSTERS = 100


def trend_id_for(song_key: str, category: Category) -> str:
    return f"trend-{slugify(song_key, 60)}-{category}"


def cluster_candidates(
    scored: Iterable[ScoredCandidate], max_clusters: int = MAX_CLUSTERS
) -> tuple[TrendCluster, ...]:
    groups: dict[tuple[str, Category], list[ScoredCandidate]] = defaultdict(list)
    for item in scored:
        groups[(item.candidate.song_key, item.candidate.category)].append(item)

    clusters = sorted((_build_cluster(members) for members in groups.values()), key=_cluster_rank)
    return tuple(_cap_per_song(clusters))[:max_clusters]


def _build_cluster(members: list[ScoredCandidate]) -> TrendCluster:
    ordered = tuple(sorted(members, key=lambda m: (-m.score, m.candidate.video_id)))
    lead = ordered[0].candidate
    rising = any(member.badge == "RISING_FAST" for member in ordered)
    return TrendCluster(
        trend_id=trend_id_for(lead.song_key, lead.category),
        song_key=lead.song_key,
        song_title=lead.song_title,
        artist=lead.artist,
        category=lead.category,
        members=ordered,
        total_score=round(sum(member.score for member in ordered), 2),
        badge="RISING_FAST" if rising else "STEADY",
    )


def _cluster_rank(cluster: TrendCluster) -> tuple[int, float, str]:
    return (0 if cluster.badge == "RISING_FAST" else 1, -cluster.total_score, cluster.trend_id)


def _cap_per_song(ranked: list[TrendCluster]) -> list[TrendCluster]:
    per_song: dict[str, int] = defaultdict(int)
    kept: list[TrendCluster] = []
    for cluster in ranked:
        if per_song[cluster.song_key] < MAX_TEMPLATES_PER_SONG:
            per_song[cluster.song_key] += 1
            kept.append(cluster)
    return kept
