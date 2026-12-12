"""Stage 3 parallel AI & beat lock analyzer (Sightengine, Gemini 3 Flash, ACRCloud / beat_this)."""

from __future__ import annotations

import json
import logging
import os
from collections.abc import Callable, Mapping
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from .models import (
    AnalysisResult,
    BeatAnalysis,
    SafetyAnalysis,
    SignalGateResult,
    WBT_SWIPE_MIN_USABILITY,
    WorkerMode,
)

LOGGER = logging.getLogger(__name__)

DEFAULT_TIMEOUT_SEC = 4.5
MAX_FLASH_BPM = 150.0


@dataclass(frozen=True)
class HttpRequest:
    """Transport-agnostic HTTP request used by live AI integrations and tests."""

    method: str
    url: str
    headers: dict[str, str]
    body: bytes | None = None
    timeout: float = DEFAULT_TIMEOUT_SEC


Transport = Callable[[HttpRequest], dict[str, Any]]


def urllib_transport(request: HttpRequest) -> dict[str, Any]:
    """Minimal stdlib JSON HTTP transport."""
    req = Request(request.url, data=request.body, headers=request.headers, method=request.method)
    try:
        with urlopen(req, timeout=request.timeout) as response:
            raw = response.read().decode("utf-8")
            return json.loads(raw) if raw else {}
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"AI analyzer transport failed for {request.url.split('?', 1)[0]}: {exc}") from exc


def has_live_ai_credentials(environ: Mapping[str, str] | None = None) -> bool:
    """Return True if any live Stage 3 or Agent 1 cloud credential is configured."""
    env = os.environ if environ is None else environ
    if env.get("STAGEBUDDY_FORCE_SANDBOX", "").strip().lower() in ("1", "true", "yes"):
        return False
    keys = (
        "GEMINI_API_KEY",
        "SIGHTENGINE_API_USER",
        "SIGHTENGINE_API_SECRET",
        "ACRCLOUD_ACCESS_KEY",
        "SHOTSTACK_API_KEY",
        "YOUTUBE_API_KEY",
        "BRIGHTDATA_API_TOKEN",
        "APIFY_TOKEN",
    )
    return any(bool(env.get(key, "").strip()) for key in keys)


def analyze_clip(
    raw_storage_path: str,
    trend_id: str,
    signal_result: SignalGateResult,
    *,
    bpm: float = 124.0,
    duration_sec: float = 15.0,
    mock_safety_flag: bool = False,
    environ: Mapping[str, str] | None = None,
    transport: Transport = urllib_transport,
) -> AnalysisResult:
    """Run parallel safety/NSFW, PR/hook AI, and beat lock with deterministic fallback."""
    env = os.environ if environ is None else environ
    live_mode: WorkerMode = "live" if has_live_ai_credentials(env) else "sandbox"

    sightengine_configured = bool(
        env.get("SIGHTENGINE_API_USER", "").strip() and env.get("SIGHTENGINE_API_SECRET", "").strip()
    )
    gemini_configured = bool(env.get("GEMINI_API_KEY", "").strip())
    acrcloud_configured = bool(env.get("ACRCLOUD_HOST", "").strip() and env.get("ACRCLOUD_ACCESS_KEY", "").strip())

    if not (sightengine_configured or gemini_configured or acrcloud_configured):
        safety = _sandbox_safety(mock_safety_flag)
        beats = _sandbox_beats(trend_id, bpm=bpm, duration_sec=duration_sec)
        usability_score = _final_usability_score(signal_result, safety, gemini_delta=0)
        return AnalysisResult(
            safety=safety,
            beats=beats,
            usability_score=usability_score,
            wbt_swipe_eligible=(
                not safety.pr_safety_flag
                and not signal_result.retake_required
                and usability_score >= WBT_SWIPE_MIN_USABILITY
            ),
            mode=live_mode,
        )

    with ThreadPoolExecutor(max_workers=3) as pool:
        sight_fut = pool.submit(_run_sightengine, raw_storage_path, mock_safety_flag, env, transport)
        gemini_fut = pool.submit(
            _run_gemini_flash, raw_storage_path, trend_id, mock_safety_flag, env, transport
        )
        beat_fut = pool.submit(_run_beat_lock, raw_storage_path, trend_id, bpm, duration_sec, env, transport)

        sight_safe, sight_reasons = sight_fut.result()
        gemini_safe, gemini_delta, hook_override, gemini_reasons = gemini_fut.result()
        beats = beat_fut.result()

    if hook_override is not None:
        beats = BeatAnalysis(
            bpm=beats.bpm,
            beat_times_sec=beats.beat_times_sec,
            hook_start_sec=max(0.0, round(hook_override, 3)),
            play_offset_ms=beats.play_offset_ms,
            matched_isrc=beats.matched_isrc,
            source=beats.source,
        )

    reasons = tuple(dict.fromkeys([*sight_reasons, *gemini_reasons]))
    pr_safety_flag = mock_safety_flag or (not sight_safe) or (not gemini_safe)
    safety = SafetyAnalysis(
        pr_safety_flag=pr_safety_flag,
        sightengine_safe=sight_safe and not mock_safety_flag,
        gemini_pr_safe=gemini_safe and not mock_safety_flag,
        reasons=reasons if not pr_safety_flag or reasons else ("safety_policy_violation",),
    )
    usability_score = _final_usability_score(signal_result, safety, gemini_delta=gemini_delta)

    return AnalysisResult(
        safety=safety,
        beats=beats,
        usability_score=usability_score,
        wbt_swipe_eligible=(
            not safety.pr_safety_flag
            and not signal_result.retake_required
            and usability_score >= WBT_SWIPE_MIN_USABILITY
        ),
        mode=live_mode,
    )


def _sandbox_safety(mock_safety_flag: bool) -> SafetyAnalysis:
    if mock_safety_flag:
        return SafetyAnalysis(
            pr_safety_flag=True,
            sightengine_safe=False,
            gemini_pr_safe=False,
            reasons=("mock_safety_flag",),
        )
    return SafetyAnalysis(
        pr_safety_flag=False,
        sightengine_safe=True,
        gemini_pr_safe=True,
        reasons=(),
    )


def _sandbox_beats(trend_id: str, *, bpm: float, duration_sec: float) -> BeatAnalysis:
    safe_bpm = max(70.0, min(MAX_FLASH_BPM, float(bpm)))
    beat_interval = 60.0 / safe_bpm
    beats: list[float] = []
    t = 0.0
    while t <= duration_sec + 1e-6:
        beats.append(round(t, 4))
        t += beat_interval
    return BeatAnalysis(
        bpm=round(safe_bpm, 2),
        beat_times_sec=tuple(beats),
        hook_start_sec=0.0,
        play_offset_ms=41250 if "squad" in trend_id else 12000,
        matched_isrc="ROA232600101" if "squad" in trend_id else None,
        source="beat_this_sandbox",
    )


def _final_usability_score(
    signal_result: SignalGateResult,
    safety: SafetyAnalysis,
    *,
    gemini_delta: int,
) -> int:
    score = max(0, min(100, signal_result.signal_score + gemini_delta))
    if signal_result.retake_required:
        return min(score, 35)
    if safety.pr_safety_flag:
        return min(score, 25)
    return score


def _run_sightengine(
    raw_storage_path: str,
    mock_safety_flag: bool,
    env: Mapping[str, str],
    transport: Transport,
) -> tuple[bool, tuple[str, ...]]:
    if mock_safety_flag:
        return False, ("mock_safety_flag",)
    user = env.get("SIGHTENGINE_API_USER", "").strip()
    secret = env.get("SIGHTENGINE_API_SECRET", "").strip()
    if not (user and secret):
        return True, ()
    params = urlencode(
        {
            "models": "nudity-2.1,weapon,violence,offensive-2.0",
            "stream_url": raw_storage_path,
            "api_user": user,
            "api_secret": secret,
        }
    )
    req = HttpRequest(
        method="GET",
        url=f"https://api.sightengine.com/1.0/video/check-sync.json?{params}",
        headers={"Accept": "application/json"},
    )
    try:
        payload = transport(req)
    except Exception as exc:
        LOGGER.warning("Sightengine check failed, using safe sandbox fallback: %s", exc)
        return True, ()

    nudity_raw = float(payload.get("nudity", {}).get("sexual_activity", 0.0) or 0.0)
    violence_prob = float(payload.get("violence", {}).get("prob", 0.0) or 0.0)
    weapon_prob = float(payload.get("weapon", {}).get("classes", {}).get("firearm", 0.0) or 0.0)
    unsafe = nudity_raw >= 0.6 or violence_prob >= 0.7 or weapon_prob >= 0.7
    return (not unsafe), (("sightengine_policy_block",) if unsafe else ())


def _run_gemini_flash(
    raw_storage_path: str,
    trend_id: str,
    mock_safety_flag: bool,
    env: Mapping[str, str],
    transport: Transport,
) -> tuple[bool, int, float | None, tuple[str, ...]]:
    if mock_safety_flag:
        return False, 0, None, ("mock_safety_flag",)
    api_key = env.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return True, 0, None, ()

    # Gemini 3 Flash Static mode, low media resolution, 2 fps contract from docs/SPEC.md.
    body = json.dumps(
        {
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {
                            "text": (
                                f"Analyze festival clip {raw_storage_path} for trend {trend_id}. "
                                "Return JSON with pr_safety_flag, hook_start_sec, usability_delta."
                            )
                        }
                    ],
                }
            ],
            "generationConfig": {
                "responseMimeType": "application/json",
                "mediaResolution": "MEDIA_RESOLUTION_LOW",
            },
        }
    ).encode("utf-8")
    req = HttpRequest(
        method="POST",
        url=f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash:generateContent",
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "x-goog-api-key": api_key,
        },
        body=body,
    )
    try:
        payload = transport(req)
        parsed = _extract_gemini_json(payload)
    except Exception as exc:
        LOGGER.warning("Gemini 3 Flash analyzer failed, using deterministic fallback: %s", exc)
        return True, 0, None, ()

    pr_flag = bool(parsed.get("pr_safety_flag", False))
    delta = int(parsed.get("usability_delta", 0) or 0)
    delta = max(-15, min(15, delta))
    hook_start = parsed.get("hook_start_sec")
    hook_float = float(hook_start) if isinstance(hook_start, (int, float)) and not isinstance(hook_start, bool) else None
    return (not pr_flag), delta, hook_float, (("gemini_pr_safety_block",) if pr_flag else ())


def _extract_gemini_json(payload: dict[str, Any]) -> dict[str, Any]:
    if "pr_safety_flag" in payload:
        return payload
    candidates = payload.get("candidates") or []
    if not candidates:
        return {}
    parts = candidates[0].get("content", {}).get("parts", [])
    if not parts:
        return {}
    text = parts[0].get("text", "{}")
    return json.loads(text) if isinstance(text, str) else {}


def _run_beat_lock(
    raw_storage_path: str,
    trend_id: str,
    bpm: float,
    duration_sec: float,
    env: Mapping[str, str],
    transport: Transport,
) -> BeatAnalysis:
    host = env.get("ACRCLOUD_HOST", "").strip()
    access_key = env.get("ACRCLOUD_ACCESS_KEY", "").strip()
    if not (host and access_key):
        return _sandbox_beats(trend_id, bpm=bpm, duration_sec=duration_sec)
    req = HttpRequest(
        method="POST",
        url=f"https://{host}/v1/identify",
        headers={"Content-Type": "application/json", "X-ACR-Access-Key": access_key},
        body=json.dumps({"sample_path": raw_storage_path, "trend_id": trend_id}).encode("utf-8"),
    )
    try:
        payload = transport(req)
    except Exception as exc:
        LOGGER.warning("ACRCloud failed, falling back to beat_this grid: %s", exc)
        return _sandbox_beats(trend_id, bpm=bpm, duration_sec=duration_sec)

    music = (payload.get("metadata", {}).get("music") or [{}])[0]
    detected_bpm = float(music.get("tempo") or bpm)
    play_offset_ms = max(0, int(music.get("play_offset_ms") or 0))
    matched_isrc = music.get("external_ids", {}).get("isrc")
    fallback = _sandbox_beats(trend_id, bpm=detected_bpm, duration_sec=duration_sec)
    return BeatAnalysis(
        bpm=fallback.bpm,
        beat_times_sec=fallback.beat_times_sec,
        hook_start_sec=0.0,
        play_offset_ms=play_offset_ms,
        matched_isrc=matched_isrc,
        source="acrcloud",
    )
