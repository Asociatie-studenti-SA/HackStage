"""Stage 2 deterministic signal gate: luminance, Laplacian sharpness, and mic clipping."""

from __future__ import annotations

import logging
import shutil
import subprocess
from pathlib import Path

from .models import AudioTier, SignalGateResult, USABILITY_RETAKE_THRESHOLD

LOGGER = logging.getLogger(__name__)

MIN_MEAN_LUMA = 15.0
DARK_FRAME_LUMA_THRESHOLD = 18.0
MAX_DARK_FRAME_RATIO = 0.70
MIN_SHARPNESS_VAR = 50.0
MAX_MIC_CLIP_RATIO = 0.30
MIC_CLIP_DBFS_THRESHOLD = -0.1

DEFAULT_LUMA_SAMPLES: tuple[float, ...] = (68.0, 76.0, 84.0)
DEFAULT_SHARPNESS_VAR = 128.0
DEFAULT_MIC_CLIP_RATIO = 0.10


def evaluate_signal_gate(
    raw_storage_path: str,
    *,
    luma_samples: tuple[float, ...] | list[float] | None = None,
    sharpness_var: float | None = None,
    mic_clip_ratio: float | None = None,
    audio_tier: AudioTier = "TIER_A_GLOBAL",
    campaign_id: str | None = None,
) -> SignalGateResult:
    """Evaluate frame luminance, sharpness, and mic clipping gates.

    When metric overrides are omitted and `raw_storage_path` points to an existing
    local media file, OpenCV/FFmpeg probes extract real metrics; otherwise deterministic
    healthy defaults are used so offline cloud-path workflows run without local media.
    """
    probed = _maybe_probe_local_media(raw_storage_path, luma_samples, sharpness_var, mic_clip_ratio)

    samples = validate_luma_samples(probed[0] if luma_samples is None else luma_samples)
    sharpness = validate_non_negative(
        probed[1] if sharpness_var is None else sharpness_var, "sharpness_var"
    )
    clip_ratio = validate_ratio(
        probed[2] if mic_clip_ratio is None else mic_clip_ratio, "mic_clip_ratio"
    )

    if len(samples) == 0:
        mean_luma = 0.0
        dark_frame_ratio = 1.0
        black_pocket = True
    else:
        mean_luma = sum(samples) / len(samples)
        dark_count = sum(1 for value in samples if value < DARK_FRAME_LUMA_THRESHOLD)
        dark_frame_ratio = dark_count / len(samples)
        black_pocket = mean_luma < MIN_MEAN_LUMA or dark_frame_ratio > MAX_DARK_FRAME_RATIO

    blurry = sharpness < MIN_SHARPNESS_VAR
    mic_clipped = clip_ratio > MAX_MIC_CLIP_RATIO
    retake_required = black_pocket or blurry

    reasons: list[str] = []
    if black_pocket:
        reasons.append("black_pocket_luminance")
    if blurry:
        reasons.append("low_sharpness_blur")
    if mic_clipped:
        reasons.append("mic_clipping_over_threshold")

    audio_recovery_mode = _select_audio_recovery(mic_clipped, audio_tier, campaign_id)
    signal_score = _compute_signal_score(
        mean_luma=mean_luma,
        dark_frame_ratio=dark_frame_ratio,
        sharpness_var=sharpness,
        mic_clip_ratio=clip_ratio,
        black_pocket=black_pocket,
        blurry=blurry,
    )

    return SignalGateResult(
        passed=not retake_required,
        retake_required=retake_required,
        black_pocket=black_pocket,
        blurry=blurry,
        mic_clipped=mic_clipped,
        mean_luma=round(mean_luma, 3),
        dark_frame_ratio=round(dark_frame_ratio, 4),
        sharpness_var=round(sharpness, 3),
        mic_clip_ratio=round(clip_ratio, 4),
        audio_recovery_mode=audio_recovery_mode,
        signal_score=signal_score,
        reasons=tuple(reasons),
    )


def _select_audio_recovery(
    mic_clipped: bool,
    audio_tier: AudioTier,
    campaign_id: str | None,
) -> str:
    if not mic_clipped:
        return "DIRECT_PASS"
    if campaign_id is not None and audio_tier == "TIER_B_ORGANIC":
        return "CML_SWAP"
    if audio_tier in ("TIER_A_GLOBAL", "TIER_A_BRAND_AD"):
        return "GCC_PHAT_MASTER_ASSIST"
    return "EQ_LIMITED_MIC"


def _compute_signal_score(
    *,
    mean_luma: float,
    dark_frame_ratio: float,
    sharpness_var: float,
    mic_clip_ratio: float,
    black_pocket: bool,
    blurry: bool,
) -> int:
    # Balanced 40/40/20 weighting aligned with SPEC 5.2 usability_score (0..100).
    if mean_luma <= 0.0:
        luma_pts = 0.0
    elif mean_luma < 40.0:
        luma_pts = max(0.0, 22.0 * (mean_luma / 40.0))
    elif mean_luma <= 195.0:
        luma_pts = 22.0 + 18.0 * min(1.0, (mean_luma - 40.0) / 45.0)
    else:
        luma_pts = max(14.0, 40.0 - 0.35 * (mean_luma - 195.0))
    luma_pts *= max(0.25, 1.0 - 0.5 * dark_frame_ratio)

    if sharpness_var < MIN_SHARPNESS_VAR:
        sharp_pts = 18.0 * (sharpness_var / MIN_SHARPNESS_VAR)
    else:
        sharp_pts = 22.0 + 18.0 * min(1.0, (sharpness_var - MIN_SHARPNESS_VAR) / 110.0)

    audio_pts = 20.0 * (1.0 - min(max(mic_clip_ratio, 0.0), 1.0))

    raw = int(round(luma_pts + sharp_pts + audio_pts))
    raw = max(0, min(100, raw))

    if black_pocket and blurry:
        return min(raw, 20)
    if black_pocket or blurry:
        return min(raw, USABILITY_RETAKE_THRESHOLD - 5)
    return max(USABILITY_RETAKE_THRESHOLD + 8, raw)


def _maybe_probe_local_media(
    raw_storage_path: str,
    luma_samples: tuple[float, ...] | list[float] | None,
    sharpness_var: float | None,
    mic_clip_ratio: float | None,
) -> tuple[tuple[float, ...], float, float]:
    if luma_samples is not None and sharpness_var is not None and mic_clip_ratio is not None:
        return (DEFAULT_LUMA_SAMPLES, DEFAULT_SHARPNESS_VAR, DEFAULT_MIC_CLIP_RATIO)

    candidate_path = Path(raw_storage_path)
    if candidate_path.is_file():
        probed_luma, probed_sharp = _probe_video_with_opencv(candidate_path)
        probed_clip = _probe_audio_clipping_with_ffmpeg(candidate_path)
        return (
            probed_luma if probed_luma is not None else DEFAULT_LUMA_SAMPLES,
            probed_sharp if probed_sharp is not None else DEFAULT_SHARPNESS_VAR,
            probed_clip if probed_clip is not None else DEFAULT_MIC_CLIP_RATIO,
        )
    return (DEFAULT_LUMA_SAMPLES, DEFAULT_SHARPNESS_VAR, DEFAULT_MIC_CLIP_RATIO)


def _probe_video_with_opencv(video_path: Path) -> tuple[tuple[float, ...] | None, float | None]:
    try:
        import cv2  # type: ignore
    except ImportError:
        return None, None

    capture = cv2.VideoCapture(str(video_path))
    if not capture.isOpened():
        return None, None
    try:
        frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        sample_indices = (
            [int(frame_count * i / 8) for i in range(8)] if frame_count >= 8 else list(range(8))
        )
        lumas: list[float] = []
        sharps: list[float] = []
        for idx in sample_indices:
            if frame_count >= 8:
                capture.set(cv2.CAP_PROP_POS_FRAMES, idx)
            ok, frame = capture.read()
            if not ok or frame is None:
                break
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            lumas.append(float(gray.mean()))
            sharps.append(float(cv2.Laplacian(gray, cv2.CV_64F).var()))
        if not lumas:
            return None, None
        return tuple(lumas), sum(sharps) / len(sharps)
    except Exception as exc:  # pragma: no cover - defensive around corrupt media files
        LOGGER.warning("OpenCV signal probe failed for %s: %s", video_path, exc)
        return None, None
    finally:
        capture.release()


def _probe_audio_clipping_with_ffmpeg(video_path: Path) -> float | None:
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        return None
    cmd = [
        ffmpeg_bin,
        "-hide_banner",
        "-nostats",
        "-i",
        str(video_path),
        "-af",
        "astats=metadata=1:reset=1",
        "-f",
        "null",
        "-",
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=5, check=False)
    except Exception:
        return None
    peak_lines = [line for line in proc.stderr.splitlines() if "Peak level dB:" in line]
    if not peak_lines:
        return None
    clipped = 0
    for line in peak_lines:
        try:
            db = float(line.split("Peak level dB:")[-1].strip())
        except ValueError:
            continue
        if db >= MIC_CLIP_DBFS_THRESHOLD:
            clipped += 1
    return clipped / len(peak_lines)


def validate_luma_samples(value: tuple[float, ...] | list[float]) -> tuple[float, ...]:
    if not isinstance(value, (list, tuple)):
        raise ValueError("luma_samples must be an array of numbers in [0, 255]")
    validated: list[float] = []
    for item in value:
        if isinstance(item, bool) or not isinstance(item, (int, float)):
            raise ValueError("luma_samples entries must be numbers")
        num = float(item)
        if not 0.0 <= num <= 255.0:
            raise ValueError("luma_samples entries must be between 0 and 255")
        validated.append(num)
    return tuple(validated)


def validate_non_negative(value: float | int, field_name: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{field_name} must be a number")
    num = float(value)
    if num < 0.0:
        raise ValueError(f"{field_name} must be >= 0")
    return num


def validate_ratio(value: float | int, field_name: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{field_name} must be a number")
    num = float(value)
    if not 0.0 <= num <= 1.0:
        raise ValueError(f"{field_name} must be between 0.0 and 1.0")
    return num
