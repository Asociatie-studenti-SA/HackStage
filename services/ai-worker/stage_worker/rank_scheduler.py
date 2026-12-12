"""Hot/Warm/Cold 3-tier leaderboard scheduler with 5-layer anti-fraud routing.

Implements docs/SPEC.md Section 9.1 & 9.2 and architecture 03 Section 1.B:
  - 3-tier adaptive polling: Hot (10m), Warm (30m), Cold (4h)
  - IEEE-754 53-bit deterministic tie-breaker: ``metric + (1 - (epoch % 1e7) / 1e7)``
  - 5-layer anti-fraud verification routing suspicious ratios (>35% or <0.1% on >50k
    spike) and lineage/attestation failures calmly to ``QUARANTINED_REVIEW``
  - Redis ZSET sync (``lb:video:{platform}:{likes|views}:{today|week|all}``),
    Postgres ``leaderboard_snapshots`` / ``clip_fraud_reviews`` sink, Top-3 milestone
    notifications, Instagram ``X-Business-Use-Case-Usage`` throttling + dormant
    0-impression pause, and ``< 18`` alcohol filtering.
"""

from __future__ import annotations

import json
import logging
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any, Literal, Protocol
from zoneinfo import ZoneInfo

LOGGER = logging.getLogger(__name__)

PollingTier = Literal["HOT", "WARM", "COLD"]
FraudStatus = Literal["APPROVED", "QUARANTINED_REVIEW"]

HOT_MAX_RANK = 500
HOT_MAX_AGE_HOURS = 6.0
HOT_INTERVAL_SEC = 600

WARM_MAX_RANK = 2000
WARM_MAX_AGE_HOURS = 48.0
WARM_INTERVAL_SEC = 1800

COLD_MAX_RANK = 5000
COLD_INTERVAL_SEC = 14400

MAX_EXACT_IEEE754_METRIC = 100_000_000
TIE_BREAKER_WINDOW = 10_000_000

SUSPICIOUS_HIGH_LIKE_RATIO = 0.35
SUSPICIOUS_LOW_LIKE_RATIO = 0.001
SPIKE_VIEW_THRESHOLD = 50_000
FESTIVAL_CLOSE_GRACE_HOURS = 72
BUCHAREST_TZ = ZoneInfo("Europe/Bucharest")
DAILY_RESET_HOUR_LOCAL = 5
HTTP_TIMEOUT_SEC = 6.0

SUPPORTED_PLATFORMS: tuple[str, ...] = ("inapp", "tiktok", "instagram", "youtube", "facebook")
SUPPORTED_METRIC_KINDS: tuple[str, ...] = ("likes", "views")
SUPPORTED_WINDOWS: tuple[str, ...] = ("today", "week", "all")

DEFAULT_FESTIVAL_HASHTAGS: frozenset[str] = frozenset({"#stagebuddy", "#beachplease", "#costinesti"})
DISCLOSURE_HASHTAGS: frozenset[str] = frozenset({"#publicitate", "#ad"})

QUARANTINED_REVIEW_STATUS: FraudStatus = "QUARANTINED_REVIEW"
APPROVED_STATUS: FraudStatus = "APPROVED"
REVIEW_MESSAGE_I18N: dict[str, str] = {
    "ro": "Verificare automată în curs",
    "en": "Under review",
}
MAP_FIRST_100_KEY = "lb:map:first100"

_HASHTAG_RE = re.compile(r"#[A-Za-z0-9_]+")


def leaderboard_zset_key(platform: str, metric_kind: str, window: str) -> str:
    if platform not in SUPPORTED_PLATFORMS:
        raise ValueError(f"Unsupported platform: {platform}")
    if metric_kind not in SUPPORTED_METRIC_KINDS:
        raise ValueError(f"Unsupported metric_kind: {metric_kind}")
    if window not in SUPPORTED_WINDOWS:
        raise ValueError(f"Unsupported window: {window}")
    return f"lb:video:{platform}:{metric_kind}:{window}"


def map_exploration_zset_key(window: str) -> str:
    if window not in SUPPORTED_WINDOWS:
        raise ValueError(f"Unsupported window: {window}")
    return f"lb:map:exploration:{window}"


def today_reset_bucket_id(now: datetime | None = None) -> str:
    """Compute the active daily leaderboard bucket resetting at 05:00 Bucharest time."""
    local_dt = (now or datetime.now(timezone.utc)).astimezone(BUCHAREST_TZ)
    bucket_date = local_dt.date() if local_dt.hour >= DAILY_RESET_HOUR_LOCAL else (local_dt.date() - timedelta(days=1))
    return bucket_date.isoformat()


@dataclass(frozen=True)
class HttpRequest:
    """Transport-agnostic HTTP request used by live metric pollers and storage clients."""

    method: str
    url: str
    headers: Mapping[str, str]
    body: bytes | None = None
    timeout: float = HTTP_TIMEOUT_SEC


@dataclass(frozen=True)
class HttpResponse:
    """Decoded response including headers for ``X-Business-Use-Case-Usage`` inspection."""

    status: int
    body: Any
    headers: Mapping[str, str] = field(default_factory=dict)


Transport = Callable[[HttpRequest], Any]


def urllib_transport(request: HttpRequest) -> HttpResponse:
    """Stdlib JSON transport returning ``HttpResponse`` with headers."""
    req = urllib.request.Request(
        request.url,
        data=request.body,
        headers=dict(request.headers),
        method=request.method,
    )
    try:
        with urllib.request.urlopen(req, timeout=request.timeout) as response:
            raw = response.read().decode("utf-8")
            parsed = json.loads(raw) if raw else {}
            headers = {k.lower(): v for k, v in response.headers.items()}
            return HttpResponse(status=int(response.status), body=parsed, headers=headers)
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"Rank scheduler transport failed for {request.url.split('?', 1)[0]}: {exc}") from exc


@dataclass(frozen=True)
class PollingAssignment:
    """Assigned adaptive polling tier and cadence for a creator clip."""

    tier: PollingTier
    cadence_sec: int
    rank: int | None
    age_hours: float
    is_due: bool
    paused_reason: str | None = None
    next_poll_at_utc: str | None = None


@dataclass(frozen=True)
class CreatorClipRecord:
    """Normalized creator clip tracked across the 10-board StageBuddy leaderboards."""

    clip_id: str
    user_id: str
    handle: str
    platform: str
    views: int
    likes: int
    created_epoch_sec: int
    published_at_utc: datetime | None = None
    current_rank: int | None = None
    ticket_id: str | None = None
    ticket_status: str = "VALID"
    venue_attested: bool = True
    caption: str = ""
    hashtags: tuple[str, ...] = ("#stagebuddy",)
    has_watermark: bool = False
    tmk_pdqf_hash: str | None = None
    pdq_thumbnail_hash: str | None = None
    campaign_id: str | None = None
    is_sponsored: bool = False
    age_restricted_18_plus: bool = False
    view_spike_delta: int = 0
    z_score: float | None = None
    impressions_24h: int | None = None
    last_polled_at_utc: datetime | None = None
    window_tags: tuple[str, ...] = ("today", "week", "all")

    @property
    def resolved_published_at(self) -> datetime:
        if self.published_at_utc is not None:
            return _utc(self.published_at_utc)
        return datetime.fromtimestamp(self.created_epoch_sec, tz=timezone.utc)

    @property
    def has_disclosure_tag(self) -> bool:
        tags = _extract_hashtags(self.caption, self.hashtags)
        return bool(tags & DISCLOSURE_HASHTAGS)


@dataclass(frozen=True)
class AntiFraudVerdict:
    """Outcome of the 5-layer StageBuddy anti-fraud audit."""

    clip_id: str
    status: FraudStatus
    exclude_from_leaderboard: bool
    like_ratio: float
    failed_layers: tuple[str, ...]
    reasons: tuple[str, ...]
    message_i18n: dict[str, str] | None

    def to_review_record(self, evaluated_at_utc: str) -> dict[str, Any]:
        return {
            "clip_id": self.clip_id,
            "status": self.status,
            "exclude_from_leaderboard": self.exclude_from_leaderboard,
            "like_ratio": round(self.like_ratio, 6) if self.like_ratio != float("inf") else None,
            "failed_layers": list(self.failed_layers),
            "reasons": list(self.reasons),
            "message_i18n": self.message_i18n,
            "evaluated_at_utc": evaluated_at_utc,
        }


@dataclass(frozen=True)
class LeaderboardMilestoneEvent:
    """Top-3 celebration notification event emitted for Page 11 Notificări."""

    user_id: str
    platform: str
    metric_kind: str
    window: str
    rank: int
    clip_id: str
    required_tier: int
    category: str
    title_i18n: dict[str, str]
    body_i18n: dict[str, str]


@dataclass(frozen=True)
class RankSyncReport:
    """Result summary for one rank scheduler pass."""

    synced_at_utc: str
    mode: str
    total_clips: int
    polled_count: int
    skipped_not_due_count: int
    paused_dormant_count: int
    approved_count: int
    quarantined_count: int
    tier_counts: dict[str, int]
    quarantined_clip_ids: tuple[str, ...]
    milestones: tuple[LeaderboardMilestoneEvent, ...]
    throttled_platforms: tuple[str, ...]


def compute_leaderboard_score(metric: int, created_epoch_sec: int) -> float:
    """Compute IEEE-754 53-bit deterministic score with earliest-created tie-breaker."""
    if isinstance(metric, bool) or not isinstance(metric, int) or metric < 0:
        raise ValueError("metric must be a non-negative integer")
    if isinstance(created_epoch_sec, bool) or not isinstance(created_epoch_sec, int) or created_epoch_sec < 0:
        raise ValueError("created_epoch_sec must be a non-negative integer")
    if metric > MAX_EXACT_IEEE754_METRIC:
        raise ValueError(f"metric must not exceed {MAX_EXACT_IEEE754_METRIC} to preserve IEEE-754 precision")
    return float(metric) + (1.0 - (created_epoch_sec % TIE_BREAKER_WINDOW) / float(TIE_BREAKER_WINDOW))


def assign_polling_tier(
    rank: int | None,
    age_hours: float,
    *,
    last_polled_at_utc: datetime | None = None,
    now: datetime | None = None,
    is_dormant: bool = False,
) -> PollingAssignment:
    """Assign Hot (10m), Warm (30m), or Cold (4h) adaptive polling cadence."""
    if isinstance(age_hours, bool) or age_hours < 0:
        raise ValueError("age_hours must be non-negative")
    if rank is not None and (isinstance(rank, bool) or rank < 1):
        raise ValueError("rank must be >= 1 when provided")

    if (rank is not None and rank <= HOT_MAX_RANK) or age_hours < HOT_MAX_AGE_HOURS:
        tier: PollingTier = "HOT"
        cadence_sec = HOT_INTERVAL_SEC
    elif (rank is not None and rank <= WARM_MAX_RANK) or age_hours <= WARM_MAX_AGE_HOURS:
        tier = "WARM"
        cadence_sec = WARM_INTERVAL_SEC
    else:
        tier = "COLD"
        cadence_sec = COLD_INTERVAL_SEC

    moment = _utc(now) if now is not None else datetime.now(timezone.utc)
    if is_dormant:
        return PollingAssignment(
            tier=tier,
            cadence_sec=cadence_sec,
            rank=rank,
            age_hours=round(age_hours, 3),
            is_due=False,
            paused_reason="DORMANT_ZERO_IMPRESSIONS",
            next_poll_at_utc=None,
        )

    if last_polled_at_utc is None:
        return PollingAssignment(
            tier=tier,
            cadence_sec=cadence_sec,
            rank=rank,
            age_hours=round(age_hours, 3),
            is_due=True,
            next_poll_at_utc=_iso_z(moment),
        )

    last_dt = _utc(last_polled_at_utc)
    next_due = last_dt + timedelta(seconds=cadence_sec)
    return PollingAssignment(
        tier=tier,
        cadence_sec=cadence_sec,
        rank=rank,
        age_hours=round(age_hours, 3),
        is_due=moment >= next_due,
        next_poll_at_utc=_iso_z(next_due),
    )


def evaluate_anti_fraud(
    clip: CreatorClipRecord,
    *,
    festival_open_utc: datetime,
    festival_close_utc: datetime,
    known_ticket_owners: Mapping[str, str] | None = None,
    known_export_hashes: Mapping[str, str] | None = None,
    required_hashtags: frozenset[str] = DEFAULT_FESTIVAL_HASHTAGS,
) -> AntiFraudVerdict:
    """Evaluate all 5 anti-fraud layers and route anomalies to ``QUARANTINED_REVIEW``."""
    failed_layers: list[str] = []
    reasons: list[str] = []

    # Layer 1: 1:1 ticket-bound ownership.
    if not clip.ticket_id or not clip.ticket_id.strip() or clip.ticket_status != "VALID":
        failed_layers.append("layer_1_ticket_ownership")
        reasons.append("INVALID_OR_MISSING_TICKET")
    elif known_ticket_owners is not None:
        mapped_owner = known_ticket_owners.get(clip.ticket_id)
        if mapped_owner is not None and mapped_owner != clip.user_id:
            failed_layers.append("layer_1_ticket_ownership")
            reasons.append("TICKET_OWNERSHIP_CONFLICT")

    # Layer 2: [festival_open, close + 72h] timestamp window + venue attestation.
    open_dt = _utc(festival_open_utc)
    close_deadline = _utc(festival_close_utc) + timedelta(hours=FESTIVAL_CLOSE_GRACE_HOURS)
    published_dt = clip.resolved_published_at
    if not (open_dt <= published_dt <= close_deadline):
        failed_layers.append("layer_2_time_window_attestation")
        reasons.append("OUTSIDE_FESTIVAL_WINDOW")
    elif not clip.venue_attested:
        failed_layers.append("layer_2_time_window_attestation")
        reasons.append("MISSING_VENUE_ATTESTATION")

    # Layer 3: Caption #hashtag attribution & zero watermarks (+ #publicitate for sponsored).
    tags = _extract_hashtags(clip.caption, clip.hashtags)
    if clip.has_watermark:
        failed_layers.append("layer_3_hashtag_attribution")
        reasons.append("WATERMARK_DETECTED")
    elif not (tags & required_hashtags):
        failed_layers.append("layer_3_hashtag_attribution")
        reasons.append("MISSING_FESTIVAL_HASHTAG")
    elif (clip.is_sponsored or clip.campaign_id is not None) and not (tags & DISCLOSURE_HASHTAGS):
        failed_layers.append("layer_3_hashtag_attribution")
        reasons.append("MISSING_PUBLICITATE_DISCLOSURE")

    # Layer 4: Mandatory Tab 1 export lineage (TMK+PDQF or PDQ thumbnail hash).
    lineage_hash = (clip.tmk_pdqf_hash or "").strip() or (clip.pdq_thumbnail_hash or "").strip()
    if clip.platform != "inapp" and not lineage_hash:
        failed_layers.append("layer_4_export_lineage")
        reasons.append("MISSING_TMK_PDQF_LINEAGE")
    elif lineage_hash and known_export_hashes is not None:
        hash_owner = known_export_hashes.get(lineage_hash)
        if hash_owner is not None and hash_owner != clip.user_id:
            failed_layers.append("layer_4_export_lineage")
            reasons.append("EXPORT_LINEAGE_OWNERSHIP_CONFLICT")

    # Layer 5: SMM-panel engagement ratio & spike anomaly guard.
    if clip.views > 0:
        like_ratio = clip.likes / float(clip.views)
    elif clip.likes > 0:
        like_ratio = float("inf")
    else:
        like_ratio = 0.0

    spike_views = max(clip.views, clip.view_spike_delta)
    if like_ratio > SUSPICIOUS_HIGH_LIKE_RATIO:
        failed_layers.append("layer_5_ratio_anomaly")
        reasons.append("SUSPICIOUS_HIGH_LIKE_RATIO_GT_35_PCT")
    elif like_ratio < SUSPICIOUS_LOW_LIKE_RATIO and spike_views > SPIKE_VIEW_THRESHOLD:
        failed_layers.append("layer_5_ratio_anomaly")
        reasons.append("SUSPICIOUS_LOW_RATIO_ON_50K_SPIKE")
    elif clip.z_score is not None and clip.z_score >= 4.0 and (like_ratio > 0.25 or like_ratio < 0.002):
        failed_layers.append("layer_5_ratio_anomaly")
        reasons.append("SUSPICIOUS_ZSCORE_SPIKE")

    if failed_layers:
        return AntiFraudVerdict(
            clip_id=clip.clip_id,
            status=QUARANTINED_REVIEW_STATUS,
            exclude_from_leaderboard=True,
            like_ratio=like_ratio,
            failed_layers=tuple(dict.fromkeys(failed_layers)),
            reasons=tuple(dict.fromkeys(reasons)),
            message_i18n=dict(REVIEW_MESSAGE_I18N),
        )

    return AntiFraudVerdict(
        clip_id=clip.clip_id,
        status=APPROVED_STATUS,
        exclude_from_leaderboard=False,
        like_ratio=like_ratio,
        failed_layers=(),
        reasons=(),
        message_i18n=None,
    )


def parse_business_use_case_usage(header_value: str | None) -> dict[str, Any]:
    """Parse Meta ``X-Business-Use-Case-Usage`` header to throttle IG polling safely."""
    if not header_value or not header_value.strip():
        return {"max_usage_pct": 0, "should_throttle": False, "estimated_time_to_regain_access": 0}
    try:
        parsed = json.loads(header_value)
    except json.JSONDecodeError:
        return {"max_usage_pct": 0, "should_throttle": False, "estimated_time_to_regain_access": 0}

    max_pct = 0
    regain_min = 0
    if isinstance(parsed, Mapping):
        for entries in parsed.values():
            if not isinstance(entries, list):
                continue
            for entry in entries:
                if not isinstance(entry, Mapping):
                    continue
                for key in ("call_count", "total_cputime", "total_time"):
                    max_pct = max(max_pct, int(entry.get(key) or 0))
                regain_min = max(regain_min, int(entry.get("estimated_time_to_regain_access") or 0))
    return {
        "max_usage_pct": max_pct,
        "should_throttle": max_pct >= 80 or regain_min > 0,
        "estimated_time_to_regain_access": regain_min,
    }


def sandbox_creator_clips(now: datetime | None = None) -> list[CreatorClipRecord]:
    """Deterministic Costinești festival cohort across all 5 platforms + an anomaly case."""
    moment = _utc(now) if now is not None else datetime(2026, 7, 10, 18, 0, tzinfo=timezone.utc)
    return [
        CreatorClipRecord(
            clip_id="clip-tt-ioana-01",
            user_id="user-ioana",
            handle="@ioana.dance",
            platform="tiktok",
            views=120_000,
            likes=14_400,
            created_epoch_sec=int((moment - timedelta(hours=3)).timestamp()),
            published_at_utc=moment - timedelta(hours=3),
            current_rank=1,
            ticket_id="tkt-0000-0002",
            tmk_pdqf_hash="tmk-ioana-001",
            caption="Main Stage drop! #stagebuddy #beachplease",
            hashtags=("#stagebuddy", "#beachplease"),
        ),
        CreatorClipRecord(
            clip_id="clip-ig-ana-01",
            user_id="user-ana",
            handle="@ana.vibes",
            platform="instagram",
            views=90_000,
            likes=8_100,
            created_epoch_sec=int((moment - timedelta(hours=8)).timestamp()),
            published_at_utc=moment - timedelta(hours=8),
            current_rank=1,
            ticket_id="tkt-0000-0001",
            tmk_pdqf_hash="tmk-ana-001",
            caption="Apus la Costinești #stagebuddy #publicitate",
            hashtags=("#stagebuddy", "#publicitate"),
            campaign_id="camp-bt-2026",
            is_sponsored=True,
            impressions_24h=42_000,
        ),
        CreatorClipRecord(
            clip_id="clip-yt-festcrew-01",
            user_id="user-radu",
            handle="@festcrew",
            platform="youtube",
            views=48_000,
            likes=3_840,
            created_epoch_sec=int((moment - timedelta(hours=18)).timestamp()),
            published_at_utc=moment - timedelta(hours=18),
            current_rank=1,
            ticket_id="tkt-0000-0003",
            tmk_pdqf_hash="tmk-radu-001",
            caption="Costinești festival highlights #costinesti #stagebuddy",
            hashtags=("#costinesti", "#stagebuddy"),
        ),
        CreatorClipRecord(
            clip_id="clip-sb-andreea-01",
            user_id="user-andreea",
            handle="@andreea.bp",
            platform="inapp",
            views=12_480,
            likes=1_120,
            created_epoch_sec=int((moment - timedelta(hours=2)).timestamp()),
            published_at_utc=moment - timedelta(hours=2),
            current_rank=1,
            ticket_id="tkt-0000-0001",
            caption="Squad-ul complet la festival! #stagebuddy",
            hashtags=("#stagebuddy",),
        ),
        CreatorClipRecord(
            clip_id="clip-fb-ursus-18plus",
            user_id="user-mihai",
            handle="@mihai.page",
            platform="facebook",
            views=34_000,
            likes=2_720,
            created_epoch_sec=int((moment - timedelta(hours=55)).timestamp()),
            published_at_utc=moment - timedelta(hours=55),
            current_rank=2400,
            ticket_id="tkt-0000-0005",
            tmk_pdqf_hash="tmk-mihai-18p",
            caption="Sunset bar party #beachplease #publicitate",
            hashtags=("#beachplease", "#publicitate"),
            is_sponsored=True,
            age_restricted_18_plus=True,
        ),
    ]


class LeaderboardStore(Protocol):
    """Protocol implemented by Redis/Postgres sync sinks and the offline sandbox store."""

    def write_zset_score(self, zset_key: str, member: str, score: float) -> None:
        ...

    def remove_zset_member(self, zset_key: str, member: str) -> None:
        ...

    def upsert_snapshot(self, snapshot: Mapping[str, Any]) -> None:
        ...

    def upsert_fraud_review(self, review: Mapping[str, Any]) -> None:
        ...

    def record_milestone(self, event: LeaderboardMilestoneEvent) -> None:
        ...


class SandboxLeaderboardStore:
    """In-memory CQRS store mirroring Redis ZSETs + Postgres snapshots/fraud reviews."""

    def __init__(self) -> None:
        self.zsets: dict[str, dict[str, float]] = {}
        self.snapshots: dict[tuple[str, str, str, str], dict[str, Any]] = {}
        self.quarantined_reviews: dict[str, dict[str, Any]] = {}
        self.notifications: list[dict[str, Any]] = []
        self._milestone_seen: set[tuple[str, str, str, str]] = set()

    def write_zset_score(self, zset_key: str, member: str, score: float) -> None:
        bucket = self.zsets.setdefault(zset_key, {})
        bucket[member] = score

    def remove_zset_member(self, zset_key: str, member: str) -> None:
        bucket = self.zsets.get(zset_key)
        if bucket is not None:
            bucket.pop(member, None)

    def upsert_snapshot(self, snapshot: Mapping[str, Any]) -> None:
        key = (
            str(snapshot["platform"]),
            str(snapshot["metric_kind"]),
            str(snapshot["window"]),
            str(snapshot["clip_id"]),
        )
        self.snapshots[key] = dict(snapshot)
        self.quarantined_reviews.pop(str(snapshot["clip_id"]), None)

    def upsert_fraud_review(self, review: Mapping[str, Any]) -> None:
        clip_id = str(review["clip_id"])
        self.quarantined_reviews[clip_id] = dict(review)
        for key in [k for k in self.snapshots if k[3] == clip_id]:
            self.snapshots.pop(key, None)

    def record_milestone(self, event: LeaderboardMilestoneEvent) -> None:
        dedup = (event.clip_id, event.platform, event.metric_kind, event.window)
        if dedup in self._milestone_seen:
            return
        self._milestone_seen.add(dedup)
        self.notifications.append(asdict(event))

    def get_board(
        self,
        platform: str,
        metric_kind: str,
        window: str,
        *,
        viewer_is_adult_18_plus: bool = True,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        """Return ranked entries from ZSET order with <18 alcohol RLS exclusion."""
        zset_key = leaderboard_zset_key(platform, metric_kind, window)
        scores = self.zsets.get(zset_key, {})
        ranked_ids = [
            member
            for member, _score in sorted(scores.items(), key=lambda pair: (-pair[1], pair[0]))
        ]
        rows: list[dict[str, Any]] = []
        for clip_id in ranked_ids:
            snap = self.snapshots.get((platform, metric_kind, window, clip_id))
            if snap is None:
                continue
            if not viewer_is_adult_18_plus and snap.get("age_restricted_18_plus"):
                continue
            rows.append({**snap, "rank": len(rows) + 1})
            if len(rows) >= limit:
                break
        return rows


class UpstashPostgresLeaderboardStore:
    """Live Redis ZSET + Supabase PostgREST sink with local read-cache mirror."""

    def __init__(
        self,
        *,
        redis_url: str = "",
        redis_token: str = "",
        supabase_url: str = "",
        supabase_key: str = "",
        transport: Transport = urllib_transport,
    ) -> None:
        self._redis_url = redis_url.rstrip("/")
        self._redis_token = redis_token
        self._supabase_url = supabase_url.rstrip("/")
        self._supabase_key = supabase_key
        self._transport = transport
        self.mirror = SandboxLeaderboardStore()

    def write_zset_score(self, zset_key: str, member: str, score: float) -> None:
        if self._redis_url and self._redis_token:
            req = HttpRequest(
                method="POST",
                url=f"{self._redis_url}/pipeline",
                headers={
                    "Authorization": f"Bearer {self._redis_token}",
                    "Content-Type": "application/json",
                },
                body=json.dumps([["ZADD", zset_key, str(score), member]]).encode("utf-8"),
            )
            self._transport(req)
        self.mirror.write_zset_score(zset_key, member, score)

    def remove_zset_member(self, zset_key: str, member: str) -> None:
        if self._redis_url and self._redis_token:
            req = HttpRequest(
                method="POST",
                url=f"{self._redis_url}/pipeline",
                headers={
                    "Authorization": f"Bearer {self._redis_token}",
                    "Content-Type": "application/json",
                },
                body=json.dumps([["ZREM", zset_key, member]]).encode("utf-8"),
            )
            self._transport(req)
        self.mirror.remove_zset_member(zset_key, member)

    def upsert_snapshot(self, snapshot: Mapping[str, Any]) -> None:
        if self._supabase_url and self._supabase_key:
            req = HttpRequest(
                method="POST",
                url=f"{self._supabase_url}/rest/v1/leaderboard_snapshots?on_conflict=platform,metric_kind,window,clip_id",
                headers={
                    "apikey": self._supabase_key,
                    "Authorization": f"Bearer {self._supabase_key}",
                    "Content-Type": "application/json",
                    "Prefer": "resolution=merge-duplicates",
                },
                body=json.dumps(dict(snapshot)).encode("utf-8"),
            )
            self._transport(req)
        self.mirror.upsert_snapshot(snapshot)

    def upsert_fraud_review(self, review: Mapping[str, Any]) -> None:
        if self._supabase_url and self._supabase_key:
            req = HttpRequest(
                method="POST",
                url=f"{self._supabase_url}/rest/v1/clip_fraud_reviews?on_conflict=clip_id",
                headers={
                    "apikey": self._supabase_key,
                    "Authorization": f"Bearer {self._supabase_key}",
                    "Content-Type": "application/json",
                    "Prefer": "resolution=merge-duplicates",
                },
                body=json.dumps(dict(review)).encode("utf-8"),
            )
            self._transport(req)
        self.mirror.upsert_fraud_review(review)

    def record_milestone(self, event: LeaderboardMilestoneEvent) -> None:
        self.mirror.record_milestone(event)


class RankScheduler:
    """Adaptive Hot/Warm/Cold leaderboard sync & 5-layer anti-fraud scheduler."""

    def __init__(
        self,
        store: LeaderboardStore | None = None,
        *,
        festival_open_utc: datetime | None = None,
        festival_close_utc: datetime | None = None,
        environ: Mapping[str, str] | None = None,
        transport: Transport = urllib_transport,
    ) -> None:
        env = os.environ if environ is None else environ
        self._env = env
        self._transport = transport
        self.store = store or _build_store(env, transport)
        self.festival_open_utc = festival_open_utc or datetime(2026, 7, 8, 12, 0, tzinfo=timezone.utc)
        self.festival_close_utc = festival_close_utc or datetime(2026, 7, 13, 6, 0, tzinfo=timezone.utc)
        self.mode = "sandbox" if isinstance(self.store, SandboxLeaderboardStore) else "live"
        self._throttled_platforms: set[str] = set()

    def plan_clip(
        self,
        clip: CreatorClipRecord,
        *,
        now: datetime | None = None,
        force: bool = False,
    ) -> PollingAssignment:
        moment = _utc(now) if now is not None else datetime.now(timezone.utc)
        age_hours = max(0.0, (moment - clip.resolved_published_at).total_seconds() / 3600.0)
        is_dormant = clip.platform == "instagram" and clip.impressions_24h == 0
        assignment = assign_polling_tier(
            clip.current_rank,
            age_hours,
            last_polled_at_utc=clip.last_polled_at_utc,
            now=moment,
            is_dormant=is_dormant,
        )
        if force and not is_dormant and not assignment.is_due:
            return PollingAssignment(
                tier=assignment.tier,
                cadence_sec=assignment.cadence_sec,
                rank=assignment.rank,
                age_hours=assignment.age_hours,
                is_due=True,
                paused_reason=assignment.paused_reason,
                next_poll_at_utc=_iso_z(moment),
            )
        return assignment

    def sync_once(
        self,
        clips: Sequence[CreatorClipRecord] | None = None,
        *,
        now: datetime | None = None,
        force: bool = False,
        known_ticket_owners: Mapping[str, str] | None = None,
        known_export_hashes: Mapping[str, str] | None = None,
    ) -> RankSyncReport:
        """Execute one adaptive polling + 5-layer anti-fraud + Redis ZSET sync pass."""
        moment = _utc(now) if now is not None else datetime.now(timezone.utc)
        timestamp_utc = _iso_z(moment)
        cohort = list(clips) if clips is not None else sandbox_creator_clips(moment)

        tier_counts: dict[str, int] = {"HOT": 0, "WARM": 0, "COLD": 0}
        polled_count = 0
        skipped_not_due = 0
        paused_dormant = 0
        approved_clips: list[CreatorClipRecord] = []
        quarantined_ids: list[str] = []
        self._throttled_platforms.clear()

        for clip in cohort:
            plan = self.plan_clip(clip, now=moment, force=force)
            tier_counts[plan.tier] += 1

            if plan.paused_reason is not None:
                paused_dormant += 1
                continue
            if not plan.is_due:
                skipped_not_due += 1
                continue
            if clip.platform in self._throttled_platforms:
                skipped_not_due += 1
                continue

            polled_count += 1
            refreshed = self._refresh_metrics_if_live(clip)
            verdict = evaluate_anti_fraud(
                refreshed,
                festival_open_utc=self.festival_open_utc,
                festival_close_utc=self.festival_close_utc,
                known_ticket_owners=known_ticket_owners,
                known_export_hashes=known_export_hashes,
            )
            if verdict.status == QUARANTINED_REVIEW_STATUS:
                quarantined_ids.append(refreshed.clip_id)
                self._remove_from_all_zsets(refreshed)
                self.store.upsert_fraud_review(verdict.to_review_record(timestamp_utc))
                continue

            approved_clips.append(refreshed)
            self._write_approved_clip(refreshed, moment, timestamp_utc)

        milestones = self._emit_top3_milestones(approved_clips)
        return RankSyncReport(
            synced_at_utc=timestamp_utc,
            mode=self.mode,
            total_clips=len(cohort),
            polled_count=polled_count,
            skipped_not_due_count=skipped_not_due,
            paused_dormant_count=paused_dormant,
            approved_count=len(approved_clips),
            quarantined_count=len(quarantined_ids),
            tier_counts=tier_counts,
            quarantined_clip_ids=tuple(quarantined_ids),
            milestones=milestones,
            throttled_platforms=tuple(sorted(self._throttled_platforms)),
        )

    def run_loop(
        self,
        clips_provider: Callable[[], Sequence[CreatorClipRecord]],
        *,
        max_iterations: int | None = None,
        interval_sec: float = HOT_INTERVAL_SEC,
        sleep_fn: Callable[[float], None] = time.sleep,
        stop_event: threading.Event | None = None,
    ) -> list[RankSyncReport]:
        reports: list[RankSyncReport] = []
        iteration = 0
        while True:
            if stop_event is not None and stop_event.is_set():
                break
            reports.append(self.sync_once(clips_provider()))
            iteration += 1
            if max_iterations is not None and iteration >= max_iterations:
                break
            if stop_event is not None and stop_event.is_set():
                break
            sleep_fn(interval_sec)
        return reports

    def _refresh_metrics_if_live(self, clip: CreatorClipRecord) -> CreatorClipRecord:
        force_sandbox = self._env.get("STAGEBUDDY_FORCE_SANDBOX", "").strip().lower() in ("1", "true", "yes")
        if force_sandbox:
            return clip

        if clip.platform == "youtube" and self._env.get("YOUTUBE_API_KEY", "").strip():
            return self._poll_youtube_clip(clip, self._env["YOUTUBE_API_KEY"].strip())
        if clip.platform == "instagram" and self._env.get("IG_GRAPH_ACCESS_TOKEN", "").strip():
            return self._poll_instagram_clip(clip, self._env["IG_GRAPH_ACCESS_TOKEN"].strip())
        return clip

    def _poll_youtube_clip(self, clip: CreatorClipRecord, api_key: str) -> CreatorClipRecord:
        query = urllib.parse.urlencode({"part": "statistics", "id": clip.clip_id, "key": api_key})
        req = HttpRequest(
            method="GET",
            url=f"https://www.googleapis.com/youtube/v3/videos?{query}",
            headers={"Accept": "application/json"},
        )
        try:
            res = self._transport(req)
            body = res.body if isinstance(res, HttpResponse) else res
            items = (body or {}).get("items") or []
            if not items:
                return clip
            stats = items[0].get("statistics") or {}
            views = int(stats.get("viewCount", clip.views))
            likes = int(stats.get("likeCount", clip.likes))
            delta = max(0, views - clip.views)
            return CreatorClipRecord(
                **{
                    **asdict(clip),
                    "views": views,
                    "likes": likes,
                    "view_spike_delta": max(clip.view_spike_delta, delta),
                }
            )
        except Exception as exc:
            LOGGER.warning("YouTube leaderboard refresh failed for %s: %s", clip.clip_id, exc)
            return clip

    def _poll_instagram_clip(self, clip: CreatorClipRecord, access_token: str) -> CreatorClipRecord:
        query = urllib.parse.urlencode({"metric": "views,likes", "access_token": access_token})
        req = HttpRequest(
            method="GET",
            url=f"https://graph.facebook.com/v26.0/{clip.clip_id}/insights?{query}",
            headers={"Accept": "application/json"},
        )
        try:
            res = self._transport(req)
            if isinstance(res, HttpResponse):
                usage = parse_business_use_case_usage(res.headers.get("x-business-use-case-usage"))
                if usage["should_throttle"]:
                    self._throttled_platforms.add("instagram")
                body = res.body
            else:
                body = res
            views = clip.views
            likes = clip.likes
            for item in (body or {}).get("data") or []:
                name = item.get("name")
                val = ((item.get("values") or [{}])[0]).get("value")
                if name == "views" and val is not None:
                    views = int(val)
                elif name == "likes" and val is not None:
                    likes = int(val)
            delta = max(0, views - clip.views)
            return CreatorClipRecord(
                **{
                    **asdict(clip),
                    "views": views,
                    "likes": likes,
                    "view_spike_delta": max(clip.view_spike_delta, delta),
                }
            )
        except Exception as exc:
            LOGGER.warning("Instagram leaderboard refresh failed for %s: %s", clip.clip_id, exc)
            return clip

    def _remove_from_all_zsets(self, clip: CreatorClipRecord) -> None:
        if clip.platform not in SUPPORTED_PLATFORMS:
            return
        for metric_kind in SUPPORTED_METRIC_KINDS:
            for window in SUPPORTED_WINDOWS:
                self.store.remove_zset_member(
                    leaderboard_zset_key(clip.platform, metric_kind, window),
                    clip.clip_id,
                )

    def _write_approved_clip(self, clip: CreatorClipRecord, moment: datetime, timestamp_utc: str) -> None:
        if clip.platform not in SUPPORTED_PLATFORMS:
            raise ValueError(f"Unsupported platform: {clip.platform}")
        bucket_today = today_reset_bucket_id(moment)
        for metric_kind, metric_val in (("views", clip.views), ("likes", clip.likes)):
            score = compute_leaderboard_score(metric_val, clip.created_epoch_sec)
            for window in clip.window_tags:
                zkey = leaderboard_zset_key(clip.platform, metric_kind, window)
                self.store.write_zset_score(zkey, clip.clip_id, score)
                self.store.upsert_snapshot(
                    {
                        "platform": clip.platform,
                        "metric_kind": metric_kind,
                        "window": window,
                        "bucket_key": bucket_today if window == "today" else window,
                        "clip_id": clip.clip_id,
                        "user_id": clip.user_id,
                        "handle": clip.handle,
                        "metric_value": metric_val,
                        "score": score,
                        "is_sponsored": clip.is_sponsored or clip.campaign_id is not None,
                        "has_publicitate_badge": clip.has_disclosure_tag,
                        "age_restricted_18_plus": clip.age_restricted_18_plus,
                        "status": APPROVED_STATUS,
                        "synced_at_utc": timestamp_utc,
                    }
                )

    def _emit_top3_milestones(self, approved: Sequence[CreatorClipRecord]) -> tuple[LeaderboardMilestoneEvent, ...]:
        events: list[LeaderboardMilestoneEvent] = []
        grouped: dict[tuple[str, str, str], list[tuple[float, CreatorClipRecord]]] = {}
        for clip in approved:
            for metric_kind, metric_val in (("views", clip.views), ("likes", clip.likes)):
                score = compute_leaderboard_score(metric_val, clip.created_epoch_sec)
                for window in clip.window_tags:
                    grouped.setdefault((clip.platform, metric_kind, window), []).append((score, clip))

        for (platform, metric_kind, window), rows in sorted(grouped.items()):
            rows.sort(key=lambda item: (-item[0], item[1].clip_id))
            for idx, (_score, clip) in enumerate(rows[:3], start=1):
                event = LeaderboardMilestoneEvent(
                    user_id=clip.user_id,
                    platform=platform,
                    metric_kind=metric_kind,
                    window=window,
                    rank=idx,
                    clip_id=clip.clip_id,
                    required_tier=4,
                    category="leaderboard",
                    title_i18n={
                        "ro": f"Top {idx} în clasament ({platform})!",
                        "en": f"Top {idx} on {platform} leaderboard!",
                    },
                    body_i18n={
                        "ro": f"Clipul tău este pe locul #{idx} la {metric_kind} ({window}).",
                        "en": f"Your clip reached rank #{idx} for {metric_kind} ({window}).",
                    },
                )
                self.store.record_milestone(event)
                events.append(event)
        return tuple(events)


def _extract_hashtags(caption: str, explicit: Iterable[str]) -> set[str]:
    found = {tag.strip().lower() for tag in explicit if isinstance(tag, str) and tag.strip().startswith("#")}
    for match in _HASHTAG_RE.findall(caption or ""):
        found.add(match.lower())
    return found


def _utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _iso_z(dt: datetime) -> str:
    return _utc(dt).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _build_store(env: Mapping[str, str], transport: Transport) -> LeaderboardStore:
    force_sandbox = env.get("STAGEBUDDY_FORCE_SANDBOX", "").strip().lower() in ("1", "true", "yes")
    redis_url = env.get("UPSTASH_REDIS_REST_URL", "").strip()
    redis_token = env.get("UPSTASH_REDIS_REST_TOKEN", "").strip()
    sb_url = env.get("SUPABASE_URL", "").strip()
    sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not force_sandbox and ((redis_url and redis_token) or (sb_url and sb_key)):
        return UpstashPostgresLeaderboardStore(
            redis_url=redis_url,
            redis_token=redis_token,
            supabase_url=sb_url,
            supabase_key=sb_key,
            transport=transport,
        )
    return SandboxLeaderboardStore()


__all__ = [
    "APPROVED_STATUS",
    "AntiFraudVerdict",
    "COLD_INTERVAL_SEC",
    "COLD_MAX_RANK",
    "CreatorClipRecord",
    "DAILY_RESET_HOUR_LOCAL",
    "DEFAULT_FESTIVAL_HASHTAGS",
    "FESTIVAL_CLOSE_GRACE_HOURS",
    "HOT_INTERVAL_SEC",
    "HOT_MAX_AGE_HOURS",
    "HOT_MAX_RANK",
    "LeaderboardMilestoneEvent",
    "MAP_FIRST_100_KEY",
    "MAX_EXACT_IEEE754_METRIC",
    "PollingAssignment",
    "PollingTier",
    "QUARANTINED_REVIEW_STATUS",
    "REVIEW_MESSAGE_I18N",
    "RankScheduler",
    "RankSyncReport",
    "SPIKE_VIEW_THRESHOLD",
    "SUPPORTED_METRIC_KINDS",
    "SUPPORTED_PLATFORMS",
    "SUPPORTED_WINDOWS",
    "SUSPICIOUS_HIGH_LIKE_RATIO",
    "SUSPICIOUS_LOW_LIKE_RATIO",
    "SandboxLeaderboardStore",
    "TIE_BREAKER_WINDOW",
    "UpstashPostgresLeaderboardStore",
    "WARM_INTERVAL_SEC",
    "WARM_MAX_AGE_HOURS",
    "WARM_MAX_RANK",
    "assign_polling_tier",
    "compute_leaderboard_score",
    "evaluate_anti_fraud",
    "leaderboard_zset_key",
    "map_exploration_zset_key",
    "parse_business_use_case_usage",
    "sandbox_creator_clips",
    "today_reset_bucket_id",
]
