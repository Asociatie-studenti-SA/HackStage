"""StageBuddy AI Worker HTTP API (FastAPI + pure-stdlib ASGI/HTTP fallback).

Implements docs/SPEC.md Section 5.2 and Tier 3-6 Stage, Safety & Escrow routes:
  - GET  /health
  - POST /v1/run-agent1
  - POST /v1/edit-video
  - POST /v1/recut-vibe
  - POST /v1/stage/drain-votes
  - GET  /v1/stage/weather
  - POST /v1/ranks/schedule
  - POST /v1/safety/detect-outbreak
  - POST /v1/escrow/audit
"""

from __future__ import annotations

import json
import logging
import math
import os
import sys
from collections.abc import Awaitable, Callable, Mapping, Sequence
from dataclasses import asdict, is_dataclass
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

_WORKER_ROOT = Path(__file__).resolve().parent
if str(_WORKER_ROOT) not in sys.path:
    sys.path.insert(0, str(_WORKER_ROOT))

from agent2.analyzer import has_live_ai_credentials  # noqa: E402
from agent2.models import AUDIO_TIERS, EditVideoInput  # noqa: E402
from agent2.renderer import process_edit_video, recut_vibe  # noqa: E402
from agent2.signal_gate import validate_luma_samples, validate_non_negative, validate_ratio  # noqa: E402
from safety_escrow_worker import (  # noqa: E402
    BrandCampaignSpec,
    CreatorAuditProfile,
    CusumWindowObservation,
    EscrowAuditor,
    FoodOrderRecord,
    OutbreakDetector,
    PostCheckpointSnapshot,
    REQUIRED_DISCLOSURE_HASHTAG,
    SafetyReportRecord,
    TriageBriefGenerator,
    VisionAuditInput,
)
from stage_worker import (  # noqa: E402
    CreatorClipRecord,
    InMemoryVoteSink,
    METEOALARM_LEVELS,
    RankScheduler,
    SandboxLeaderboardStore,
    SandboxVoteStreamBuffer,
    VoteDrainer,
    evaluate_anti_fraud,
    parse_stream_entry,
    poll_costinesti_weather,
    sandbox_creator_clips,
)
from stage_worker.rank_scheduler import SUPPORTED_PLATFORMS  # noqa: E402

try:  # Prefer FastAPI when installed in Modal / runtime container.
    from fastapi import FastAPI, Request
    from fastapi.responses import JSONResponse

    FASTAPI_AVAILABLE = True
except ImportError:
    FastAPI = None  # type: ignore[assignment]
    Request = Any  # type: ignore[assignment,misc]
    JSONResponse = None  # type: ignore[assignment]
    FASTAPI_AVAILABLE = False

SERVICE_NAME = "stagebuddy-ai-worker"
MAX_REQUEST_BODY_BYTES = 5 * 1024 * 1024
LOGGER = logging.getLogger(__name__)
ROUTES: dict[str, str] = {
    "/health": "GET",
    "/v1/run-agent1": "POST",
    "/v1/edit-video": "POST",
    "/v1/recut-vibe": "POST",
    "/v1/stage/drain-votes": "POST",
    "/v1/stage/weather": "GET",
    "/v1/ranks/schedule": "POST",
    "/v1/safety/detect-outbreak": "POST",
    "/v1/escrow/audit": "POST",
}

_EMPTY_BODY_ALLOWED_ROUTES = frozenset({
    "/v1/run-agent1",
    "/v1/stage/drain-votes",
    "/v1/ranks/schedule",
})
_VALID_ENTITY_TYPES = frozenset({"INDIVIDUAL", "PFA", "SRL"})
_VALID_PAYOUT_RAILS = frozenset({
    "STRIPE_CONNECT_EXPRESS",
    "BT_IBAN",
    "WRISTBAND_POCKET",
    "VIP_PERKS",
})


class ValidationError(ValueError):
    """Raised when an incoming HTTP payload violates SPEC 5.2 schemas."""


def _sandbox_agent1_fallback(
    regions: list[str] | None = None,
    max_candidates: int = 1000,
    dry_run: bool = False,
) -> dict[str, Any]:
    """Deterministic fallback matching SPEC 5.2 if agent1 is unavailable."""
    del regions, max_candidates, dry_run
    return {
        "playbook_version": "v20261212T000000Z",
        "playbook_markdown": (
            "# StageBuddy Trends Playbook v20261212T000000Z\n\n"
            "**Sfat (RO):** Filmează 9:16 cu gașca chiar înainte de refren.\n\n"
            "**Tip (EN):** Film 9:16 with your squad right before the chorus.\n"
        ),
        "templates": [],
        "candidates_scanned": 0,
        "clusters_selected": 0,
    }


def _load_run_agent1() -> Callable[..., dict[str, Any]]:
    """Resolve S5's `run_agent1` in strict priority order."""
    try:
        from agent1 import run_agent1 as runner

        return runner
    except ImportError:
        try:
            from agent1.playbook import run_agent1 as runner  # type: ignore[attr-defined]

            return runner
        except (ImportError, AttributeError):
            return _sandbox_agent1_fallback


def get_worker_mode(environ: Mapping[str, str] | None = None) -> str:
    return "live" if has_live_ai_credentials(environ) else "sandbox"


def handle_health(environ: Mapping[str, str] | None = None) -> dict[str, Any]:
    return {
        "ok": True,
        "service": SERVICE_NAME,
        "mode": get_worker_mode(environ),
    }


def handle_run_agent1(
    payload: Mapping[str, Any] | None = None,
    *,
    environ: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    data = _ensure_mapping(payload, allow_empty=True)
    kwargs: dict[str, Any] = {}

    if "regions" in data and data["regions"] is not None:
        regions = data["regions"]
        if not isinstance(regions, list) or not regions or not all(
            isinstance(code, str) and code.strip() for code in regions
        ):
            raise ValidationError("regions must be a non-empty list of region codes")
        kwargs["regions"] = regions

    if "max_candidates" in data and data["max_candidates"] is not None:
        max_candidates = data["max_candidates"]
        if isinstance(max_candidates, bool) or not isinstance(max_candidates, int) or max_candidates < 1:
            raise ValidationError("max_candidates must be a positive integer")
        kwargs["max_candidates"] = max_candidates

    if "dry_run" in data and data["dry_run"] is not None:
        if not isinstance(data["dry_run"], bool):
            raise ValidationError("dry_run must be a boolean")
        kwargs["dry_run"] = data["dry_run"]

    if environ is not None:
        kwargs["environ"] = environ

    runner = _load_run_agent1()
    try:
        return runner(**kwargs)
    except TypeError:
        kwargs.pop("environ", None)
        return runner(**kwargs)
    except ValueError as exc:
        raise ValidationError(str(exc)) from exc


def handle_edit_video(
    payload: Mapping[str, Any] | None,
    *,
    environ: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    data = _ensure_mapping(payload, allow_empty=False)
    raw_storage_path = _require_non_empty_str(data, "raw_storage_path")
    template_id = _require_non_empty_str(data, "template_id")
    trend_id = _require_non_empty_str(data, "trend_id")
    campaign_id = _optional_nullable_id(data, "campaign_id")

    audio_tier = data.get("audio_tier", "TIER_A_GLOBAL")
    if audio_tier not in AUDIO_TIERS:
        raise ValidationError(f"audio_tier must be one of {', '.join(AUDIO_TIERS)}")

    luma_samples = (
        validate_luma_samples(data.get("luma_samples"))
        if data.get("luma_samples") is not None
        else None
    )
    sharpness_var = (
        validate_non_negative(data.get("sharpness_var"), "sharpness_var")
        if data.get("sharpness_var") is not None
        else None
    )
    mic_clip_ratio = (
        validate_ratio(data.get("mic_clip_ratio"), "mic_clip_ratio")
        if data.get("mic_clip_ratio") is not None
        else None
    )
    mock_safety_flag = _optional_bool(data.get("mock_safety_flag"), "mock_safety_flag", default=False)

    edit_input = EditVideoInput(
        raw_storage_path=raw_storage_path,
        template_id=template_id,
        trend_id=trend_id,
        campaign_id=campaign_id,
        audio_tier=audio_tier,  # type: ignore[arg-type]
        luma_samples=luma_samples,
        sharpness_var=sharpness_var,
        mic_clip_ratio=mic_clip_ratio,
        mock_safety_flag=mock_safety_flag,
    )
    bundle = process_edit_video(edit_input, environ=environ)
    return bundle.response


def handle_recut_vibe(
    payload: Mapping[str, Any] | None,
    *,
    environ: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    data = _ensure_mapping(payload, allow_empty=False)
    raw_storage_path = _require_non_empty_str(data, "raw_storage_path")
    target_trend_id = _require_non_empty_str(data, "target_trend_id")
    campaign_id = _optional_nullable_id(data, "campaign_id")

    audio_tier = data.get("audio_tier", "TIER_A_GLOBAL")
    if audio_tier not in AUDIO_TIERS:
        raise ValidationError(f"audio_tier must be one of {', '.join(AUDIO_TIERS)}")

    bundle = recut_vibe(
        raw_storage_path=raw_storage_path,
        target_trend_id=target_trend_id,
        campaign_id=campaign_id,
        audio_tier=audio_tier,
        environ=environ,
    )
    return bundle.response


def handle_stage_drain_votes(
    payload: Mapping[str, Any] | None = None,
    *,
    environ: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    """Drain simulated or provided Redis-stream vote entries and return tallies."""
    data = _ensure_mapping(payload, allow_empty=True)
    batch_size = _optional_positive_int(data.get("batch_size"), "batch_size", default=500)
    now_dt = _optional_utc_datetime(data.get("now_utc"), "now_utc")
    entries_raw = data.get("entries")
    statuses_raw = data.get("artist_statuses")
    seed_artist_raw = data.get("seed_quorum_artist_id")
    if seed_artist_raw is None:
        seed_artist_raw = data.get("seed_artist_id")

    use_sandbox_buffer = any(
        item is not None for item in (entries_raw, statuses_raw, seed_artist_raw)
    )
    if use_sandbox_buffer:
        buffer = SandboxVoteStreamBuffer()
        if statuses_raw is not None:
            _apply_artist_statuses(buffer, statuses_raw)
        if seed_artist_raw is not None:
            seed_artist_id = _require_non_empty_str(
                {"seed_quorum_artist_id": seed_artist_raw}, "seed_quorum_artist_id"
            )
            seed_likes = _optional_non_negative_int(data.get("seed_likes"), "seed_likes")
            seed_dislikes = _optional_non_negative_int(data.get("seed_dislikes"), "seed_dislikes")
            try:
                buffer.seed_quorum(
                    seed_artist_id,
                    likes=20 if seed_likes is None else seed_likes,
                    dislikes=5 if seed_dislikes is None else seed_dislikes,
                )
            except ValueError as exc:
                raise ValidationError(str(exc)) from exc
        if entries_raw is not None:
            if not isinstance(entries_raw, list):
                raise ValidationError("entries must be a list of vote stream objects")
            parsed_entries = []
            for idx, raw_entry in enumerate(entries_raw):
                if not isinstance(raw_entry, Mapping):
                    raise ValidationError(f"entries[{idx}] must be an object")
                try:
                    parsed_entries.append(parse_stream_entry(raw_entry))
                except ValueError as exc:
                    raise ValidationError(f"entries[{idx}]: {exc}") from exc
            buffer.xadd_batch(parsed_entries)
        drainer = VoteDrainer(source=buffer, sink=InMemoryVoteSink(), environ=environ)
    else:
        drainer = VoteDrainer(environ=environ)

    report = drainer.drain_once(batch_size=batch_size, now=now_dt)
    return _to_json_safe(report)


def handle_stage_weather(
    params: Mapping[str, Any] | None = None,
    *,
    environ: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    """Return Costinești weather & MeteoAlarm CAP 1.2 forecast document."""
    data = _ensure_mapping(params, allow_empty=True)
    dry_run = _optional_bool(data.get("dry_run"), "dry_run", default=False)
    now_dt = _optional_utc_datetime(data.get("now_utc"), "now_utc")
    raw_level = data.get("sandbox_meteoalarm_level", "NONE")
    if not isinstance(raw_level, str) or raw_level.strip().upper() not in METEOALARM_LEVELS:
        raise ValidationError(
            f"sandbox_meteoalarm_level must be one of {', '.join(METEOALARM_LEVELS)}"
        )
    return poll_costinesti_weather(
        now=now_dt,
        environ=environ,
        dry_run=dry_run,
        sandbox_meteoalarm_level=raw_level.strip().upper(),
    )


def handle_ranks_schedule(
    payload: Mapping[str, Any] | None = None,
    *,
    environ: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    """Evaluate clip polling cadence and 5-layer anti-fraud routing via RankScheduler."""
    data = _ensure_mapping(payload, allow_empty=True)
    force = _optional_bool(data.get("force"), "force", default=False)
    now_dt = _optional_utc_datetime(data.get("now_utc"), "now_utc")
    festival_open = _optional_utc_datetime(data.get("festival_open_utc"), "festival_open_utc")
    festival_close = _optional_utc_datetime(data.get("festival_close_utc"), "festival_close_utc")
    known_ticket_owners = _optional_str_mapping(
        data.get("known_ticket_owners"), "known_ticket_owners"
    )
    known_export_hashes = _optional_str_mapping(
        data.get("known_export_hashes"), "known_export_hashes"
    )

    clips_raw = data.get("clips")
    parsed_clips: list[CreatorClipRecord] | None = None
    store = None
    if clips_raw is not None:
        if not isinstance(clips_raw, list):
            raise ValidationError("clips must be a list of clip objects")
        parsed_clips = [_parse_creator_clip(item, idx) for idx, item in enumerate(clips_raw)]
        store = SandboxLeaderboardStore()

    scheduler = RankScheduler(
        store=store,
        festival_open_utc=festival_open,
        festival_close_utc=festival_close,
        environ=environ,
    )
    effective_now = now_dt
    if (
        effective_now is None
        and parsed_clips is None
        and festival_open is None
        and festival_close is None
    ):
        effective_now = datetime(2026, 7, 10, 18, 0, tzinfo=timezone.utc)

    report = scheduler.sync_once(
        parsed_clips,
        now=effective_now,
        force=force,
        known_ticket_owners=known_ticket_owners,
        known_export_hashes=known_export_hashes,
    )

    cohort = parsed_clips if parsed_clips is not None else sandbox_creator_clips(effective_now)
    evaluations = []
    for clip in cohort:
        polling = scheduler.plan_clip(clip, now=effective_now, force=force)
        verdict = evaluate_anti_fraud(
            clip,
            festival_open_utc=scheduler.festival_open_utc,
            festival_close_utc=scheduler.festival_close_utc,
            known_ticket_owners=known_ticket_owners,
            known_export_hashes=known_export_hashes,
        )
        evaluations.append(
            {
                "clip_id": clip.clip_id,
                "polling": polling,
                "anti_fraud": verdict,
            }
        )

    result = asdict(report)
    result["clip_evaluations"] = evaluations
    return _to_json_safe(result)


def handle_safety_detect_outbreak(
    payload: Mapping[str, Any] | None,
    *,
    environ: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    """Run 3-signal food safety outbreak detector and generate PII-stripped triage brief."""
    data = _ensure_mapping(payload, allow_empty=False)
    vendor_id = _require_non_empty_str(data, "vendor_id")
    vendor_name = _optional_str(data.get("vendor_name"), "vendor_name") or vendor_id
    orders = _parse_food_orders(data.get("orders", []))
    reports = _parse_safety_reports(data.get("reports", []))
    sku_names = _optional_str_mapping(data.get("sku_names"), "sku_names")
    cusum_windows = _parse_cusum_windows(data.get("cusum_windows", []))
    ambient_temp_c = _optional_float(data.get("ambient_temp_c"), "ambient_temp_c", default=22.0)
    high_alcohol_context = _optional_bool(
        data.get("high_alcohol_context"), "high_alcohol_context", default=False
    )
    extra_pii_tokens = _optional_str_list(data.get("extra_pii_tokens"), "extra_pii_tokens")
    now_dt = _optional_utc_datetime(data.get("now_utc"), "now_utc")

    detector = OutbreakDetector()
    alert = detector.evaluate_vendor(
        vendor_id,
        vendor_name,
        orders,
        reports,
        sku_names=sku_names,
        cusum_windows=cusum_windows,
        ambient_temp_c=ambient_temp_c,
        high_alcohol_context=high_alcohol_context,
        now=now_dt,
    )

    confirm_actor = _optional_str(data.get("confirm_halt_actor_id"), "confirm_halt_actor_id")
    if confirm_actor is not None:
        alert = detector.confirm_stall_halt(alert, confirm_actor, confirmed_at=now_dt)

    clearance_probe = data.get("clearance_probe")
    if clearance_probe is not None:
        if not isinstance(clearance_probe, Mapping):
            raise ValidationError("clearance_probe must be an object")
        inspector_id = _require_non_empty_str(clearance_probe, "inspector_id")
        probe_temp_c = _optional_float(
            clearance_probe.get("probe_temp_c"), "clearance_probe.probe_temp_c", default=None
        )
        if probe_temp_c is None:
            raise ValidationError("clearance_probe.probe_temp_c is required")
        photo_ref = _require_non_empty_str(clearance_probe, "photo_ref")
        measured_at = _optional_utc_datetime(
            clearance_probe.get("measured_at_utc"), "clearance_probe.measured_at_utc"
        )
        alert = detector.submit_fridge_probe_clearance(
            alert,
            inspector_id,
            probe_temp_c,
            photo_ref,
            measured_at=measured_at or now_dt,
        )

    env = os.environ if environ is None else environ
    gemini_key = env.get("GEMINI_API_KEY", "").strip()
    brief = TriageBriefGenerator(gemini_api_key=gemini_key).generate_brief(
        alert,
        reports,
        sku_names=sku_names,
        extra_pii_tokens=extra_pii_tokens,
        now=now_dt,
    )
    return _to_json_safe({"alert": alert, "triage_brief": brief})


def handle_escrow_audit(
    payload: Mapping[str, Any] | None,
    *,
    environ: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    """Run Vision competitor-exclusion, T+24/48/72h #publicitate, and Art. 114 tax audit."""
    data = _ensure_mapping(payload, allow_empty=False)
    campaign = _parse_campaign_spec(_require_mapping(data, "campaign"))
    creator = _parse_creator_profile(_require_mapping(data, "creator"))
    vision_key = "vision_input" if "vision_input" in data else "vision"
    vision_input = _parse_vision_input(_require_mapping(data, vision_key))

    checkpoints_raw = data.get("checkpoints")
    if not isinstance(checkpoints_raw, list):
        raise ValidationError("checkpoints must be a list of checkpoint snapshot objects")
    checkpoints = [_parse_checkpoint_snapshot(item, idx) for idx, item in enumerate(checkpoints_raw)]

    audio_tier = _optional_str(data.get("audio_tier"), "audio_tier") or "TIER_A_BRAND_AD"
    gross_bani = _optional_non_negative_int(data.get("gross_bani"), "gross_bani")
    eur_to_ron_rate_bps = _optional_positive_int(
        data.get("eur_to_ron_rate_bps"), "eur_to_ron_rate_bps", default=49_750
    )
    green_substantiated = _optional_bool(
        data.get("green_claim_substantiated"), "green_claim_substantiated", default=False
    )
    now_dt = _optional_utc_datetime(data.get("now_utc"), "now_utc")

    env = os.environ if environ is None else environ
    gemini_key = env.get("GEMINI_API_KEY", "").strip()
    auditor = EscrowAuditor(gemini_api_key=gemini_key)
    result = auditor.audit_deliverable(
        campaign,
        creator,
        vision_input,
        checkpoints,
        audio_tier=audio_tier,
        gross_bani=gross_bani,
        eur_to_ron_rate_bps=eur_to_ron_rate_bps,
        green_claim_substantiated=green_substantiated,
        now=now_dt,
    )
    return _to_json_safe(result)


def dispatch_request(
    method: str,
    path: str,
    body: bytes | str | Mapping[str, Any] | None = None,
    *,
    environ: Mapping[str, str] | None = None,
) -> tuple[int, dict[str, Any]]:
    """Pure-Python request dispatcher shared by FastAPI, ASGI fallback, and HTTPServer."""
    parsed_url = urlsplit(path)
    clean_path = parsed_url.path or "/"
    normalized_method = method.upper()
    expected_method = ROUTES.get(clean_path)

    if expected_method is None:
        return 404, {"error": "NOT_FOUND", "detail": f"Unknown route: {clean_path}"}
    if normalized_method != expected_method:
        return 405, {
            "error": "METHOD_NOT_ALLOWED",
            "detail": f"{clean_path} expects {expected_method}, got {normalized_method}",
        }

    if clean_path == "/health":
        return 200, handle_health(environ)

    if clean_path == "/v1/stage/weather":
        try:
            query_params = _parse_weather_query(parsed_url.query)
            return 200, handle_stage_weather(query_params, environ=environ)
        except (ValidationError, ValueError) as exc:
            return 400, {"error": "VALIDATION_ERROR", "detail": str(exc)}
        except Exception as exc:  # noqa: BLE001 - always answer with JSON, never drop the socket
            return _upstream_error(clean_path, exc)

    try:
        payload = _decode_json_body(
            body, allow_empty=(clean_path in _EMPTY_BODY_ALLOWED_ROUTES)
        )
    except ValidationError as exc:
        return 400, {"error": "INVALID_JSON", "detail": str(exc)}

    try:
        if clean_path == "/v1/run-agent1":
            return 200, handle_run_agent1(payload, environ=environ)
        if clean_path == "/v1/edit-video":
            return 200, handle_edit_video(payload, environ=environ)
        if clean_path == "/v1/recut-vibe":
            return 200, handle_recut_vibe(payload, environ=environ)
        if clean_path == "/v1/stage/drain-votes":
            return 200, handle_stage_drain_votes(payload, environ=environ)
        if clean_path == "/v1/ranks/schedule":
            return 200, handle_ranks_schedule(payload, environ=environ)
        if clean_path == "/v1/safety/detect-outbreak":
            return 200, handle_safety_detect_outbreak(payload, environ=environ)
        if clean_path == "/v1/escrow/audit":
            return 200, handle_escrow_audit(payload, environ=environ)
    except (ValidationError, ValueError) as exc:
        return 400, {"error": "VALIDATION_ERROR", "detail": str(exc)}
    except Exception as exc:  # noqa: BLE001 - always answer with JSON, never drop the socket
        return _upstream_error(clean_path, exc)

    return 500, {"error": "INTERNAL_ERROR", "detail": "Unhandled route"}


def _upstream_error(clean_path: str, exc: Exception) -> tuple[int, dict[str, Any]]:
    """Map an unexpected handler failure to a JSON 502 without echoing upstream URLs or keys."""
    LOGGER.warning("AI worker route %s failed: %s", clean_path, type(exc).__name__)
    return 502, {"error": "UPSTREAM_ERROR", "detail": f"{clean_path} failed: {type(exc).__name__}"}


class StdlibASGIApp:
    """Zero-dependency ASGI 3.0 fallback when FastAPI is not installed."""

    def __init__(self, *, environ: Mapping[str, str] | None = None) -> None:
        self.title = SERVICE_NAME
        self.environ = environ

    async def __call__(
        self,
        scope: Mapping[str, Any],
        receive: Callable[[], Awaitable[Mapping[str, Any]]],
        send: Callable[[Mapping[str, Any]], Awaitable[None]],
    ) -> None:
        scope_type = scope.get("type")
        if scope_type == "lifespan":
            while True:
                msg = await receive()
                if msg.get("type") == "lifespan.startup":
                    await send({"type": "lifespan.startup.complete"})
                elif msg.get("type") == "lifespan.shutdown":
                    await send({"type": "lifespan.shutdown.complete"})
                    return
            return

        if scope_type != "http":
            raise RuntimeError(f"Unsupported ASGI scope type: {scope_type}")

        chunks: list[bytes] = []
        while True:
            message = await receive()
            if message.get("type") == "http.request":
                chunks.append(message.get("body", b""))
                if not message.get("more_body", False):
                    break
            elif message.get("type") == "http.disconnect":
                break

        raw_qs = scope.get("query_string", b"")
        qs = (
            raw_qs.decode("utf-8", errors="ignore")
            if isinstance(raw_qs, (bytes, bytearray))
            else str(raw_qs or "")
        )
        req_path = str(scope.get("path", "/"))
        if qs:
            req_path = f"{req_path}?{qs}"

        status, body_obj = dispatch_request(
            str(scope.get("method", "GET")),
            req_path,
            b"".join(chunks),
            environ=self.environ,
        )
        encoded = json.dumps(body_obj, ensure_ascii=False).encode("utf-8")
        await send(
            {
                "type": "http.response.start",
                "status": status,
                "headers": [
                    (b"content-type", b"application/json; charset=utf-8"),
                    (b"content-length", str(len(encoded)).encode("ascii")),
                ],
            }
        )
        await send({"type": "http.response.body", "body": encoded, "more_body": False})


class AIWorkerRequestHandler(BaseHTTPRequestHandler):
    """Pure-stdlib BaseHTTPRequestHandler for offline local runs and tests."""

    server_version = "StageBuddyAIWorker/0.1"

    def do_GET(self) -> None:
        self._handle("GET")

    def do_POST(self) -> None:
        self._handle("POST")

    def log_message(self, format: str, *args: Any) -> None:
        return

    def _handle(self, method: str) -> None:
        try:
            length = int(self.headers.get("Content-Length", "0") or "0")
        except ValueError:
            length = -1
        if length < 0:
            status, payload = 400, {"error": "INVALID_CONTENT_LENGTH", "detail": "Bad Content-Length"}
        elif length > MAX_REQUEST_BODY_BYTES:
            status, payload = 413, {"error": "PAYLOAD_TOO_LARGE", "detail": "Request body too large"}
        else:
            raw_body = self.rfile.read(length) if length > 0 else b""
            environ = getattr(self.server, "worker_environ", None)
            status, payload = dispatch_request(method, self.path, raw_body, environ=environ)
        encoded = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)


def create_http_server(
    host: str = "127.0.0.1",
    port: int = 0,
    *,
    environ: Mapping[str, str] | None = None,
) -> ThreadingHTTPServer:
    """Create a local pure-stdlib HTTP server bound to `(host, port)`."""
    server = ThreadingHTTPServer((host, port), AIWorkerRequestHandler)
    server.worker_environ = environ  # type: ignore[attr-defined]
    return server


def create_app(*, environ: Mapping[str, str] | None = None) -> Any:
    """Build a FastAPI application when available, else return the stdlib ASGI app."""
    if not FASTAPI_AVAILABLE:
        return StdlibASGIApp(environ=environ)

    fastapi_app = FastAPI(title=SERVICE_NAME, version="0.1.0")

    @fastapi_app.get("/health")
    def health_route() -> JSONResponse:
        status, payload = dispatch_request("GET", "/health", environ=environ)
        return JSONResponse(status_code=status, content=payload)

    @fastapi_app.post("/v1/run-agent1")
    async def run_agent1_route(request: Request) -> JSONResponse:
        body = await request.body()
        status, payload = dispatch_request("POST", "/v1/run-agent1", body, environ=environ)
        return JSONResponse(status_code=status, content=payload)

    @fastapi_app.post("/v1/edit-video")
    async def edit_video_route(request: Request) -> JSONResponse:
        body = await request.body()
        status, payload = dispatch_request("POST", "/v1/edit-video", body, environ=environ)
        return JSONResponse(status_code=status, content=payload)

    @fastapi_app.post("/v1/recut-vibe")
    async def recut_vibe_route(request: Request) -> JSONResponse:
        body = await request.body()
        status, payload = dispatch_request("POST", "/v1/recut-vibe", body, environ=environ)
        return JSONResponse(status_code=status, content=payload)

    @fastapi_app.post("/v1/stage/drain-votes")
    async def stage_drain_votes_route(request: Request) -> JSONResponse:
        body = await request.body()
        status, payload = dispatch_request("POST", "/v1/stage/drain-votes", body, environ=environ)
        return JSONResponse(status_code=status, content=payload)

    @fastapi_app.get("/v1/stage/weather")
    def stage_weather_route(request: Request) -> JSONResponse:
        full_path = request.url.path
        if request.url.query:
            full_path = f"{full_path}?{request.url.query}"
        status, payload = dispatch_request("GET", full_path, environ=environ)
        return JSONResponse(status_code=status, content=payload)

    @fastapi_app.post("/v1/ranks/schedule")
    async def ranks_schedule_route(request: Request) -> JSONResponse:
        body = await request.body()
        status, payload = dispatch_request("POST", "/v1/ranks/schedule", body, environ=environ)
        return JSONResponse(status_code=status, content=payload)

    @fastapi_app.post("/v1/safety/detect-outbreak")
    async def safety_detect_outbreak_route(request: Request) -> JSONResponse:
        body = await request.body()
        status, payload = dispatch_request(
            "POST", "/v1/safety/detect-outbreak", body, environ=environ
        )
        return JSONResponse(status_code=status, content=payload)

    @fastapi_app.post("/v1/escrow/audit")
    async def escrow_audit_route(request: Request) -> JSONResponse:
        body = await request.body()
        status, payload = dispatch_request("POST", "/v1/escrow/audit", body, environ=environ)
        return JSONResponse(status_code=status, content=payload)

    return fastapi_app


def _decode_json_body(
    body: bytes | str | Mapping[str, Any] | None,
    *,
    allow_empty: bool,
) -> dict[str, Any]:
    if body is None:
        if allow_empty:
            return {}
        raise ValidationError("Request body is required")
    if isinstance(body, Mapping):
        return dict(body)
    if isinstance(body, bytes):
        text = body.decode("utf-8", errors="strict").strip()
    else:
        text = str(body).strip()
    if not text:
        if allow_empty:
            return {}
        raise ValidationError("Request body is required")
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError as exc:
        raise ValidationError(f"Malformed JSON: {exc}") from exc
    if not isinstance(parsed, dict):
        raise ValidationError("Request body must be a JSON object")
    return parsed


def _ensure_mapping(payload: Mapping[str, Any] | None, *, allow_empty: bool) -> Mapping[str, Any]:
    if payload is None:
        if allow_empty:
            return {}
        raise ValidationError("Request body is required")
    if not isinstance(payload, Mapping):
        raise ValidationError("Request body must be a JSON object")
    return payload


def _require_non_empty_str(data: Mapping[str, Any], key: str) -> str:
    value = data.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValidationError(f"{key} must be a non-empty string")
    return value


def _optional_nullable_id(data: Mapping[str, Any], key: str) -> str | None:
    value = data.get(key)
    if value is None:
        return None
    if not isinstance(value, str) or not value.strip():
        raise ValidationError(f"{key} must be null or a non-empty string")
    return value


def _optional_bool(value: Any, key: str, *, default: bool) -> bool:
    if value is None:
        return default
    if not isinstance(value, bool):
        raise ValidationError(f"{key} must be a boolean")
    return value


def _optional_str(value: Any, key: str) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValidationError(f"{key} must be a string")
    stripped = value.strip()
    return stripped or None


def _require_mapping(data: Mapping[str, Any], key: str) -> Mapping[str, Any]:
    val = data.get(key)
    if not isinstance(val, Mapping):
        raise ValidationError(f"{key} must be an object")
    return val


def _optional_positive_int(value: Any, key: str, *, default: int) -> int:
    if value is None:
        return default
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        raise ValidationError(f"{key} must be a positive integer")
    return value


def _optional_non_negative_int(value: Any, key: str, *, default: int | None = None) -> int | None:
    if value is None:
        return default
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ValidationError(f"{key} must be a non-negative integer")
    return value


def _optional_float(value: Any, key: str, *, default: float | None) -> float | None:
    if value is None:
        return default
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValidationError(f"{key} must be numeric")
    num = float(value)
    if math.isnan(num) or math.isinf(num):
        raise ValidationError(f"{key} must be finite")
    return num


def _optional_str_list(value: Any, key: str) -> tuple[str, ...]:
    if value is None:
        return ()
    if not isinstance(value, Sequence) or isinstance(value, (str, bytes)):
        raise ValidationError(f"{key} must be a list of strings")
    out: list[str] = []
    for idx, item in enumerate(value):
        if not isinstance(item, str):
            raise ValidationError(f"{key}[{idx}] must be a string")
        out.append(item)
    return tuple(out)


def _optional_str_mapping(value: Any, key: str) -> dict[str, str] | None:
    if value is None:
        return None
    if not isinstance(value, Mapping):
        raise ValidationError(f"{key} must be an object")
    return {str(k): str(v) for k, v in value.items()}


def _optional_utc_datetime(value: Any, key: str) -> datetime | None:
    if value is None:
        return None
    if not isinstance(value, str) or not value.strip():
        raise ValidationError(f"{key} must be an ISO-8601 UTC timestamp string")
    raw = value.strip()
    if raw.endswith("Z"):
        raw = raw[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(raw)
    except ValueError as exc:
        raise ValidationError(f"{key} is not a valid ISO-8601 timestamp") from exc
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _parse_weather_query(query: str) -> dict[str, Any]:
    if not query:
        return {}
    parsed = parse_qs(query, keep_blank_values=False)
    params: dict[str, Any] = {}
    if "dry_run" in parsed:
        raw_bool = parsed["dry_run"][-1].strip().lower()
        if raw_bool in ("1", "true", "yes"):
            params["dry_run"] = True
        elif raw_bool in ("0", "false", "no"):
            params["dry_run"] = False
        else:
            raise ValidationError("dry_run must be a boolean")
    if "sandbox_meteoalarm_level" in parsed:
        params["sandbox_meteoalarm_level"] = parsed["sandbox_meteoalarm_level"][-1]
    if "now_utc" in parsed:
        params["now_utc"] = parsed["now_utc"][-1]
    return params


def _apply_artist_statuses(buffer: SandboxVoteStreamBuffer, raw_statuses: Any) -> None:
    items: list[tuple[str, Mapping[str, Any] | str]] = []
    if isinstance(raw_statuses, Mapping):
        items.extend((str(k), v) for k, v in raw_statuses.items())
    elif isinstance(raw_statuses, list):
        for idx, entry in enumerate(raw_statuses):
            if not isinstance(entry, Mapping):
                raise ValidationError(f"artist_statuses[{idx}] must be an object")
            aid = _require_non_empty_str(entry, "artist_id")
            items.append((aid, entry))
    else:
        raise ValidationError("artist_statuses must be an object or list")

    for artist_id, spec in items:
        if isinstance(spec, str):
            buffer.set_artist_status(artist_id, spec)
        elif isinstance(spec, Mapping):
            status = _require_non_empty_str(spec, "status")
            ended_raw = spec.get("ended_at_epoch_sec")
            ended_at = (
                _optional_float(ended_raw, "ended_at_epoch_sec", default=None)
                if ended_raw is not None
                else None
            )
            visibility = str(spec.get("voting_visibility") or "PUBLIC_BAR")
            buffer.set_artist_status(
                artist_id,
                status,
                ended_at_epoch_sec=ended_at,
                voting_visibility=visibility,
            )
        else:
            raise ValidationError(f"Invalid status config for artist {artist_id}")


def _parse_creator_clip(raw: Any, idx: int) -> CreatorClipRecord:
    if not isinstance(raw, Mapping):
        raise ValidationError(f"clips[{idx}] must be an object")
    clip_id = _require_non_empty_str(raw, "clip_id")
    user_id = _require_non_empty_str(raw, "user_id")
    handle = _require_non_empty_str(raw, "handle")
    platform = _require_non_empty_str(raw, "platform").lower()
    if platform not in SUPPORTED_PLATFORMS:
        raise ValidationError(
            f"clips[{idx}].platform must be one of {', '.join(SUPPORTED_PLATFORMS)}"
        )
    views = _optional_non_negative_int(raw.get("views"), f"clips[{idx}].views")
    likes = _optional_non_negative_int(raw.get("likes"), f"clips[{idx}].likes")
    created_epoch_sec = _optional_non_negative_int(
        raw.get("created_epoch_sec"), f"clips[{idx}].created_epoch_sec"
    )
    if views is None or likes is None or created_epoch_sec is None:
        raise ValidationError(f"clips[{idx}] requires views, likes, and created_epoch_sec")

    current_rank_raw = raw.get("current_rank")
    current_rank = (
        _optional_positive_int(current_rank_raw, f"clips[{idx}].current_rank", default=1)
        if current_rank_raw is not None
        else None
    )
    impressions_raw = raw.get("impressions_24h")
    impressions_24h = (
        _optional_non_negative_int(impressions_raw, f"clips[{idx}].impressions_24h")
        if impressions_raw is not None
        else None
    )
    hashtags = (
        _optional_str_list(raw.get("hashtags"), f"clips[{idx}].hashtags")
        if raw.get("hashtags") is not None
        else ("#stagebuddy",)
    )
    window_tags = (
        _optional_str_list(raw.get("window_tags"), f"clips[{idx}].window_tags")
        if raw.get("window_tags") is not None
        else ("today", "week", "all")
    )
    return CreatorClipRecord(
        clip_id=clip_id,
        user_id=user_id,
        handle=handle,
        platform=platform,
        views=views,
        likes=likes,
        created_epoch_sec=created_epoch_sec,
        published_at_utc=_optional_utc_datetime(
            raw.get("published_at_utc"), f"clips[{idx}].published_at_utc"
        ),
        current_rank=current_rank,
        ticket_id=_optional_str(raw.get("ticket_id"), f"clips[{idx}].ticket_id"),
        ticket_status=str(raw.get("ticket_status") or "VALID"),
        venue_attested=_optional_bool(
            raw.get("venue_attested"), f"clips[{idx}].venue_attested", default=True
        ),
        caption=str(raw.get("caption") or ""),
        hashtags=hashtags,
        has_watermark=_optional_bool(
            raw.get("has_watermark"), f"clips[{idx}].has_watermark", default=False
        ),
        tmk_pdqf_hash=_optional_str(raw.get("tmk_pdqf_hash"), f"clips[{idx}].tmk_pdqf_hash"),
        pdq_thumbnail_hash=_optional_str(
            raw.get("pdq_thumbnail_hash"), f"clips[{idx}].pdq_thumbnail_hash"
        ),
        campaign_id=_optional_str(raw.get("campaign_id"), f"clips[{idx}].campaign_id"),
        is_sponsored=_optional_bool(
            raw.get("is_sponsored"), f"clips[{idx}].is_sponsored", default=False
        ),
        age_restricted_18_plus=_optional_bool(
            raw.get("age_restricted_18_plus"),
            f"clips[{idx}].age_restricted_18_plus",
            default=False,
        ),
        view_spike_delta=_optional_non_negative_int(
            raw.get("view_spike_delta"), f"clips[{idx}].view_spike_delta", default=0
        )
        or 0,
        z_score=_optional_float(raw.get("z_score"), f"clips[{idx}].z_score", default=None),
        impressions_24h=impressions_24h,
        last_polled_at_utc=_optional_utc_datetime(
            raw.get("last_polled_at_utc"), f"clips[{idx}].last_polled_at_utc"
        ),
        window_tags=window_tags,
    )


def _parse_food_orders(raw_orders: Any) -> list[FoodOrderRecord]:
    if not isinstance(raw_orders, list):
        raise ValidationError("orders must be a list of order objects")
    out: list[FoodOrderRecord] = []
    for idx, item in enumerate(raw_orders):
        if not isinstance(item, Mapping):
            raise ValidationError(f"orders[{idx}] must be an object")
        out.append(
            FoodOrderRecord(
                order_id=_require_non_empty_str(item, "order_id"),
                user_id=_require_non_empty_str(item, "user_id"),
                vendor_id=_require_non_empty_str(item, "vendor_id"),
                sku_ids=_optional_str_list(item.get("sku_ids"), f"orders[{idx}].sku_ids"),
                status=str(item.get("status") or "QR_SCANNED_COMPLETED"),
                redeemed_at_utc=_optional_utc_datetime(
                    item.get("redeemed_at_utc"), f"orders[{idx}].redeemed_at_utc"
                ),
                total_bani=_optional_non_negative_int(
                    item.get("total_bani"), f"orders[{idx}].total_bani", default=0
                )
                or 0,
            )
        )
    return out


def _parse_safety_reports(raw_reports: Any) -> list[SafetyReportRecord]:
    if not isinstance(raw_reports, list):
        raise ValidationError("reports must be a list of report objects")
    out: list[SafetyReportRecord] = []
    for idx, item in enumerate(raw_reports):
        if not isinstance(item, Mapping):
            raise ValidationError(f"reports[{idx}] must be an object")
        out.append(
            SafetyReportRecord(
                report_id=_require_non_empty_str(item, "report_id"),
                order_id=_require_non_empty_str(item, "order_id"),
                user_id=_require_non_empty_str(item, "user_id"),
                vendor_id=_require_non_empty_str(item, "vendor_id"),
                issue_code=_require_non_empty_str(item, "issue_code"),
                sku_ids=_optional_str_list(item.get("sku_ids"), f"reports[{idx}].sku_ids"),
                symptom_tags=_optional_str_list(
                    item.get("symptom_tags"), f"reports[{idx}].symptom_tags"
                ),
                onset_bucket=_optional_str(item.get("onset_bucket"), f"reports[{idx}].onset_bucket"),
                gdpr_art9_consent=_optional_bool(
                    item.get("gdpr_art9_consent"),
                    f"reports[{idx}].gdpr_art9_consent",
                    default=False,
                ),
                photo_url=_optional_str(item.get("photo_url"), f"reports[{idx}].photo_url"),
                photo_exif_stripped=_optional_bool(
                    item.get("photo_exif_stripped"),
                    f"reports[{idx}].photo_exif_stripped",
                    default=True,
                ),
                reported_at_utc=_optional_utc_datetime(
                    item.get("reported_at_utc"), f"reports[{idx}].reported_at_utc"
                ),
                notes=_optional_str(item.get("notes"), f"reports[{idx}].notes"),
            )
        )
    return out


def _parse_cusum_windows(raw_windows: Any) -> list[CusumWindowObservation]:
    if not isinstance(raw_windows, list):
        raise ValidationError("cusum_windows must be a list")
    out: list[CusumWindowObservation] = []
    for idx, item in enumerate(raw_windows):
        if not isinstance(item, Mapping):
            raise ValidationError(f"cusum_windows[{idx}] must be an object")
        orders_count = _optional_non_negative_int(
            item.get("orders_count"), f"cusum_windows[{idx}].orders_count"
        )
        cases_count = _optional_non_negative_int(
            item.get("cases_count"), f"cusum_windows[{idx}].cases_count"
        )
        if orders_count is None or cases_count is None:
            raise ValidationError(
                f"cusum_windows[{idx}] requires orders_count and cases_count"
            )
        out.append(
            CusumWindowObservation(
                window_id=_require_non_empty_str(item, "window_id"),
                orders_count=orders_count,
                cases_count=cases_count,
                window_start_utc=_optional_utc_datetime(
                    item.get("window_start_utc"), f"cusum_windows[{idx}].window_start_utc"
                ),
            )
        )
    return out


def _parse_campaign_spec(raw: Mapping[str, Any]) -> BrandCampaignSpec:
    req_tags = _optional_str_list(raw.get("required_hashtags"), "campaign.required_hashtags")
    max_payout_raw = raw.get("max_payout_bani")
    max_payout_bani = (
        _optional_non_negative_int(max_payout_raw, "campaign.max_payout_bani")
        if max_payout_raw is not None
        else None
    )
    return BrandCampaignSpec(
        campaign_id=_require_non_empty_str(raw, "campaign_id"),
        brand_name=_require_non_empty_str(raw, "brand_name"),
        platform=_require_non_empty_str(raw, "platform"),
        sponsor_cui_vat=str(raw.get("sponsor_cui_vat") or ""),
        required_hashtags=req_tags or (REQUIRED_DISCLOSURE_HASHTAG,),
        competitor_exclusions=_optional_str_list(
            raw.get("competitor_exclusions"), "campaign.competitor_exclusions"
        ),
        is_alcohol_campaign=_optional_bool(
            raw.get("is_alcohol_campaign"), "campaign.is_alcohol_campaign", default=False
        ),
        targets_minors=_optional_bool(
            raw.get("targets_minors"), "campaign.targets_minors", default=False
        ),
        payout_rate_eur_cents=_optional_non_negative_int(
            raw.get("payout_rate_eur_cents"), "campaign.payout_rate_eur_cents", default=2000
        )
        or 0,
        payout_per_views=_optional_positive_int(
            raw.get("payout_per_views"), "campaign.payout_per_views", default=10_000
        ),
        max_payout_bani=max_payout_bani,
        require_native_paid_partnership=_optional_bool(
            raw.get("require_native_paid_partnership"),
            "campaign.require_native_paid_partnership",
            default=True,
        ),
    )


def _parse_creator_profile(raw: Mapping[str, Any]) -> CreatorAuditProfile:
    entity_type = str(raw.get("entity_type") or "INDIVIDUAL").strip().upper()
    if entity_type not in _VALID_ENTITY_TYPES:
        raise ValidationError(
            f"creator.entity_type must be one of {', '.join(sorted(_VALID_ENTITY_TYPES))}"
        )
    payout_rail = str(raw.get("payout_rail") or "BT_IBAN").strip().upper()
    if payout_rail not in _VALID_PAYOUT_RAILS:
        raise ValidationError(
            f"creator.payout_rail must be one of {', '.join(sorted(_VALID_PAYOUT_RAILS))}"
        )
    return CreatorAuditProfile(
        creator_id=_require_non_empty_str(raw, "creator_id"),
        handle=_require_non_empty_str(raw, "handle"),
        age_tier=str(raw.get("age_tier") or ""),
        followers=_optional_non_negative_int(raw.get("followers"), "creator.followers", default=0)
        or 0,
        entity_type=entity_type,  # type: ignore[arg-type]
        payout_rail=payout_rail,  # type: ignore[arg-type]
        cna_116_acknowledged=_optional_bool(
            raw.get("cna_116_acknowledged"), "creator.cna_116_acknowledged", default=False
        ),
    )


def _parse_vision_input(raw: Mapping[str, Any]) -> VisionAuditInput:
    return VisionAuditInput(
        deliverable_id=_require_non_empty_str(raw, "deliverable_id"),
        detected_logos=_optional_str_list(raw.get("detected_logos"), "vision_input.detected_logos"),
        ocr_texts=_optional_str_list(raw.get("ocr_texts"), "vision_input.ocr_texts"),
        transcript_text=str(raw.get("transcript_text") or ""),
        frame_labels=_optional_str_list(raw.get("frame_labels"), "vision_input.frame_labels"),
        image_urls=_optional_str_list(raw.get("image_urls"), "vision_input.image_urls"),
    )


def _parse_checkpoint_snapshot(raw: Any, idx: int) -> PostCheckpointSnapshot:
    if not isinstance(raw, Mapping):
        raise ValidationError(f"checkpoints[{idx}] must be an object")
    hours = raw.get("checkpoint_hours")
    if isinstance(hours, bool) or not isinstance(hours, int):
        raise ValidationError(f"checkpoints[{idx}].checkpoint_hours must be an integer")
    return PostCheckpointSnapshot(
        checkpoint_hours=hours,
        post_exists=_optional_bool(
            raw.get("post_exists"), f"checkpoints[{idx}].post_exists", default=True
        ),
        caption=str(raw.get("caption") or ""),
        hashtags=_optional_str_list(raw.get("hashtags"), f"checkpoints[{idx}].hashtags"),
        native_disclosure_ok=_optional_bool(
            raw.get("native_disclosure_ok"),
            f"checkpoints[{idx}].native_disclosure_ok",
            default=True,
        ),
        views=_optional_non_negative_int(
            raw.get("views"), f"checkpoints[{idx}].views", default=0
        )
        or 0,
        likes=_optional_non_negative_int(
            raw.get("likes"), f"checkpoints[{idx}].likes", default=0
        )
        or 0,
        checked_at_utc=_optional_utc_datetime(
            raw.get("checked_at_utc"), f"checkpoints[{idx}].checked_at_utc"
        ),
        ocr_texts=_optional_str_list(raw.get("ocr_texts"), f"checkpoints[{idx}].ocr_texts"),
        transcript_text=str(raw.get("transcript_text") or ""),
        green_claim_substantiated=_optional_bool(
            raw.get("green_claim_substantiated"),
            f"checkpoints[{idx}].green_claim_substantiated",
            default=False,
        ),
    )


def _to_json_safe(value: Any) -> Any:
    """Recursively convert dataclasses, datetimes, and non-finite floats for JSON output."""
    if is_dataclass(value) and not isinstance(value, type):
        return _to_json_safe(asdict(value))
    if isinstance(value, datetime):
        dt = value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)
        return dt.replace(microsecond=0).isoformat().replace("+00:00", "Z")
    if isinstance(value, float):
        return None if (math.isnan(value) or math.isinf(value)) else value
    if isinstance(value, Mapping):
        return {str(k): _to_json_safe(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_to_json_safe(item) for item in value]
    return value


app = create_app()


if __name__ == "__main__":  # pragma: no cover
    port = int(os.environ.get("PORT", "8000"))
    if FASTAPI_AVAILABLE:
        try:
            import uvicorn  # type: ignore

            uvicorn.run(app, host="0.0.0.0", port=port)
        except ImportError:
            create_http_server("0.0.0.0", port).serve_forever()
    else:
        create_http_server("0.0.0.0", port).serve_forever()
