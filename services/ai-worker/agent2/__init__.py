"""StageBuddy Modal Agent 2: <25s Hybrid Auto-Editor & NVENC Render Pipeline."""

from .analyzer import analyze_clip, has_live_ai_credentials
from .models import (
    AUDIO_TIERS,
    EDIT_JOB_STATUSES,
    EditVideoInput,
    LUFS_TARGET,
    MAX_BROLL_RATIO,
    MAX_REAL_FOOTAGE_RATIO,
    MIN_REAL_FOOTAGE_RATIO,
    RenderBundle,
    SAFE_BOX,
)
from .renderer import (
    build_ffmpeg_nvenc_command,
    build_shotstack_fallback_payload,
    build_sidecar_json,
    build_wave_cuts,
    process_edit_video,
    recut_vibe,
    resolve_recipe,
    select_rights_cleared_broll,
)
from .signal_gate import evaluate_signal_gate

__all__ = [
    "AUDIO_TIERS",
    "EDIT_JOB_STATUSES",
    "EditVideoInput",
    "LUFS_TARGET",
    "MAX_BROLL_RATIO",
    "MAX_REAL_FOOTAGE_RATIO",
    "MIN_REAL_FOOTAGE_RATIO",
    "RenderBundle",
    "SAFE_BOX",
    "analyze_clip",
    "build_ffmpeg_nvenc_command",
    "build_shotstack_fallback_payload",
    "build_sidecar_json",
    "build_wave_cuts",
    "evaluate_signal_gate",
    "has_live_ai_credentials",
    "process_edit_video",
    "recut_vibe",
    "resolve_recipe",
    "select_rights_cleared_broll",
]
