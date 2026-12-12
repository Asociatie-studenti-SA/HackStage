"""Modal deployment configuration for StageBuddy AI Worker (L4 NVENC, keep_warm=1).

Includes a safe stdlib stub when `modal` is not installed locally so unit tests
and static checks can inspect the deployment topology offline.
"""

from __future__ import annotations

import logging
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any, Callable

_WORKER_ROOT = Path(__file__).resolve().parent
if str(_WORKER_ROOT) not in sys.path:
    sys.path.insert(0, str(_WORKER_ROOT))

from agent2.models import EditVideoInput  # noqa: E402
from agent2.renderer import process_edit_video, recut_vibe  # noqa: E402
from app import _load_run_agent1, app as asgi_app  # noqa: E402

LOGGER = logging.getLogger(__name__)

APP_NAME = "stagebuddy-ai-worker"
GPU_TYPE = "L4"
KEEP_WARM = 1
CONTAINER_IDLE_TIMEOUT_SEC = 180
REQUEST_TIMEOUT_SEC = 60
AGENT1_CRON = "0 */6 * * *"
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
        image = image.add_local_python_source("agent1", "agent2", "app")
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
    "modal_available": MODAL_AVAILABLE,
}
