"""Typed records and locked Tier 1 invariants for StageBuddy Agent 2."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

AudioTier = Literal["TIER_A_GLOBAL", "TIER_A_BRAND_AD", "TIER_B_ORGANIC"]
EditJobStatus = Literal["PROCESSING", "READY", "RETAKE_REQUIRED", "BLOCKED_SAFETY"]
CutSource = Literal["user", "broll"]
WorkerMode = Literal["live", "sandbox"]

AUDIO_TIERS: tuple[AudioTier, ...] = ("TIER_A_GLOBAL", "TIER_A_BRAND_AD", "TIER_B_ORGANIC")
EDIT_JOB_STATUSES: tuple[EditJobStatus, ...] = (
    "PROCESSING",
    "READY",
    "RETAKE_REQUIRED",
    "BLOCKED_SAFETY",
)
CUT_SOURCES: tuple[CutSource, ...] = ("user", "broll")

# Locked invariants from docs/SPEC.md Sections 3.3 & 5.2 and packages/shared/src/contracts/model.ts
SAFE_BOX = "823x960"
SAFE_BOX_ORIGIN = (65, 288)
SPARK_AD_SAFE_BOX = "660x840"
SPARK_AD_ORIGIN = (120, 840)
LUFS_TARGET = -14
CROWD_HIGHPASS_HZ = 130
CROWD_JCUT_GAIN = 0.20
MASTER_TRACK_GAIN = 0.80
MIN_REAL_FOOTAGE_RATIO = 0.60
MAX_REAL_FOOTAGE_RATIO = 0.80
MAX_BROLL_RATIO = 0.30
MIN_EFFECTIVE_BROLL_RATIO = 0.20
BEAT_ANTICIPATION_MIN_MS = 33
BEAT_ANTICIPATION_MAX_MS = 67
PREVIEW_LOOP_SEC = 3.0
MAX_SIDECAR_HASHTAGS = 5
DISCLOSURE_HASHTAGS: tuple[str, str] = ("#publicitate", "#ad")
USABILITY_RETAKE_THRESHOLD = 40
WBT_SWIPE_MIN_USABILITY = 78
MAX_FLASH_HZ = 2.5
DEFAULT_CDN_BASE_URL = "https://cdn.stagebuddy.ro"


@dataclass(frozen=True)
class EditVideoInput:
    """Validated request payload for Agent 2 video analysis and rendering."""

    raw_storage_path: str
    template_id: str
    trend_id: str
    campaign_id: str | None = None
    audio_tier: AudioTier = "TIER_A_GLOBAL"
    luma_samples: tuple[float, ...] | None = None
    sharpness_var: float | None = None
    mic_clip_ratio: float | None = None
    mock_safety_flag: bool = False


@dataclass(frozen=True)
class SignalGateResult:
    """Deterministic Stage 2 signal gate outcome."""

    passed: bool
    retake_required: bool
    black_pocket: bool
    blurry: bool
    mic_clipped: bool
    mean_luma: float
    dark_frame_ratio: float
    sharpness_var: float
    mic_clip_ratio: float
    audio_recovery_mode: str
    signal_score: int
    reasons: tuple[str, ...]


@dataclass(frozen=True)
class SafetyAnalysis:
    """Sightengine + Gemini PR/brand-safety assessment."""

    pr_safety_flag: bool
    sightengine_safe: bool
    gemini_pr_safe: bool
    reasons: tuple[str, ...]


@dataclass(frozen=True)
class BeatAnalysis:
    """ACRCloud / beat_this rhythmic anchor data."""

    bpm: float
    beat_times_sec: tuple[float, ...]
    hook_start_sec: float
    play_offset_ms: int
    matched_isrc: str | None
    source: str


@dataclass(frozen=True)
class AnalysisResult:
    """Combined Stage 3 parallel AI & beat lock result."""

    safety: SafetyAnalysis
    beats: BeatAnalysis
    usability_score: int
    wbt_swipe_eligible: bool
    mode: WorkerMode


@dataclass(frozen=True)
class BrollClip:
    """Curated, rights-checkable festival B-roll asset."""

    clip_id: str
    artist_name: str
    lighting_tag: str
    camera_motion: str
    r2_clip_url: str
    duration_sec: float
    is_rights_cleared: bool


@dataclass(frozen=True)
class TrendRecipe:
    """Normalized editing recipe consumed by Agent 2 renderer."""

    trend_id: str
    category: str
    bpm_range: tuple[int, int]
    duration_sec: float
    broll_ratio: float
    beat_offset_ms: int
    color_lut_preset: str
    lighting_tag: str
    camera_motion: tuple[str, ...]
    caption: str
    hashtags: tuple[str, ...]
    flash_rate_hz_max: float = MAX_FLASH_HZ


@dataclass(frozen=True)
class RenderBundle:
    """SPEC 5.2 response payload plus internal NVENC/Shotstack metadata."""

    response: dict[str, Any]
    ffmpeg_command: tuple[str, ...]
    shotstack_payload: dict[str, Any] | None
    selected_broll: tuple[BrollClip, ...]
    audio_recovery_mode: str
    wbt_swipe_eligible: bool
