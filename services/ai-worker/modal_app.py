"""Modal deployment configuration for StageBuddy AI Worker (L4 NVENC, keep_warm=1).

Includes a safe stdlib stub when `modal` is not installed locally so unit tests
and static checks can inspect the deployment topology offline.
"""

from __future__ import annotations

import logging
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

_WORKER_ROOT = Path(__file__).resolve().parent
if str(_WORKER_ROOT) not in sys.path:
    sys.path.insert(0, str(_WORKER_ROOT))

from agent2.models import EditVideoInput  # noqa: E402
from agent2.renderer import process_edit_video, recut_vibe  # noqa: E402
from app import (  # noqa: E402
    _load_run_agent1,
    _to_json_safe,
    app as asgi_app,
    handle_escrow_audit,
    handle_safety_detect_outbreak,
)
from stage_worker import RankScheduler, poll_costinesti_weather  # noqa: E402

LOGGER = logging.getLogger(__name__)

APP_NAME = "stagebuddy-ai-worker"
GPU_TYPE = "L4"
KEEP_WARM = 1
CONTAINER_IDLE_TIMEOUT_SEC = 180
REQUEST_TIMEOUT_SEC = 60
AGENT1_CRON = "0 */6 * * *"
WEATHER_CRON = "*/15 * * * *"
RANK_SYNC_CRON = "*/10 * * * *"
REQUIRED_APT_PACKAGES: tuple[str, ...] = ("ffmpeg",)
REQUIRED_PIP_PACKAGES: tuple[str, ...] = (
    "fastapi>=0.115",
    "uvicorn>=0.30",
    "pydantic>=2.0",
    "numpy>=1.26",
    "opencv-python-headless>=4.10",
    "PyYAML>=6.0",
    "requests>=2.32",
)


class _StubImage:
    """Offline stand-in for `modal.Image` when Modal SDK is absent."""

    def __init__(self, python_version: str = "3.11") -> None:
        self.python_version = python_version
        self.apt_packages: list[str] = []
        self.pip_packages: list[str] = []
        self.local_python_sources: list[str] = []

    @classmethod
    def debian_slim(cls, python_version: str = "3.11") -> _StubImage:
        return cls(python_version=python_version)

    def apt_install(self, *packages: str) -> _StubImage:
        self.apt_packages.extend(packages)
        return self

    def pip_install(self, *packages: str) -> _StubImage:
        self.pip_packages.extend(packages)
        return self

    def add_local_python_source(self, *modules: str) -> _StubImage:
        self.local_python_sources.extend(modules)
        return self


class _StubSecret:
    def __init__(self, name: str) -> None:
        self.name = name

    @classmethod
    def from_name(cls, name: str) -> _StubSecret:
        return cls(name)


class _StubCron:
    def __init__(self, expr: str) -> None:
        self.expr = expr


class _StubFunctionWrapper:
    def __init__(self, fn: Callable[..., Any], config: dict[str, Any]) -> None:
        self._fn = fn
        self.modal_config = config
        self.__name__ = fn.__name__
        self.__doc__ = fn.__doc__

    def __call__(self, *args: Any, **kwargs: Any) -> Any:
        return self._fn(*args, **kwargs)

    def local(self, *args: Any, **kwargs: Any) -> Any:
        return self._fn(*args, **kwargs)


class _StubApp:
    def __init__(self, name: str) -> None:
        self.name = name
        self.functions: dict[str, _StubFunctionWrapper] = {}

    def function(self, **kwargs: Any) -> Callable[[Callable[..., Any]], _StubFunctionWrapper]:
        def decorator(fn: Callable[..., Any]) -> _StubFunctionWrapper:
            wrapped = _StubFunctionWrapper(fn, dict(kwargs))
            self.functions[fn.__name__] = wrapped
            return wrapped

        return decorator


class _StubModalModule:
    App = _StubApp
    Image = _StubImage
    Secret = _StubSecret
    Cron = _StubCron

    @staticmethod
    def asgi_app() -> Callable[[Callable[..., Any]], Callable[..., Any]]:
        def decorator(fn: Callable[..., Any]) -> Callable[..., Any]:
            return fn

        return decorator


try:
    import modal  # type: ignore

    MODAL_AVAILABLE = True
except ImportError:
    modal = _StubModalModule()  # type: ignore[assignment]
    MODAL_AVAILABLE = False


def build_worker_image() -> Any:
    """Build the Debian Slim + FFmpeg + Python 3.11 container image."""
    image = (
        modal.Image.debian_slim(python_version="3.11")
        .apt_install(*REQUIRED_APT_PACKAGES)
        .pip_install(*REQUIRED_PIP_PACKAGES)
    )
    if hasattr(image, "add_local_python_source"):
        image = image.add_local_python_source(
            "agent1",
            "agent2",
            "app",
            "stage_worker",
            "safety_escrow_worker",
        )
    return image


worker_image = build_worker_image()
modal_app = modal.App(APP_NAME)
stagebuddy_secrets = modal.Secret.from_name("stagebuddy-secrets")


def _function_kwargs(*, gpu: str | None = None, keep_warm: int | None = None, schedule: Any = None) -> dict[str, Any]:
    kwargs: dict[str, Any] = {
        "image": worker_image,
        "timeout": REQUEST_TIMEOUT_SEC,
        "secrets": [stagebuddy_secrets],
    }
    if gpu is not None:
        kwargs["gpu"] = gpu
        kwargs["container_idle_timeout"] = CONTAINER_IDLE_TIMEOUT_SEC
    if keep_warm is not None:
        kwargs["keep_warm"] = keep_warm
    if schedule is not None:
        kwargs["schedule"] = schedule
    return kwargs


@modal_app.function(**_function_kwargs(gpu=GPU_TYPE, keep_warm=KEEP_WARM))
@modal.asgi_app()
def fastapi_entrypoint() -> Any:
    """Serve StageBuddy AI Worker HTTP routes on a warm L4 NVENC container."""
    return asgi_app


@modal_app.function(**_function_kwargs(gpu=GPU_TYPE, keep_warm=KEEP_WARM))
def render_nvenc_clip(payload: dict[str, Any], execute_ffmpeg: bool = False) -> dict[str, Any]:
    """Run Agent 2 pipeline and optionally execute FFmpeg NVENC on local media."""
    is_recut = bool(payload.get("is_recut", False))
    if is_recut:
        bundle = recut_vibe(
            raw_storage_path=str(payload["raw_storage_path"]),
            target_trend_id=str(payload["target_trend_id"]),
            campaign_id=payload.get("campaign_id"),
            audio_tier=str(payload.get("audio_tier", "TIER_A_GLOBAL")),
        )
    else:
        edit_input = EditVideoInput(
            raw_storage_path=str(payload["raw_storage_path"]),
            template_id=str(payload["template_id"]),
            trend_id=str(payload["trend_id"]),
            campaign_id=payload.get("campaign_id"),
            audio_tier=payload.get("audio_tier", "TIER_A_GLOBAL"),
            luma_samples=tuple(payload["luma_samples"]) if payload.get("luma_samples") is not None else None,
            sharpness_var=payload.get("sharpness_var"),
            mic_clip_ratio=payload.get("mic_clip_ratio"),
            mock_safety_flag=bool(payload.get("mock_safety_flag", False)),
        )
        bundle = process_edit_video(edit_input)

    if execute_ffmpeg and bundle.response["status"] == "READY" and bundle.ffmpeg_command:
        _run_ffmpeg_with_fallback(bundle.ffmpeg_command)

    return bundle.response


@modal_app.function(**_function_kwargs(schedule=modal.Cron(AGENT1_CRON)))
def scheduled_agent1_scan() -> dict[str, Any]:
    """CPU-only 6-hour scheduled Agent 1 trend scan (never wastes L4 GPU)."""
    runner = _load_run_agent1()
    return runner()


@modal_app.function(**_function_kwargs(schedule=modal.Cron(WEATHER_CRON)))
def scheduled_weather_poll() -> dict[str, Any]:
    """CPU-only 15-minute Costinești weather & MeteoAlarm CAP 1.2 poll."""
    return poll_costinesti_weather()


@modal_app.function(**_function_kwargs(schedule=modal.Cron(RANK_SYNC_CRON)))
def scheduled_rank_sync() -> dict[str, Any]:
    """CPU-only 10-minute Hot/Warm/Cold leaderboard & anti-fraud sync."""
    scheduler = RankScheduler()
    now = (
        datetime(2026, 7, 10, 18, 0, tzinfo=timezone.utc)
        if scheduler.mode == "sandbox"
        else None
    )
    report = scheduler.sync_once(now=now)
    return _to_json_safe(report)


@modal_app.function(**_function_kwargs())
def run_outbreak_triage(payload: dict[str, Any]) -> dict[str, Any]:
    """CPU-only 3-signal food safety outbreak detector + PII-stripped triage brief."""
    return handle_safety_detect_outbreak(payload)


@modal_app.function(**_function_kwargs())
def run_escrow_audit(payload: dict[str, Any]) -> dict[str, Any]:
    """CPU-only Brand Partner Vision, T+24/48/72h #publicitate, and Art. 114 audit."""
    return handle_escrow_audit(payload)


def _run_ffmpeg_with_fallback(command: tuple[str, ...]) -> None:
    if not shutil.which("ffmpeg"):
        LOGGER.info("ffmpeg binary unavailable; skipping local execution")
        return
    result = subprocess.run(list(command), capture_output=True, text=True, timeout=30, check=False)
    if result.returncode != 0:
        LOGGER.warning("NVENC ffmpeg exited %s; Shotstack JSON fallback stays armed", result.returncode)


DEPLOYMENT_CONFIG: dict[str, Any] = {
    "app_name": APP_NAME,
    "gpu": GPU_TYPE,
    "keep_warm": KEEP_WARM,
    "container_idle_timeout_sec": CONTAINER_IDLE_TIMEOUT_SEC,
    "request_timeout_sec": REQUEST_TIMEOUT_SEC,
    "agent1_cron": AGENT1_CRON,
    "weather_cron": WEATHER_CRON,
    "rank_sync_cron": RANK_SYNC_CRON,
    "modal_available": MODAL_AVAILABLE,
}
