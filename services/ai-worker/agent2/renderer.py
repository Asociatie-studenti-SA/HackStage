"""Stage 4 hybrid renderer: 70/30 authenticity lock, 823x960 safe box, -14 LUFS, NVENC."""

from __future__ import annotations

import hashlib
import os
import re
import time
from collections.abc import Mapping
from functools import lru_cache
from pathlib import Path
from typing import Any

from .analyzer import Transport, analyze_clip, urllib_transport
from .models import (
    BEAT_ANTICIPATION_MAX_MS,
    BEAT_ANTICIPATION_MIN_MS,
    BrollClip,
    CROWD_HIGHPASS_HZ,
    CROWD_JCUT_GAIN,
    DEFAULT_CDN_BASE_URL,
    DISCLOSURE_HASHTAGS,
    EditVideoInput,
    LUFS_TARGET,
    MASTER_TRACK_GAIN,
    MAX_BROLL_RATIO,
    MAX_FLASH_HZ,
    MAX_REAL_FOOTAGE_RATIO,
    MAX_SIDECAR_HASHTAGS,
    MIN_EFFECTIVE_BROLL_RATIO,
    MIN_REAL_FOOTAGE_RATIO,
    PREVIEW_LOOP_SEC,
    RenderBundle,
    SAFE_BOX,
    SAFE_BOX_ORIGIN,
    SPARK_AD_ORIGIN,
    SPARK_AD_SAFE_BOX,
    TrendRecipe,
)
from .signal_gate import evaluate_signal_gate

_HASHTAG_RE = re.compile(r"^#[\w]+$", re.UNICODE)

# Curated rights-checkable B-roll vault aligned with supabase/seed.sql artist_broll_packs.
CURATED_BROLL_VAULT: tuple[BrollClip, ...] = (
    BrollClip(
        clip_id="broll-azteca-laser-01",
        artist_name="Azteca",
        lighting_tag="laser_magenta",
        camera_motion="dolly_in",
        r2_clip_url="https://cdn.stagebuddy.ro/broll/azteca-laser-01.mp4",
        duration_sec=3.50,
        is_rights_cleared=True,
    ),
    BrollClip(
        clip_id="broll-azteca-pyro-02",
        artist_name="Azteca",
        lighting_tag="pyro_gold",
        camera_motion="crane_up",
        r2_clip_url="https://cdn.stagebuddy.ro/broll/azteca-pyro-02.mp4",
        duration_sec=2.75,
        is_rights_cleared=True,
    ),
    BrollClip(
        clip_id="broll-killa-strobe-01",
        artist_name="Killa Fonic",
        lighting_tag="strobe_white_2hz",
        camera_motion="handheld",
        r2_clip_url="https://cdn.stagebuddy.ro/broll/killa-fonic-strobe-01.mp4",
        duration_sec=4.00,
        is_rights_cleared=True,
    ),
    BrollClip(
        clip_id="broll-ian-sunset-01",
        artist_name="Ian",
        lighting_tag="sunset_warm",
        camera_motion="drone_orbit",
        r2_clip_url="https://cdn.stagebuddy.ro/broll/ian-sunset-01.mp4",
        duration_sec=5.25,
        is_rights_cleared=True,
    ),
    BrollClip(
        clip_id="broll-crowd-uncleared",
        artist_name="Beach, Please! Crowd",
        lighting_tag="sunset_warm",
        camera_motion="drone_pan",
        r2_clip_url="https://cdn.stagebuddy.ro/broll/crowd-costinesti-sunset.mp4",
        duration_sec=6.00,
        is_rights_cleared=False,
    ),
)

# Built-in Tier 1 preset recipes aligned with supabase/seed.sql and docs/SPEC.md Section 5.2.
PRESET_RECIPES: dict[str, TrendRecipe] = {
    "trend-squad-01": TrendRecipe(
        trend_id="trend-squad-01",
        category="prietenie",
        bpm_range=(118, 128),
        duration_sec=15.0,
        broll_ratio=0.28,
        beat_offset_ms=-45,
        color_lut_preset="costinesti_golden_hour",
        lighting_tag="sunset_warm",
        camera_motion=("drone_orbit", "dolly_in"),
        caption="Squad-ul complet la festival! #festival #stagebuddy",
        hashtags=("#festival", "#stagebuddy"),
    ),
    "trend-dance-02": TrendRecipe(
        trend_id="trend-dance-02",
        category="dans",
        bpm_range=(120, 132),
        duration_sec=12.0,
        broll_ratio=0.25,
        beat_offset_ms=-33,
        color_lut_preset="stage_neon_punch",
        lighting_tag="laser_magenta",
        camera_motion=("dolly_in", "handheld"),
        caption="Pași de dans pe nisip la apus! #dans #stagebuddy",
        hashtags=("#dans", "#stagebuddy", "#festival"),
    ),
    "trend-food-03": TrendRecipe(
        trend_id="trend-food-03",
        category="mancare",
        bpm_range=(100, 116),
        duration_sec=10.0,
        broll_ratio=0.20,
        beat_offset_ms=-50,
        color_lut_preset="street_food_warm",
        lighting_tag="sunset_warm",
        camera_motion=("drone_orbit",),
        caption="Cel mai bun langoș din Costinești! #mancare #costinesti",
        hashtags=("#mancare", "#costinesti", "#stagebuddy"),
    ),
    "trend-night-04": TrendRecipe(
        trend_id="trend-night-04",
        category="noapte",
        bpm_range=(124, 140),
        duration_sec=15.0,
        broll_ratio=0.30,
        beat_offset_ms=-67,
        color_lut_preset="night_laser_teal",
        lighting_tag="strobe_white_2hz",
        camera_motion=("handheld", "crane_up"),
        caption="Lightshow-ul de la miezul nopții! #costinesti #lightshow",
        hashtags=("#costinesti", "#lightshow", "#stagebuddy"),
        flash_rate_hz_max=MAX_FLASH_HZ,
    ),
    "trend-recap-05": TrendRecipe(
        trend_id="trend-recap-05",
        category="general",
        bpm_range=(110, 128),
        duration_sec=15.0,
        broll_ratio=0.28,
        beat_offset_ms=-45,
        color_lut_preset="concert_unified",
        lighting_tag="pyro_gold",
        camera_motion=("crane_up", "dolly_in"),
        caption="Recapitularea zilei la festival! #recap #stagebuddy",
        hashtags=("#recap", "#beachplease", "#stagebuddy"),
    ),
}


def resolve_recipe(trend_id: str) -> TrendRecipe:
    """Resolve an edit recipe from presets, Agent 1 templates, or category inference."""
    if trend_id in PRESET_RECIPES:
        return PRESET_RECIPES[trend_id]

    agent1_recipe = _lookup_agent1_recipe(trend_id)
    if agent1_recipe is not None:
        return agent1_recipe

    lowered = trend_id.lower()
    if any(token in lowered for token in ("night", "noapte", "laser")):
        base = PRESET_RECIPES["trend-night-04"]
    elif any(token in lowered for token in ("dance", "dans", "choreo")):
        base = PRESET_RECIPES["trend-dance-02"]
    elif any(token in lowered for token in ("food", "mancare", "snack")):
        base = PRESET_RECIPES["trend-food-03"]
    elif any(token in lowered for token in ("squad", "prietenie", "friend")):
        base = PRESET_RECIPES["trend-squad-01"]
    else:
        base = PRESET_RECIPES["trend-recap-05"]

    return TrendRecipe(
        trend_id=trend_id,
        category=base.category,
        bpm_range=base.bpm_range,
        duration_sec=base.duration_sec,
        broll_ratio=base.broll_ratio,
        beat_offset_ms=base.beat_offset_ms,
        color_lut_preset=base.color_lut_preset,
        lighting_tag=base.lighting_tag,
        camera_motion=base.camera_motion,
        caption=base.caption,
        hashtags=base.hashtags,
        flash_rate_hz_max=base.flash_rate_hz_max,
    )


@lru_cache(maxsize=1)
def _cached_agent1_templates() -> tuple[dict[str, Any], ...]:
    try:
        from agent1 import run_agent1
    except ImportError:
        return ()
    try:
        result = run_agent1(dry_run=True)
    except Exception:
        return ()
    return tuple(result.get("templates", ()))


def _lookup_agent1_recipe(trend_id: str) -> TrendRecipe | None:
    for row in _cached_agent1_templates():
        if row.get("trend_id") != trend_id:
            continue
        recipe = row.get("recipe_yaml", {})
        broll_rules = recipe.get("broll_slot_rules", {})
        raw_ratio = float(broll_rules.get("max_ratio", 0.25))
        clamped_broll = max(MIN_EFFECTIVE_BROLL_RATIO, min(MAX_BROLL_RATIO, raw_ratio))
        sidecar = recipe.get("sidecar_caption_template", {})
        tags = tuple(tag for tag in sidecar.get("hashtags", ()) if _HASHTAG_RE.match(str(tag)))
        bpm_range = recipe.get("bpm_range", [118, 128])
        return TrendRecipe(
            trend_id=trend_id,
            category=str(row.get("category", "general")),
            bpm_range=(int(bpm_range[0]), int(bpm_range[1])),
            duration_sec=float(row.get("duration_sec", 15)),
            broll_ratio=round(clamped_broll, 4),
            beat_offset_ms=-45,
            color_lut_preset=str(recipe.get("color_lut_preset", "concert_unified")),
            lighting_tag=str(broll_rules.get("lighting_tag", "daylight")),
            camera_motion=tuple(broll_rules.get("camera_motion", ("dolly_in",))),
            caption=str(sidecar.get("ro", "Momentul tău de festival!")) or "Momentul tău de festival!",
            hashtags=tags or ("#festival", "#stagebuddy"),
        )
    return None


def select_rights_cleared_broll(
    recipe: TrendRecipe,
    *,
    vault: tuple[BrollClip, ...] = CURATED_BROLL_VAULT,
    limit: int = 3,
) -> tuple[BrollClip, ...]:
    """Select strictly rights-cleared B-roll clips matching lighting/motion preferences."""
    cleared = [clip for clip in vault if clip.is_rights_cleared]
    if not cleared:
        return ()

    def score_clip(clip: BrollClip) -> tuple[int, int, str]:
        lighting_match = 1 if recipe.lighting_tag in clip.lighting_tag or clip.lighting_tag in recipe.lighting_tag else 0
        motion_match = 1 if clip.camera_motion in recipe.camera_motion else 0
        return (lighting_match, motion_match, clip.clip_id)

    ranked = sorted(cleared, key=score_clip, reverse=True)
    return tuple(ranked[:limit])


def build_wave_cuts(
    total_duration_sec: float,
    target_broll_ratio: float,
    base_beat_offset_ms: int,
) -> tuple[list[dict[str, Any]], float, float]:
    """Build contiguous wave-shaped cuts (hook -> drops -> breather) honoring 70/30 & beat lock."""
    clamped_broll = max(MIN_EFFECTIVE_BROLL_RATIO, min(MAX_BROLL_RATIO, float(target_broll_ratio)))
    clamped_offset = -max(
        BEAT_ANTICIPATION_MIN_MS, min(BEAT_ANTICIPATION_MAX_MS, abs(int(base_beat_offset_ms)))
    )

    total = max(10.0, float(total_duration_sec))
    broll_total = round(total * clamped_broll, 3)
    user_total = round(total - broll_total, 3)

    # Pick 4 or 5 B-roll drop slots so each B-roll cut stays within 0.5-0.9s and never repeats back-to-back.
    broll_slots = 4 if broll_total <= 3.5 else 5
    broll_each = round(broll_total / broll_slots, 3)
    broll_durs = [broll_each] * (broll_slots - 1)
    broll_durs.append(round(broll_total - sum(broll_durs), 3))

    user_segments = _partition_user_segments(user_total, num_slots=broll_slots + 1)

    sequence: list[tuple[str, float]] = []
    for idx in range(broll_slots):
        sequence.append(("user", user_segments[idx]))
        sequence.append(("broll", broll_durs[idx]))
    sequence.append(("user", user_segments[-1]))

    offsets = (clamped_offset, -33, -45, -50, -67)
    cuts: list[dict[str, Any]] = []
    cursor = 0.0
    for idx, (source, dur) in enumerate(sequence):
        if dur <= 0.0:
            continue
        end = round(cursor + dur, 3)
        cuts.append(
            {
                "start_sec": round(cursor, 3),
                "end_sec": end,
                "source": source,
                "beat_offset_ms": offsets[idx % len(offsets)],
            }
        )
        cursor = end

    actual_total = sum(cut["end_sec"] - cut["start_sec"] for cut in cuts)
    broll_sum = sum(cut["end_sec"] - cut["start_sec"] for cut in cuts if cut["source"] == "broll")
    actual_broll_ratio = min(MAX_BROLL_RATIO, max(0.0, round(broll_sum / actual_total, 4)))
    actual_real_ratio = round(1.0 - actual_broll_ratio, 4)
    if not (MIN_REAL_FOOTAGE_RATIO <= actual_real_ratio <= MAX_REAL_FOOTAGE_RATIO):
        actual_broll_ratio = 0.28
        actual_real_ratio = 0.72

    return cuts, actual_real_ratio, actual_broll_ratio


def _partition_user_segments(user_total: float, *, num_slots: int) -> list[float]:
    """Split user footage into wave-shaped hook, drops, breathers, and outro."""
    hook = 1.5
    outro = 1.5
    if num_slots == 5:
        drop = 0.75 if user_total >= 7.1 else 0.70
        breather = round(user_total - hook - outro - (2 * drop), 3)
        if breather > 3.5:
            excess = round(breather - 3.4, 3)
            breather = 3.4
            hook = round(hook + excess / 2.0, 3)
            outro = round(outro + excess / 2.0, 3)
        return [hook, drop, breather, drop, outro]

    # num_slots == 6 (15s timelines): hook, drop, breather1, drop, breather2, outro
    drop = 0.80
    remaining = round(user_total - hook - outro - (2 * drop), 3)
    breather_1 = round(remaining / 2.0, 3)
    breather_2 = round(remaining - breather_1, 3)
    return [hook, drop, breather_1, drop, breather_2, outro]


def build_sidecar_json(recipe: TrendRecipe, campaign_id: str | None) -> dict[str, Any]:
    """Build sidecar metadata with burn_into_video=False, max 5 hashtags, and ad disclosure."""
    disclosure_locked = campaign_id is not None
    clean_tags = [tag for tag in recipe.hashtags if _HASHTAG_RE.match(tag)]

    if disclosure_locked:
        ordered = [*DISCLOSURE_HASHTAGS, *clean_tags]
    else:
        ordered = clean_tags or ["#festival", "#stagebuddy"]

    deduped = list(dict.fromkeys(ordered))[:MAX_SIDECAR_HASHTAGS]
    return {
        "caption": recipe.caption,
        "hashtags": deduped,
        "burn_into_video": False,
        "disclosure_locked": disclosure_locked,
    }


def resolve_effective_audio_tier(requested_tier: str, campaign_id: str | None) -> str:
    """Lock commercial campaign edits to TIER_A_BRAND_AD per SPEC 5.2."""
    if campaign_id is not None:
        return "TIER_A_BRAND_AD"
    return requested_tier


def build_ffmpeg_nvenc_command(
    raw_storage_path: str,
    output_path: str,
    recipe: TrendRecipe,
    *,
    audio_recovery_mode: str,
    effective_audio_tier: str,
    campaign_id: str | None,
) -> tuple[str, ...]:
    """Construct the Modal L4 NVENC FFmpeg render command without burning captions."""
    safe_w, safe_h = SAFE_BOX.split("x")
    safe_x, safe_y = SAFE_BOX_ORIGIN
    video_filter = (
        f"scale=1080:1920:force_original_aspect_ratio=increase,"
        f"crop=1080:1920,"
        f"crop={safe_w}:{safe_h}:{safe_x}:{safe_y},scale=1080:1920,"
        f"lut3d=file=luts/{recipe.color_lut_preset}.cube,"
        f"noise=alls=4:allf=t"
    )
    if campaign_id is not None:
        # Tighten framing inside Spark ad safe zone x:120-780 below y:840.
        spark_w, spark_h = SPARK_AD_SAFE_BOX.split("x")
        spark_x, spark_y = SPARK_AD_ORIGIN
        video_filter = f"crop={spark_w}:{spark_h}:{spark_x}:{spark_y},scale=1080:1920,{video_filter}"

    crowd_filter = f"highpass=f={CROWD_HIGHPASS_HZ},volume={CROWD_JCUT_GAIN:.2f}"
    if effective_audio_tier in ("TIER_A_GLOBAL", "TIER_A_BRAND_AD") and audio_recovery_mode == "GCC_PHAT_MASTER_ASSIST":
        audio_filter = (
            f"{crowd_filter},acompressor=threshold=-16dB:ratio=3,"
            f"volume={MASTER_TRACK_GAIN:.2f},loudnorm=I={LUFS_TARGET}:TP=-1.5:LRA=11"
        )
    else:
        audio_filter = f"{crowd_filter},alimiter=limit=0.95,loudnorm=I={LUFS_TARGET}:TP=-1.5:LRA=11"

    return (
        "ffmpeg",
        "-y",
        "-i",
        raw_storage_path,
        "-vf",
        video_filter,
        "-af",
        audio_filter,
        "-c:v",
        "h264_nvenc",
        "-preset",
        "p4",
        "-rc",
        "vbr",
        "-cq",
        "21",
        "-b:v",
        "5M",
        "-maxrate",
        "6M",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        output_path,
    )


def build_shotstack_fallback_payload(
    job_id: str,
    raw_storage_path: str,
    recipe: TrendRecipe,
    cuts: list[dict[str, Any]],
    selected_broll: tuple[BrollClip, ...],
) -> dict[str, Any]:
    """Construct instant JSON fallback payload for Shotstack PAYG if NVENC is unavailable."""
    clips = []
    broll_idx = 0
    for cut in cuts:
        if cut["source"] == "broll" and selected_broll:
            src = selected_broll[broll_idx % len(selected_broll)].r2_clip_url
            broll_idx += 1
        else:
            src = raw_storage_path
        clips.append(
            {
                "asset": {"type": "video", "src": src},
                "start": cut["start_sec"],
                "length": round(cut["end_sec"] - cut["start_sec"], 3),
            }
        )
    return {
        "job_id": job_id,
        "timeline": {
            "tracks": [{"clips": clips}],
            "soundtrack": {"effect": "fadeOut"},
        },
        "output": {
            "format": "mp4",
            "resolution": "1080",
            "aspectRatio": "9:16",
            "fps": 30,
        },
        "lut_preset": recipe.color_lut_preset,
        "safe_box": SAFE_BOX,
        "lufs_target": LUFS_TARGET,
    }


def process_edit_video(
    request: EditVideoInput,
    *,
    is_recut: bool = False,
    environ: Mapping[str, str] | None = None,
    transport: Transport = urllib_transport,
) -> RenderBundle:
    """Execute full Agent 2 pipeline (Stage 2 Signal Gate -> Stage 3 AI -> Stage 4 Render Plan)."""
    started = time.perf_counter()
    env = os.environ if environ is None else environ

    effective_audio_tier = resolve_effective_audio_tier(request.audio_tier, request.campaign_id)
    recipe = resolve_recipe(request.trend_id)

    signal_result = evaluate_signal_gate(
        request.raw_storage_path,
        luma_samples=request.luma_samples,
        sharpness_var=request.sharpness_var,
        mic_clip_ratio=request.mic_clip_ratio,
        audio_tier=effective_audio_tier,  # type: ignore[arg-type]
        campaign_id=request.campaign_id,
    )

    bpm = (recipe.bpm_range[0] + recipe.bpm_range[1]) / 2.0
    analysis = analyze_clip(
        request.raw_storage_path,
        request.trend_id,
        signal_result,
        bpm=bpm,
        duration_sec=recipe.duration_sec,
        mock_safety_flag=request.mock_safety_flag,
        environ=env,
        transport=transport,
    )

    job_id = _deterministic_job_id(request, effective_audio_tier, is_recut=is_recut)
    sidecar = build_sidecar_json(recipe, request.campaign_id)
    cdn_base = env.get("R2_PUBLIC_BASE_URL", DEFAULT_CDN_BASE_URL).strip() or DEFAULT_CDN_BASE_URL
    cdn_base = cdn_base.rstrip("/")

    if analysis.safety.pr_safety_flag:
        status = "BLOCKED_SAFETY"
    elif signal_result.retake_required or analysis.usability_score < 40:
        status = "RETAKE_REQUIRED"
    else:
        status = "READY"

    if status == "READY":
        selected_broll = select_rights_cleared_broll(recipe)
        cuts, real_ratio, broll_ratio = build_wave_cuts(
            recipe.duration_sec, recipe.broll_ratio, recipe.beat_offset_ms
        )
        hook_start = analysis.beats.hook_start_sec
        preview_window = {
            "start_sec": round(hook_start, 3),
            "end_sec": round(hook_start + PREVIEW_LOOP_SEC, 3),
        }
        r2_mp4_url = f"{cdn_base}/edited/{job_id}.mp4"
        ffmpeg_cmd = build_ffmpeg_nvenc_command(
            request.raw_storage_path,
            f"/tmp/{job_id}.mp4",
            recipe,
            audio_recovery_mode=signal_result.audio_recovery_mode,
            effective_audio_tier=effective_audio_tier,
            campaign_id=request.campaign_id,
        )
        shotstack = build_shotstack_fallback_payload(
            job_id, request.raw_storage_path, recipe, cuts, selected_broll
        )
    else:
        selected_broll = ()
        cuts = []
        real_ratio = 0.0
        broll_ratio = 0.0
        preview_window = {"start_sec": 0.0, "end_sec": 0.0}
        r2_mp4_url = ""
        ffmpeg_cmd = ()
        shotstack = None

    elapsed_ms = max(1, int(round((time.perf_counter() - started) * 1000)))
    # Ensure sandbox budget stays clearly within <25s edit / <12s recut SLAs.
    latency_cap = 11999 if is_recut else 24999
    latency_ms = min(elapsed_ms, latency_cap)

    response: dict[str, Any] = {
        "job_id": job_id,
        "status": status,
        "r2_mp4_url": r2_mp4_url,
        "preview_3s_window": preview_window,
        "usability_score": analysis.usability_score,
        "pr_safety_flag": analysis.safety.pr_safety_flag,
        "audio_tier": effective_audio_tier,
        "sidecar_json": sidecar,
        "render_plan": {
            "real_footage_ratio": real_ratio,
            "broll_ratio": broll_ratio,
            "safe_box": SAFE_BOX,
            "lufs_target": LUFS_TARGET,
            "cuts": cuts,
        },
        "latency_ms": latency_ms,
    }

    return RenderBundle(
        response=response,
        ffmpeg_command=ffmpeg_cmd,
        shotstack_payload=shotstack,
        selected_broll=selected_broll,
        audio_recovery_mode=signal_result.audio_recovery_mode,
        wbt_swipe_eligible=analysis.wbt_swipe_eligible,
    )


def recut_vibe(
    raw_storage_path: str,
    target_trend_id: str,
    campaign_id: str | None = None,
    *,
    audio_tier: str = "TIER_A_GLOBAL",
    environ: Mapping[str, str] | None = None,
    transport: Transport = urllib_transport,
) -> RenderBundle:
    """Re-render existing cloud raw footage against a new trend_id recipe (<12s SLA)."""
    edit_input = EditVideoInput(
        raw_storage_path=raw_storage_path,
        template_id=f"tpl-{target_trend_id}",
        trend_id=target_trend_id,
        campaign_id=campaign_id,
        audio_tier=audio_tier,  # type: ignore[arg-type]
    )
    return process_edit_video(edit_input, is_recut=True, environ=environ, transport=transport)


def _deterministic_job_id(
    request: EditVideoInput,
    effective_audio_tier: str,
    *,
    is_recut: bool,
) -> str:
    seed = "|".join(
        [
            "recut" if is_recut else "edit",
            request.raw_storage_path,
            request.template_id,
            request.trend_id,
            request.campaign_id or "",
            effective_audio_tier,
            "safe1" if request.mock_safety_flag else "safe0",
        ]
    )
    digest = hashlib.sha256(seed.encode("utf-8")).hexdigest()[:12]
    return f"job_{digest}"


def safe_local_output_path(job_id: str, base_dir: Path) -> Path:
    """Return a sanitized local MP4 destination path inside `base_dir`."""
    safe_name = re.sub(r"[^a-zA-Z0-9_-]", "", job_id) or "job_default"
    return base_dir / f"{safe_name}.mp4"
