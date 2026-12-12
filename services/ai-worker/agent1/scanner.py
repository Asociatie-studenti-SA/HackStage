"""Agent 1 entry point: the 6-hourly trend scan behind `POST /v1/run-agent1`.

Pipeline: fetch raw records -> immediate PII strip (per record) -> de-dupe ->
Score + 4 sanity gates -> cluster (max 3 templates per song, top 100) ->
`video_templates` rows + `trends_playbook_v{ts}.md`.

With no credentials in the environment (or `dry_run=True`) the scan runs on
the curated offline pool, so the endpoint and the test suite need no keys.
"""

from __future__ import annotations

import logging
import os
import re
from collections.abc import Iterable, Iterator, Mapping
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .clustering import cluster_candidates
from .fixtures import curated_records
from .models import Candidate
from .playbook import ScanStats, build_templates, playbook_version, render_markdown, write_playbook
from .privacy import strip_pii
from .scoring import apply_sanity_gates
from .sources import RawRecord, SocialScraperClient, SourceError, Transport, YouTubeClient, urllib_transport

LOGGER = logging.getLogger(__name__)

DEFAULT_REGIONS = ("RO", "US", "GB", "DE", "FR")
DEFAULT_MAX_CANDIDATES = 1000
MAX_CANDIDATES_LIMIT = 5000
PLAYBOOK_DIR_ENV = "AGENT1_PLAYBOOK_DIR"
MODE_LIVE = "live"
MODE_SANDBOX = "sandbox"
_REGION_CODE = re.compile(r"^[A-Z]{2}$")


@dataclass(frozen=True)
class Pool:
    candidates: tuple[Candidate, ...]
    scanned: int
    mode: str


def run_agent1(
    regions: Iterable[str] | None = None,
    max_candidates: int = DEFAULT_MAX_CANDIDATES,
    dry_run: bool = False,
    *,
    now: datetime | None = None,
    environ: Mapping[str, str] | None = None,
    transport: Transport = urllib_transport,
    output_dir: Path | None = None,
) -> dict[str, Any]:
    """Run one scan and return the SPEC 5.2 `/v1/run-agent1` response body.

    `dry_run` forces the offline pool and skips writing the playbook file.
    The file is written to `output_dir` (or `$AGENT1_PLAYBOOK_DIR`) when set.
    Raises ``ValueError`` for invalid `regions` or `max_candidates`.
    """
    env = os.environ if environ is None else environ
    scan_regions = validate_regions(regions)
    limit = validate_max_candidates(max_candidates)
    moment = (now or datetime.now(timezone.utc)).astimezone(timezone.utc).replace(microsecond=0)

    pool = collect_pool(scan_regions, limit, moment, env, transport, offline=dry_run)
    report = apply_sanity_gates(pool.candidates)
    clusters = cluster_candidates(report.accepted)
    version = playbook_version(moment)
    templates = build_templates(clusters, moment)
    stats = ScanStats(
        candidates_scanned=pool.scanned,
        candidates_accepted=len(report.accepted),
        freshness_window_hours=report.freshness_window_hours,
        regions=scan_regions,
        mode=pool.mode,
        rejections=report.rejections,
    )
    markdown = render_markdown(version, moment, clusters, templates, stats)

    target_dir = output_dir or _env_path(env, PLAYBOOK_DIR_ENV)
    if target_dir is not None and not dry_run:
        LOGGER.info("Agent 1 playbook written to %s", write_playbook(target_dir, version, markdown))

    return {
        "playbook_version": version,
        "playbook_markdown": markdown,
        "templates": templates,
        "candidates_scanned": pool.scanned,
        "clusters_selected": len(clusters),
    }


def validate_regions(regions: Iterable[str] | None) -> tuple[str, ...]:
    if regions is None:
        return DEFAULT_REGIONS
    if isinstance(regions, str):
        raise ValueError("regions must be a list of ISO 3166-1 alpha-2 codes")
    normalized = tuple(dict.fromkeys(str(region).strip().upper() for region in regions))
    if not normalized or not all(_REGION_CODE.match(region) for region in normalized):
        raise ValueError("regions must be a non-empty list of ISO 3166-1 alpha-2 codes")
    return normalized


def validate_max_candidates(max_candidates: int) -> int:
    if isinstance(max_candidates, bool) or not isinstance(max_candidates, int):
        raise ValueError("max_candidates must be an integer")
    if not 1 <= max_candidates <= MAX_CANDIDATES_LIMIT:
        raise ValueError(f"max_candidates must be between 1 and {MAX_CANDIDATES_LIMIT}")
    return max_candidates


def collect_pool(
    regions: tuple[str, ...],
    limit: int,
    now: datetime,
    env: Mapping[str, str],
    transport: Transport,
    offline: bool,
) -> Pool:
    """Fetch and PII-strip candidates, falling back to the curated pool."""
    sources = [] if offline else configured_sources(env, transport)
    if sources:
        budget = max(limit // len(sources), 1)
        candidates, scanned = _ingest(_live_records(sources, regions, budget), now, limit)
        if scanned > 0:
            return Pool(candidates, scanned, MODE_LIVE)
        LOGGER.warning("Live sources returned nothing; using the curated offline pool")
    candidates, scanned = _ingest(curated_records(now), now, limit)
    return Pool(candidates, scanned, MODE_SANDBOX)


def configured_sources(env: Mapping[str, str], transport: Transport) -> list[YouTubeClient | SocialScraperClient]:
    sources: list[YouTubeClient | SocialScraperClient] = []
    youtube_key = env.get("YOUTUBE_API_KEY", "").strip()
    if youtube_key:
        sources.append(YouTubeClient(youtube_key, transport))
    brightdata = _credential_pair(env, "BRIGHTDATA_API_TOKEN", "BRIGHTDATA_DATASET_ID")
    apify = _credential_pair(env, "APIFY_TOKEN", "APIFY_ACTOR_ID")
    if brightdata or apify:
        sources.append(SocialScraperClient(brightdata, apify, transport))
    return sources


def _live_records(
    sources: list[YouTubeClient | SocialScraperClient], regions: tuple[str, ...], budget: int
) -> Iterator[RawRecord]:
    for source in sources:
        try:
            yield from source.fetch(regions, budget)
        except SourceError as error:
            LOGGER.warning("%s failed: %s", type(source).__name__, error)


def _ingest(records: Iterable[RawRecord], now: datetime, limit: int) -> tuple[tuple[Candidate, ...], int]:
    """Strip PII from each record as it arrives, de-duplicating by video.

    Returns the candidates and the number of raw records scanned.
    """
    seen: set[tuple[str, str]] = set()
    candidates: list[Candidate] = []
    scanned = 0
    for record in records:
        if scanned >= limit:
            break
        scanned += 1
        candidate = strip_pii(record, now)
        if candidate is None:
            continue
        identity = (candidate.platform, candidate.video_id)
        if identity not in seen:
            seen.add(identity)
            candidates.append(candidate)
    return tuple(candidates), scanned


def _credential_pair(env: Mapping[str, str], first: str, second: str) -> tuple[str, str] | None:
    pair = (env.get(first, "").strip(), env.get(second, "").strip())
    return pair if all(pair) else None


def _env_path(env: Mapping[str, str], name: str) -> Path | None:
    value = env.get(name, "").strip()
    return Path(value) if value else None
