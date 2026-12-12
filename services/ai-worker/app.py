"""StageBuddy AI Worker HTTP API (FastAPI + pure-stdlib ASGI/HTTP fallback).

Implements docs/SPEC.md Section 5.2:
  - GET  /health
  - POST /v1/run-agent1
  - POST /v1/edit-video
  - POST /v1/recut-vibe
"""

from __future__ import annotations

import json
import os
import sys
from collections.abc import Awaitable, Callable, Mapping
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

_WORKER_ROOT = Path(__file__).resolve().parent
if str(_WORKER_ROOT) not in sys.path:
    sys.path.insert(0, str(_WORKER_ROOT))

from agent2.analyzer import has_live_ai_credentials  # noqa: E402
from agent2.models import AUDIO_TIERS, EditVideoInput  # noqa: E402
from agent2.renderer import process_edit_video, recut_vibe  # noqa: E402
from agent2.signal_gate import validate_luma_samples, validate_non_negative, validate_ratio  # noqa: E402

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
ROUTES: dict[str, str] = {
    "/health": "GET",
    "/v1/run-agent1": "POST",
    "/v1/edit-video": "POST",
    "/v1/recut-vibe": "POST",
}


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


def dispatch_request(
    method: str,
    path: str,
    body: bytes | str | Mapping[str, Any] | None = None,
    *,
    environ: Mapping[str, str] | None = None,
) -> tuple[int, dict[str, Any]]:
    """Pure-Python request dispatcher shared by FastAPI, ASGI fallback, and HTTPServer."""
    clean_path = urlsplit(path).path or "/"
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

    try:
        payload = _decode_json_body(body, allow_empty=(clean_path == "/v1/run-agent1"))
    except ValidationError as exc:
        return 400, {"error": "INVALID_JSON", "detail": str(exc)}

    try:
        if clean_path == "/v1/run-agent1":
            return 200, handle_run_agent1(payload, environ=environ)
        if clean_path == "/v1/edit-video":
            return 200, handle_edit_video(payload, environ=environ)
        if clean_path == "/v1/recut-vibe":
            return 200, handle_recut_vibe(payload, environ=environ)
    except (ValidationError, ValueError) as exc:
        return 400, {"error": "VALIDATION_ERROR", "detail": str(exc)}

    return 500, {"error": "INTERNAL_ERROR", "detail": "Unhandled route"}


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

        status, body_obj = dispatch_request(
            str(scope.get("method", "GET")),
            str(scope.get("path", "/")),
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
        length = int(self.headers.get("Content-Length", "0") or "0")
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
