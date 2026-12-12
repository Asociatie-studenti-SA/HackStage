"""Offline unit tests for StageBuddy Modal Agent 2 & FastAPI/ASGI service.

Run: python -m unittest discover -s services/ai-worker/tests -p "test_agent2.py"
Zero network access or external web dependencies are required.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock
from urllib.error import HTTPError
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as worker_app  # noqa: E402
import modal_app  # noqa: E402
from agent2 import (  # noqa: E402
    EditVideoInput,
    LUFS_TARGET,
    MAX_BROLL_RATIO,
    MAX_REAL_FOOTAGE_RATIO,
    MIN_REAL_FOOTAGE_RATIO,
    SAFE_BOX,
    analyze_clip,
    evaluate_signal_gate,
    process_edit_video,
    recut_vibe,
    resolve_recipe,
    select_rights_cleared_broll,
)
from agent2.analyzer import HttpRequest  # noqa: E402
from agent2.models import BrollClip  # noqa: E402

try:
    import cv2  # type: ignore
    import numpy as np  # type: ignore
except ImportError:  # pragma: no cover
    cv2 = None
    np = None

HASHTAG_RE = re.compile(r"^#[\w]+$", re.UNICODE)
EDIT_RESPONSE_KEYS = {
    "job_id",
    "status",
    "r2_mp4_url",
    "preview_3s_window",
    "usability_score",
    "pr_safety_flag",
    "audio_tier",
    "sidecar_json",
    "render_plan",
    "latency_ms",
}
SIDECAR_KEYS = {"caption", "hashtags", "burn_into_video", "disclosure_locked"}
RENDER_PLAN_KEYS = {"real_footage_ratio", "broll_ratio", "safe_box", "lufs_target", "cuts"}
CUT_KEYS = {"start_sec", "end_sec", "source", "beat_offset_ms"}


def _run_asgi(asgi_callable, method: str, path: str, body: bytes = b"") -> tuple[int, dict]:
    async def _invoke() -> tuple[int, dict]:
        sent: list[dict] = []
        request_sent = False

        async def receive() -> dict:
            nonlocal request_sent
            if not request_sent:
                request_sent = True
                return {"type": "http.request", "body": body, "more_body": False}
            return {"type": "http.disconnect"}

        async def send(message: dict) -> None:
            sent.append(message)

        scope = {"type": "http", "method": method, "path": path, "headers": []}
        await asgi_callable(scope, receive, send)
        status = sent[0]["status"]
        payload = json.loads(sent[1]["body"].decode("utf-8"))
        return status, payload

    return asyncio.run(_invoke())


class FakeTransport:
    """In-memory HTTP transport spy for live AI/beat fallback testing."""

    def __init__(self, handlers):
        self.handlers = handlers
        self.requests: list[HttpRequest] = []

    def __call__(self, request: HttpRequest) -> dict:
        self.requests.append(request)
        for prefix, handler in self.handlers.items():
            if prefix in request.url:
                return handler(request)
        raise AssertionError(f"Unexpected request URL: {request.url}")


class SignalGateTest(unittest.TestCase):
    def test_black_pocket_mean_luma_triggers_retake(self):
        result = evaluate_signal_gate(
            "raw/demo/dark.mp4",
            luma_samples=[6, 10, 14],
            sharpness_var=140.0,
            mic_clip_ratio=0.05,
        )
        self.assertTrue(result.black_pocket)
        self.assertTrue(result.retake_required)
        self.assertFalse(result.passed)
        self.assertLess(result.signal_score, 40)

    def test_black_pocket_over_70_percent_dark_frames_triggers_retake(self):
        # Mean is (10*8 + 120*2)/10 = 32 >= 15, but 80% of frames are < 18.
        samples = [10, 10, 10, 10, 10, 10, 10, 10, 120, 120]
        result = evaluate_signal_gate(
            "raw/demo/mostly-dark.mp4",
            luma_samples=samples,
            sharpness_var=120.0,
            mic_clip_ratio=0.10,
        )
        self.assertTrue(result.black_pocket)
        self.assertTrue(result.retake_required)
        self.assertLess(result.signal_score, 40)

        # Exactly 70% dark frames with mean >= 15 is allowed (strictly > 70% fails).
        boundary_samples = [10, 10, 10, 10, 10, 10, 10, 120, 120, 120]
        ok_result = evaluate_signal_gate(
            "raw/demo/boundary.mp4",
            luma_samples=boundary_samples,
            sharpness_var=120.0,
            mic_clip_ratio=0.10,
        )
        self.assertFalse(ok_result.black_pocket)
        self.assertFalse(ok_result.retake_required)

    def test_blurry_clip_triggers_retake(self):
        result = evaluate_signal_gate(
            "raw/demo/blur.mp4",
            luma_samples=[80, 90, 100],
            sharpness_var=49.9,
            mic_clip_ratio=0.05,
        )
        self.assertTrue(result.blurry)
        self.assertTrue(result.retake_required)
        self.assertLess(result.signal_score, 40)

        sharp_ok = evaluate_signal_gate(
            "raw/demo/sharp.mp4",
            luma_samples=[80, 90, 100],
            sharpness_var=50.0,
            mic_clip_ratio=0.05,
        )
        self.assertFalse(sharp_ok.blurry)
        self.assertTrue(sharp_ok.passed)

    def test_mic_clipping_selects_tier_appropriate_audio_recovery(self):
        tier_a = evaluate_signal_gate(
            "raw/demo/bass.mp4",
            luma_samples=[70, 80, 90],
            sharpness_var=110.0,
            mic_clip_ratio=0.65,
            audio_tier="TIER_A_GLOBAL",
        )
        self.assertTrue(tier_a.mic_clipped)
        self.assertFalse(tier_a.retake_required)
        self.assertGreaterEqual(tier_a.signal_score, 40)
        self.assertEqual(tier_a.audio_recovery_mode, "GCC_PHAT_MASTER_ASSIST")

        tier_b_organic = evaluate_signal_gate(
            "raw/demo/bass.mp4",
            luma_samples=[70, 80, 90],
            sharpness_var=110.0,
            mic_clip_ratio=0.65,
            audio_tier="TIER_B_ORGANIC",
        )
        self.assertEqual(tier_b_organic.audio_recovery_mode, "EQ_LIMITED_MIC")

        tier_b_commercial = evaluate_signal_gate(
            "raw/demo/bass.mp4",
            luma_samples=[70, 80, 90],
            sharpness_var=110.0,
            mic_clip_ratio=0.65,
            audio_tier="TIER_B_ORGANIC",
            campaign_id="camp-01",
        )
        self.assertEqual(tier_b_commercial.audio_recovery_mode, "CML_SWAP")

    def test_invalid_signal_inputs_raise_value_error(self):
        for kwargs in (
            {"luma_samples": [-1]},
            {"luma_samples": [256]},
            {"luma_samples": [True]},
            {"sharpness_var": -0.1},
            {"mic_clip_ratio": 1.5},
        ):
            with self.subTest(kwargs=kwargs), self.assertRaises(ValueError):
                evaluate_signal_gate("raw/demo/clip.mp4", **kwargs)

    @unittest.skipIf(cv2 is None or np is None, "OpenCV not installed")
    def test_opencv_probing_detects_real_dark_local_video(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "dark_pocket.avi"
            writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"MJPG"), 10, (64, 64))
            black_frame = np.zeros((64, 64, 3), dtype=np.uint8)
            for _ in range(10):
                writer.write(black_frame)
            writer.release()

            result = evaluate_signal_gate(str(path))
            self.assertTrue(result.black_pocket)
            self.assertTrue(result.retake_required)
            self.assertLess(result.signal_score, 40)


class AnalyzerTest(unittest.TestCase):
    def test_live_ai_transport_flags_pr_incident_and_acrcloud_lock(self):
        signal = evaluate_signal_gate("raw/demo/clip.mp4", luma_samples=[70, 80, 90], sharpness_var=120.0)
        transport = FakeTransport(
            {
                "api.sightengine.com": lambda _r: {"nudity": {"sexual_activity": 0.01}, "violence": {"prob": 0.0}},
                "generativelanguage.googleapis.com": lambda _r: {
                    "pr_safety_flag": True,
                    "hook_start_sec": 1.2,
                    "usability_delta": 0,
                },
                "identify-eu-west-1.acrcloud.com": lambda _r: {
                    "metadata": {
                        "music": [
                            {"tempo": 126, "play_offset_ms": 34000, "external_ids": {"isrc": "ROA232600101"}}
                        ]
                    }
                },
            }
        )
        env = {
            "SIGHTENGINE_API_USER": "u",
            "SIGHTENGINE_API_SECRET": "s",
            "GEMINI_API_KEY": "g",
            "ACRCLOUD_HOST": "identify-eu-west-1.acrcloud.com",
            "ACRCLOUD_ACCESS_KEY": "a",
        }
        result = analyze_clip("raw/demo/clip.mp4", "trend-squad-01", signal, environ=env, transport=transport)
        self.assertEqual(result.mode, "live")
        self.assertTrue(result.safety.pr_safety_flag)
        self.assertEqual(result.beats.matched_isrc, "ROA232600101")
        self.assertEqual(result.beats.play_offset_ms, 34000)
        self.assertEqual(result.beats.source, "acrcloud")
        self.assertEqual(len(transport.requests), 3)

    def test_live_api_failure_falls_back_gracefully(self):
        signal = evaluate_signal_gate("raw/demo/clip.mp4", luma_samples=[70, 80, 90], sharpness_var=120.0)

        def boom(_req):
            raise RuntimeError("network down")

        transport = FakeTransport(
            {
                "api.sightengine.com": boom,
                "generativelanguage.googleapis.com": boom,
                "identify.acrcloud.com": boom,
            }
        )
        env = {
            "SIGHTENGINE_API_USER": "u",
            "SIGHTENGINE_API_SECRET": "s",
            "GEMINI_API_KEY": "g",
            "ACRCLOUD_HOST": "identify.acrcloud.com",
            "ACRCLOUD_ACCESS_KEY": "a",
        }
        with self.assertLogs("agent2.analyzer", level="WARNING"):
            result = analyze_clip("raw/demo/clip.mp4", "trend-squad-01", signal, environ=env, transport=transport)
        self.assertFalse(result.safety.pr_safety_flag)
        self.assertEqual(result.beats.source, "beat_this_sandbox")


class RendererAndPipelineTest(unittest.TestCase):
    def _assert_spec_response_shape(self, resp: dict) -> None:
        self.assertEqual(set(resp.keys()), EDIT_RESPONSE_KEYS)
        self.assertTrue(resp["job_id"].startswith("job_"))
        self.assertIsInstance(resp["usability_score"], int)
        self.assertGreaterEqual(resp["usability_score"], 0)
        self.assertLessEqual(resp["usability_score"], 100)
        self.assertIsInstance(resp["pr_safety_flag"], bool)
        self.assertIsInstance(resp["latency_ms"], int)
        self.assertGreaterEqual(resp["latency_ms"], 0)

        sidecar = resp["sidecar_json"]
        self.assertEqual(set(sidecar.keys()), SIDECAR_KEYS)
        self.assertIs(sidecar["burn_into_video"], False)
        self.assertLessEqual(len(sidecar["hashtags"]), 5)
        for tag in sidecar["hashtags"]:
            self.assertRegex(tag, HASHTAG_RE)

        plan = resp["render_plan"]
        self.assertEqual(set(plan.keys()), RENDER_PLAN_KEYS)
        self.assertEqual(plan["safe_box"], SAFE_BOX)
        self.assertEqual(plan["lufs_target"], LUFS_TARGET)

    def test_ready_edit_enforces_70_30_lock_safe_box_lufs_and_beat_anticipation(self):
        for trend_id in (
            "trend-squad-01",
            "trend-dance-02",
            "trend-food-03",
            "trend-night-04",
            "trend-recap-05",
            "trend-inna-up-dans",
            "trend-custom-sunset",
        ):
            with self.subTest(trend_id=trend_id):
                bundle = process_edit_video(
                    EditVideoInput(
                        raw_storage_path="raw/demo/clip-01.mp4",
                        template_id="tpl-test",
                        trend_id=trend_id,
                        campaign_id=None,
                        audio_tier="TIER_A_GLOBAL",
                        luma_samples=[64, 72, 85],
                        sharpness_var=120.5,
                        mic_clip_ratio=0.12,
                        mock_safety_flag=False,
                    )
                )
                resp = bundle.response
                self._assert_spec_response_shape(resp)
                self.assertEqual(resp["status"], "READY")
                self.assertFalse(resp["pr_safety_flag"])
                self.assertGreaterEqual(resp["usability_score"], 78)
                self.assertTrue(bundle.wbt_swipe_eligible)
                self.assertTrue(resp["r2_mp4_url"].startswith("https://cdn.stagebuddy.ro/edited/job_"))
                self.assertLess(resp["latency_ms"], 25_000)

                preview = resp["preview_3s_window"]
                self.assertAlmostEqual(preview["end_sec"] - preview["start_sec"], 3.0, places=5)

                plan = resp["render_plan"]
                self.assertGreaterEqual(plan["real_footage_ratio"], MIN_REAL_FOOTAGE_RATIO)
                self.assertLessEqual(plan["real_footage_ratio"], MAX_REAL_FOOTAGE_RATIO)
                self.assertLessEqual(plan["broll_ratio"], MAX_BROLL_RATIO)
                self.assertAlmostEqual(plan["real_footage_ratio"] + plan["broll_ratio"], 1.0, places=4)

                cuts = plan["cuts"]
                self.assertGreater(len(cuts), 0)
                self.assertEqual(cuts[0]["source"], "user")
                self.assertEqual(cuts[-1]["source"], "user")
                for idx, cut in enumerate(cuts):
                    self.assertEqual(set(cut.keys()), CUT_KEYS)
                    self.assertGreater(cut["end_sec"], cut["start_sec"])
                    self.assertIn(cut["source"], ("user", "broll"))
                    self.assertGreaterEqual(cut["beat_offset_ms"], -67)
                    self.assertLessEqual(cut["beat_offset_ms"], -33)
                    if idx > 0:
                        self.assertAlmostEqual(cut["start_sec"], cuts[idx - 1]["end_sec"], places=3)
                        if cut["source"] == "broll":
                            self.assertNotEqual(cuts[idx - 1]["source"], "broll")

                ffmpeg_str = " ".join(bundle.ffmpeg_command)
                self.assertIn("h264_nvenc", ffmpeg_str)
                self.assertIn("823:960:65:288", ffmpeg_str)
                self.assertIn("highpass=f=130", ffmpeg_str)
                self.assertIn("loudnorm=I=-14", ffmpeg_str)
                self.assertIn("+faststart", ffmpeg_str)
                self.assertNotIn("drawtext", ffmpeg_str)
                self.assertIsNotNone(bundle.shotstack_payload)

    def test_campaign_id_locks_disclosure_hashtags_and_tier_a_brand_ad(self):
        bundle = process_edit_video(
            EditVideoInput(
                raw_storage_path="raw/demo/clip-01.mp4",
                template_id="tpl-squad-festival",
                trend_id="trend-squad-01",
                campaign_id="camp-bt-2026",
                audio_tier="TIER_A_GLOBAL",
                luma_samples=[70, 78, 84],
                sharpness_var=130.0,
                mic_clip_ratio=0.10,
            )
        )
        resp = bundle.response
        self._assert_spec_response_shape(resp)
        self.assertEqual(resp["audio_tier"], "TIER_A_BRAND_AD")
        self.assertIs(resp["sidecar_json"]["disclosure_locked"], True)
        self.assertIn("#publicitate", resp["sidecar_json"]["hashtags"])
        self.assertIn("#ad", resp["sidecar_json"]["hashtags"])
        self.assertLessEqual(len(resp["sidecar_json"]["hashtags"]), 5)
        self.assertIn("crop=660:840:120:840", " ".join(bundle.ffmpeg_command))

        tier_b_organic = process_edit_video(
            EditVideoInput(
                raw_storage_path="raw/demo/clip-02.mp4",
                template_id="tpl-food",
                trend_id="trend-food-03",
                campaign_id=None,
                audio_tier="TIER_B_ORGANIC",
            )
        ).response
        self.assertEqual(tier_b_organic["audio_tier"], "TIER_B_ORGANIC")
        self.assertIs(tier_b_organic["sidecar_json"]["disclosure_locked"], False)

        tier_b_campaign = process_edit_video(
            EditVideoInput(
                raw_storage_path="raw/demo/clip-02.mp4",
                template_id="tpl-food",
                trend_id="trend-food-03",
                campaign_id="camp-food-01",
                audio_tier="TIER_B_ORGANIC",
            )
        ).response
        self.assertEqual(tier_b_campaign["audio_tier"], "TIER_A_BRAND_AD")
        self.assertIs(tier_b_campaign["sidecar_json"]["disclosure_locked"], True)
        self.assertIn("#publicitate", tier_b_campaign["sidecar_json"]["hashtags"])
        self.assertIn("#ad", tier_b_campaign["sidecar_json"]["hashtags"])

    def test_dark_and_blurry_clips_return_retake_required(self):
        for kwargs in (
            {"luma_samples": [5, 8, 12], "sharpness_var": 130.0},
            {"luma_samples": [70, 80, 90], "sharpness_var": 32.0},
        ):
            with self.subTest(kwargs=kwargs):
                bundle = process_edit_video(
                    EditVideoInput(
                        raw_storage_path="raw/demo/bad.mp4",
                        template_id="tpl-1",
                        trend_id="trend-squad-01",
                        **kwargs,
                    )
                )
                resp = bundle.response
                self._assert_spec_response_shape(resp)
                self.assertEqual(resp["status"], "RETAKE_REQUIRED")
                self.assertLess(resp["usability_score"], 40)
                self.assertEqual(resp["r2_mp4_url"], "")
                self.assertEqual(resp["render_plan"]["cuts"], [])

    def test_mock_safety_flag_returns_blocked_safety(self):
        bundle = process_edit_video(
            EditVideoInput(
                raw_storage_path="raw/demo/unsafe.mp4",
                template_id="tpl-1",
                trend_id="trend-squad-01",
                luma_samples=[70, 80, 90],
                sharpness_var=120.0,
                mock_safety_flag=True,
            )
        )
        resp = bundle.response
        self._assert_spec_response_shape(resp)
        self.assertEqual(resp["status"], "BLOCKED_SAFETY")
        self.assertIs(resp["pr_safety_flag"], True)
        self.assertEqual(resp["r2_mp4_url"], "")
        self.assertEqual(resp["render_plan"]["cuts"], [])

    def test_broll_selector_excludes_non_rights_cleared_clips(self):
        recipe = resolve_recipe("trend-squad-01")
        selected = select_rights_cleared_broll(recipe, limit=10)
        self.assertGreater(len(selected), 0)
        self.assertTrue(all(clip.is_rights_cleared for clip in selected))
        self.assertNotIn("crowd-costinesti-sunset.mp4", " ".join(c.r2_clip_url for c in selected))

        uncleared_only = (
            BrollClip("x", "Test", "sunset_warm", "drone_pan", "https://cdn.stagebuddy.ro/broll/no.mp4", 3.0, False),
        )
        self.assertEqual(select_rights_cleared_broll(recipe, vault=uncleared_only), ())

    def test_recut_vibe_reuses_raw_footage_under_12s_sla(self):
        original = process_edit_video(
            EditVideoInput(
                raw_storage_path="raw/demo/clip-01.mp4",
                template_id="tpl-squad",
                trend_id="trend-squad-01",
            )
        ).response
        recut = recut_vibe(
            raw_storage_path="raw/demo/clip-01.mp4",
            target_trend_id="trend-night-04",
            campaign_id="camp-night-01",
        ).response
        self._assert_spec_response_shape(recut)
        self.assertEqual(recut["status"], "READY")
        self.assertNotEqual(recut["job_id"], original["job_id"])
        self.assertEqual(recut["audio_tier"], "TIER_A_BRAND_AD")
        self.assertIs(recut["sidecar_json"]["disclosure_locked"], True)
        self.assertIn("#publicitate", recut["sidecar_json"]["hashtags"])
        self.assertIn("#ad", recut["sidecar_json"]["hashtags"])
        self.assertLess(recut["latency_ms"], 12_000)


class HttpAndAsgiEndpointTest(unittest.TestCase):
    def test_all_four_endpoints_via_stdlib_asgi(self):
        asgi = worker_app.StdlibASGIApp(environ={})

        status, health = _run_asgi(asgi, "GET", "/health")
        self.assertEqual(status, 200)
        self.assertEqual(health, {"ok": True, "service": "stagebuddy-ai-worker", "mode": "sandbox"})

        status, agent1_out = _run_asgi(asgi, "POST", "/v1/run-agent1", json.dumps({"dry_run": True}).encode())
        self.assertEqual(status, 200)
        self.assertEqual(
            set(agent1_out.keys()),
            {"playbook_version", "playbook_markdown", "templates", "candidates_scanned", "clusters_selected"},
        )
        self.assertGreater(len(agent1_out["templates"]), 0)

        edit_req = {
            "raw_storage_path": "raw/demo/clip-01.mp4",
            "template_id": "tpl-squad-festival",
            "trend_id": "trend-squad-01",
            "campaign_id": None,
            "audio_tier": "TIER_A_GLOBAL",
            "luma_samples": [64, 72, 85],
            "sharpness_var": 120.5,
            "mic_clip_ratio": 0.12,
            "mock_safety_flag": False,
        }
        status, edit_out = _run_asgi(asgi, "POST", "/v1/edit-video", json.dumps(edit_req).encode())
        self.assertEqual(status, 200)
        self.assertEqual(edit_out["status"], "READY")
        self.assertEqual(edit_out["render_plan"]["safe_box"], "823x960")
        self.assertEqual(edit_out["render_plan"]["lufs_target"], -14)

        recut_req = {
            "raw_storage_path": "raw/demo/clip-01.mp4",
            "target_trend_id": "trend-dance-02",
            "campaign_id": "camp-01",
        }
        status, recut_out = _run_asgi(asgi, "POST", "/v1/recut-vibe", json.dumps(recut_req).encode())
        self.assertEqual(status, 200)
        self.assertEqual(recut_out["status"], "READY")
        self.assertEqual(recut_out["audio_tier"], "TIER_A_BRAND_AD")
        self.assertIs(recut_out["sidecar_json"]["disclosure_locked"], True)

    def test_all_four_endpoints_over_real_local_http_server(self):
        server = worker_app.create_http_server("127.0.0.1", 0, environ={})
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with urlopen(f"http://127.0.0.1:{port}/health") as res:
                self.assertEqual(res.status, 200)
                self.assertEqual(json.loads(res.read().decode())["service"], "stagebuddy-ai-worker")

            for route, payload in (
                ("/v1/run-agent1", {}),
                (
                    "/v1/edit-video",
                    {
                        "raw_storage_path": "raw/demo/clip-01.mp4",
                        "template_id": "tpl-squad-festival",
                        "trend_id": "trend-squad-01",
                        "campaign_id": None,
                        "audio_tier": "TIER_A_GLOBAL",
                    },
                ),
                (
                    "/v1/recut-vibe",
                    {"raw_storage_path": "raw/demo/clip-01.mp4", "target_trend_id": "trend-night-04"},
                ),
            ):
                req = Request(
                    f"http://127.0.0.1:{port}{route}",
                    data=json.dumps(payload).encode("utf-8"),
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with urlopen(req) as res:
                    self.assertEqual(res.status, 200)
                    parsed = json.loads(res.read().decode())
                    self.assertIsInstance(parsed, dict)

            bad_req = Request(
                f"http://127.0.0.1:{port}/v1/edit-video",
                data=b'{"raw_storage_path": ""}',
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with self.assertRaises(HTTPError) as ctx:
                urlopen(bad_req)
            self.assertEqual(ctx.exception.code, 400)
        finally:
            server.shutdown()
            server.server_close()

    def test_error_codes_and_agent1_fallback_chain(self):
        self.assertEqual(worker_app.dispatch_request("GET", "/unknown")[0], 404)
        self.assertEqual(worker_app.dispatch_request("POST", "/health")[0], 405)
        self.assertEqual(worker_app.dispatch_request("POST", "/v1/edit-video", b"{not-json")[0], 400)
        self.assertEqual(
            worker_app.dispatch_request("POST", "/v1/edit-video", {"raw_storage_path": "a", "template_id": "t", "trend_id": "x", "audio_tier": "BAD"})[0],
            400,
        )
        self.assertEqual(
            worker_app.dispatch_request("POST", "/v1/run-agent1", {"max_candidates": 0})[0],
            400,
        )

        # Verify health mode reflects live credentials vs sandbox.
        self.assertEqual(worker_app.handle_health({})["mode"], "sandbox")
        self.assertEqual(worker_app.handle_health({"GEMINI_API_KEY": "test-key"})["mode"], "live")

        # Verify fallback to agent1.playbook.run_agent1 when agent1 lacks run_agent1,
        # and then to deterministic sandbox when both are unavailable.
        import types

        fake_playbook = types.ModuleType("agent1.playbook")
        fake_playbook.run_agent1 = lambda **kw: {  # type: ignore[attr-defined]
            "playbook_version": "v_playbook_fallback",
            "playbook_markdown": "# Playbook Fallback\n",
            "templates": [],
            "candidates_scanned": 1,
            "clusters_selected": 0,
        }
        fake_agent1 = types.ModuleType("agent1")
        with mock.patch.dict(sys.modules, {"agent1": fake_agent1, "agent1.playbook": fake_playbook}):
            status, body = worker_app.dispatch_request("POST", "/v1/run-agent1", {})
            self.assertEqual(status, 200)
            self.assertEqual(body["playbook_version"], "v_playbook_fallback")

        with mock.patch.dict(sys.modules, {"agent1": None, "agent1.playbook": None}):
            status, body = worker_app.dispatch_request("POST", "/v1/run-agent1", {})
            self.assertEqual(status, 200)
            self.assertIn("playbook_version", body)
            self.assertIn("templates", body)


class ModalAppConfigTest(unittest.TestCase):
    def test_modal_deployment_locks_keep_warm_and_l4_gpu(self):
        self.assertEqual(modal_app.APP_NAME, "stagebuddy-ai-worker")
        self.assertEqual(modal_app.GPU_TYPE, "L4")
        self.assertEqual(modal_app.KEEP_WARM, 1)
        self.assertEqual(modal_app.AGENT1_CRON, "0 */6 * * *")

        if not modal_app.MODAL_AVAILABLE:
            entry_cfg = modal_app.fastapi_entrypoint.modal_config
            render_cfg = modal_app.render_nvenc_clip.modal_config
            cron_cfg = modal_app.scheduled_agent1_scan.modal_config
            self.assertEqual(entry_cfg["gpu"], "L4")
            self.assertEqual(entry_cfg["keep_warm"], 1)
            self.assertEqual(render_cfg["gpu"], "L4")
            self.assertEqual(render_cfg["keep_warm"], 1)
            self.assertNotIn("gpu", cron_cfg)

        out = modal_app.render_nvenc_clip.local(
            {
                "raw_storage_path": "raw/demo/clip-01.mp4",
                "template_id": "tpl-squad",
                "trend_id": "trend-squad-01",
                "campaign_id": None,
                "audio_tier": "TIER_A_GLOBAL",
            }
        )
        self.assertEqual(out["status"], "READY")

        scan_out = modal_app.scheduled_agent1_scan.local()
        self.assertIn("playbook_version", scan_out)


if __name__ == "__main__":
    unittest.main()
