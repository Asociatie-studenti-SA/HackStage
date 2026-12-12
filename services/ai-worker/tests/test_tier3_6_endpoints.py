"""Offline unit tests for Tier 3-6 AI Worker HTTP routes & Modal CPU workers.

Run: python -m unittest discover -s services/ai-worker/tests -p "test_tier3_6_endpoints.py"
Zero network calls or external packages are required.
"""

from __future__ import annotations

import asyncio
import json
import sys
import threading
import unittest
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as worker_app  # noqa: E402
import modal_app  # noqa: E402


def _run_asgi(
    asgi_callable,
    method: str,
    path: str,
    body: bytes = b"",
    *,
    query_string: bytes = b"",
) -> tuple[int, dict]:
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

        scope = {
            "type": "http",
            "method": method,
            "path": path,
            "query_string": query_string,
            "headers": [],
        }
        await asgi_callable(scope, receive, send)
        status = sent[0]["status"]
        payload = json.loads(sent[1]["body"].decode("utf-8"))
        return status, payload

    return asyncio.run(_invoke())


def _sample_outbreak_payload(*, include_clearance: bool = False) -> dict:
    orders = []
    reports = []
    for idx in range(1, 51):
        order_id = f"ord-{idx:03d}"
        user_id = f"user-uuid-{idx:03d}"
        orders.append(
            {
                "order_id": order_id,
                "user_id": user_id,
                "vendor_id": "vendor-grill-01",
                "sku_ids": ["sku-chicken"] if idx <= 10 else ["sku-water"],
                "status": "QR_SCANNED_COMPLETED",
            }
        )
        if idx <= 5:
            reports.append(
                {
                    "report_id": f"rep-{idx:03d}",
                    "order_id": order_id,
                    "user_id": user_id,
                    "vendor_id": "vendor-grill-01",
                    "issue_code": "stomach_pain",
                    "sku_ids": ["sku-chicken"],
                    "symptom_tags": ["nausea"],
                    "notes": f"Reported by ion{idx}@example.com tel +4072211122{idx} @ion{idx}",
                    "reported_at_utc": f"2026-07-11T18:0{idx}:00Z",
                }
            )
    payload: dict = {
        "vendor_id": "vendor-grill-01",
        "vendor_name": "Grill Costinești",
        "orders": orders,
        "reports": reports,
        "sku_names": {"sku-chicken": "Crispy Chicken", "sku-water": "Still Water"},
        "ambient_temp_c": 26.0,
        "extra_pii_tokens": ["Ion Popescu"],
        "now_utc": "2026-07-11T19:00:00Z",
    }
    if include_clearance:
        payload["confirm_halt_actor_id"] = "ops-lead-01"
        payload["clearance_probe"] = {
            "inspector_id": "insp-ro-01",
            "probe_temp_c": 3.4,
            "photo_ref": "r2://probes/grill-01-probe.jpg",
        }
    return payload


def _sample_escrow_payload(
    *,
    entity_type: str = "INDIVIDUAL",
    detected_logos: list[str] | None = None,
    t48_caption: str = "Super seară la festival! #publicitate #ursuscostinesti",
    checkpoints: list[dict] | None = None,
) -> dict:
    base_caption = "Super seară la festival! #publicitate #ursuscostinesti"
    default_checkpoints = [
        {
            "checkpoint_hours": 0,
            "post_exists": True,
            "caption": base_caption,
            "hashtags": ["#publicitate", "#ursuscostinesti"],
            "native_disclosure_ok": True,
            "views": 20_000,
            "likes": 1_800,
        },
        {
            "checkpoint_hours": 24,
            "post_exists": True,
            "caption": base_caption,
            "hashtags": ["#publicitate", "#ursuscostinesti"],
            "native_disclosure_ok": True,
            "views": 50_000,
            "likes": 4_200,
        },
        {
            "checkpoint_hours": 48,
            "post_exists": True,
            "caption": t48_caption,
            "hashtags": ["#ursuscostinesti"] if "#publicitate" not in t48_caption else ["#publicitate", "#ursuscostinesti"],
            "native_disclosure_ok": True,
            "views": 80_000,
            "likes": 6_900,
        },
        {
            "checkpoint_hours": 72,
            "post_exists": True,
            "caption": base_caption,
            "hashtags": ["#publicitate", "#ursuscostinesti"],
            "native_disclosure_ok": True,
            "views": 100_000,
            "likes": 8_500,
        },
    ]
    return {
        "campaign": {
            "campaign_id": "camp-ursus-01",
            "brand_name": "Ursus",
            "platform": "tiktok",
            "sponsor_cui_vat": "RO12345678",
            "required_hashtags": ["#publicitate", "#ursuscostinesti"],
            "competitor_exclusions": ["Heineken", "Tuborg"],
            "is_alcohol_campaign": True,
            "payout_rate_eur_cents": 2000,
            "payout_per_views": 10_000,
        },
        "creator": {
            "creator_id": "creator-andrei-01",
            "handle": "@andrei.fest",
            "age_tier": "18_PLUS_VERIFIED",
            "followers": 45_000,
            "entity_type": entity_type,
            "payout_rail": "BT_IBAN",
        },
        "vision_input": {
            "deliverable_id": "deliv-001",
            "detected_logos": detected_logos or ["Ursus"],
            "ocr_texts": [],
            "transcript_text": "",
        },
        "checkpoints": checkpoints if checkpoints is not None else default_checkpoints,
        "audio_tier": "TIER_A_BRAND_AD",
        "now_utc": "2026-07-14T20:00:00Z",
    }


class Tier3To6HandlersTest(unittest.TestCase):
    def test_stage_drain_votes_handler_and_validation(self):
        entries = [
            {
                "entry_id": f"178371000{idx:02d}-0",
                "artist_id": "art-main",
                "ticket_id": f"tkt-{idx:03d}",
                "vote": 1 if idx <= 23 else -1,
                "event_epoch_sec": 1783710000.0 + idx,
                "user_id": f"u-{idx:03d}",
            }
            for idx in range(1, 26)
        ]
        # Add one late vote after artist ended past the 5s grace window.
        entries.append(
            {
                "entry_id": "17837101000-0",
                "artist_id": "art-ended",
                "ticket_id": "tkt-late",
                "vote": 1,
                "event_epoch_sec": 1783710100.0,
            }
        )
        out = worker_app.handle_stage_drain_votes(
            {
                "entries": entries,
                "artist_statuses": {
                    "art-main": "LIVE",
                    "art-ended": {"status": "ENDED", "ended_at_epoch_sec": 1783710050.0},
                },
                "now_utc": "2026-07-10T21:00:00Z",
            },
            environ={},
        )
        self.assertEqual(out["mode"], "sandbox")
        self.assertEqual(out["applied_count"], 25)
        self.assertEqual(out["rejected_count"], 1)
        self.assertEqual(out["rejected"][0]["reason"], "LIVE_SET_ENDED")

        tally = out["tallies"]["art-main"]
        self.assertEqual((tally["likes"], tally["dislikes"], tally["total_votes"]), (23, 2, 25))
        self.assertTrue(tally["quorum_met"])
        self.assertTrue(tally["bar_visible"])
        # 23/25 = 92.0%, right at the clamped ceiling.
        self.assertEqual(tally["clamped_like_pct"], 92.0)

        seeded = worker_app.handle_stage_drain_votes(
            {"seed_quorum_artist_id": "art-seed"}, environ={}
        )
        self.assertEqual(seeded["tallies"]["art-seed"]["total_votes"], 25)

        empty_out = worker_app.handle_stage_drain_votes({}, environ={})
        self.assertEqual(empty_out["drained_count"], 0)

        status, err = worker_app.dispatch_request(
            "POST", "/v1/stage/drain-votes", {"batch_size": 0}, environ={}
        )
        self.assertEqual(status, 400)
        self.assertEqual(err["error"], "VALIDATION_ERROR")

    def test_stage_weather_handler_and_query_params(self):
        weather = worker_app.handle_stage_weather({}, environ={})
        self.assertEqual(weather["mode"], "sandbox")
        self.assertAlmostEqual(weather["venue"]["lat"], 43.952, places=3)
        self.assertAlmostEqual(weather["venue"]["lng"], 28.638, places=3)
        self.assertEqual(weather["meteoalarm"]["level"], "NONE")
        self.assertGreater(len(weather["hourly"]), 0)

        status, storm_weather = worker_app.dispatch_request(
            "GET",
            "/v1/stage/weather?dry_run=true&sandbox_meteoalarm_level=ORANGE",
            environ={},
        )
        self.assertEqual(status, 200)
        self.assertEqual(storm_weather["meteoalarm"]["level"], "ORANGE")
        self.assertTrue(storm_weather["meteoalarm"]["storm_mode_recommended"])

        bad_status, bad_body = worker_app.dispatch_request(
            "GET", "/v1/stage/weather?sandbox_meteoalarm_level=INVALID", environ={}
        )
        self.assertEqual(bad_status, 400)
        self.assertEqual(bad_body["error"], "VALIDATION_ERROR")

    def test_ranks_schedule_handler_and_antifraud_routing(self):
        sandbox_out = worker_app.handle_ranks_schedule({}, environ={})
        self.assertEqual(sandbox_out["mode"], "sandbox")
        self.assertEqual(sandbox_out["total_clips"], 5)
        self.assertEqual(sandbox_out["approved_count"], 4)
        self.assertEqual(sandbox_out["quarantined_count"], 1)
        self.assertEqual(len(sandbox_out["clip_evaluations"]), 5)

        custom_out = worker_app.handle_ranks_schedule(
            {
                "now_utc": "2026-07-10T18:00:00Z",
                "clips": [
                    {
                        "clip_id": "clip-good",
                        "user_id": "u-1",
                        "handle": "@good",
                        "platform": "tiktok",
                        "views": 10000,
                        "likes": 1000,
                        "created_epoch_sec": 1783699200,
                        "published_at_utc": "2026-07-10T15:00:00Z",
                        "current_rank": 10,
                        "ticket_id": "tkt-1",
                        "tmk_pdqf_hash": "hash-1",
                        "hashtags": ["#stagebuddy"],
                    },
                    {
                        "clip_id": "clip-bot-spike",
                        "user_id": "u-2",
                        "handle": "@bot",
                        "platform": "tiktok",
                        "views": 100000,
                        "likes": 10,
                        "created_epoch_sec": 1783699200,
                        "published_at_utc": "2026-07-10T15:00:00Z",
                        "current_rank": 600,
                        "ticket_id": "tkt-2",
                        "tmk_pdqf_hash": "hash-2",
                        "hashtags": ["#stagebuddy"],
                    },
                ],
            },
            environ={},
        )
        self.assertEqual(custom_out["approved_count"], 1)
        self.assertEqual(custom_out["quarantined_count"], 1)
        self.assertEqual(custom_out["quarantined_clip_ids"], ["clip-bot-spike"])
        eval_by_id = {row["clip_id"]: row for row in custom_out["clip_evaluations"]}
        self.assertEqual(eval_by_id["clip-good"]["polling"]["tier"], "HOT")
        self.assertEqual(eval_by_id["clip-good"]["anti_fraud"]["status"], "APPROVED")
        self.assertEqual(
            eval_by_id["clip-bot-spike"]["anti_fraud"]["status"], "QUARANTINED_REVIEW"
        )

        bad_status, _ = worker_app.dispatch_request(
            "POST",
            "/v1/ranks/schedule",
            {
                "clips": [
                    {
                        "clip_id": "c1",
                        "user_id": "u1",
                        "handle": "@h",
                        "platform": "myspace",
                        "views": 1,
                        "likes": 1,
                        "created_epoch_sec": 1,
                    }
                ]
            },
            environ={},
        )
        self.assertEqual(bad_status, 400)

    def test_safety_detect_outbreak_handler_and_pii_stripping(self):
        out = worker_app.handle_safety_detect_outbreak(
            _sample_outbreak_payload(), environ={}
        )
        alert = out["alert"]
        brief = out["triage_brief"]
        self.assertIn(alert["severity"], ("AMBER", "RED"))
        self.assertEqual(alert["state"], "PENDING_OPS_CONFIRMATION")
        self.assertTrue(alert["ops_confirmation_required"])
        self.assertIn("sku-chicken", alert["suspected_sku_ids"])
        self.assertTrue(brief["pii_stripped"])
        self.assertEqual(brief["llm_provider"], "sandbox_deterministic")

        serialized = json.dumps(out, ensure_ascii=False)
        self.assertNotIn("ion1@example.com", serialized)
        self.assertNotIn("+40722111221", serialized)
        self.assertNotIn("Ion Popescu", serialized)
        self.assertNotIn("user-uuid-001", serialized)

        cleared = worker_app.handle_safety_detect_outbreak(
            _sample_outbreak_payload(include_clearance=True), environ={}
        )
        self.assertEqual(cleared["alert"]["state"], "CLEARED")
        self.assertFalse(cleared["alert"]["stall_halted"])

    def test_escrow_audit_handler_vision_checkpoints_and_art114(self):
        released = worker_app.handle_escrow_audit(
            _sample_escrow_payload(entity_type="INDIVIDUAL"), environ={}
        )
        self.assertEqual(released["escrow_status"], "RELEASED")
        self.assertTrue(released["payout_eligible"])
        self.assertTrue(released["t0_passed"])
        self.assertEqual(released["tax_breakdown"]["withholding_tax_rate_bps"], 1000)
        self.assertEqual(released["tax_breakdown"]["tax_law_reference"], "RO_FISCAL_CODE_ART_114_10PCT")

        pfa_released = worker_app.handle_escrow_audit(
            _sample_escrow_payload(entity_type="PFA"), environ={}
        )
        self.assertEqual(pfa_released["tax_breakdown"]["withholding_tax_bani"], 0)
        self.assertEqual(pfa_released["tax_breakdown"]["tax_law_reference"], "B2B_INVOICE_NO_WITHHOLDING")

        competitor_blocked = worker_app.handle_escrow_audit(
            _sample_escrow_payload(detected_logos=["Heineken"]), environ={}
        )
        self.assertEqual(competitor_blocked["escrow_status"], "BLOCKED_COMPLIANCE")
        self.assertFalse(competitor_blocked["payout_eligible"])
        self.assertIn("Heineken", competitor_blocked["vision_result"]["blocked_competitors"])

        frozen = worker_app.handle_escrow_audit(
            _sample_escrow_payload(t48_caption="Fără tag #ursuscostinesti"), environ={}
        )
        self.assertEqual(frozen["escrow_status"], "FROZEN_CHECKPOINT_FAILED")
        self.assertFalse(frozen["payout_eligible"])


class Tier3To6HttpAndAsgiTest(unittest.TestCase):
    def test_all_tier3_6_routes_via_stdlib_asgi(self):
        asgi = worker_app.StdlibASGIApp(environ={})

        status, drain_out = _run_asgi(
            asgi,
            "POST",
            "/v1/stage/drain-votes",
            json.dumps({"seed_quorum_artist_id": "art-live"}).encode(),
        )
        self.assertEqual(status, 200)
        self.assertEqual(drain_out["tallies"]["art-live"]["total_votes"], 25)

        status, weather_out = _run_asgi(
            asgi,
            "GET",
            "/v1/stage/weather",
            query_string=b"dry_run=true&sandbox_meteoalarm_level=RED",
        )
        self.assertEqual(status, 200)
        self.assertEqual(weather_out["meteoalarm"]["level"], "RED")
        self.assertTrue(weather_out["meteoalarm"]["storm_mode_recommended"])

        status, ranks_out = _run_asgi(asgi, "POST", "/v1/ranks/schedule", b"{}")
        self.assertEqual(status, 200)
        self.assertEqual(ranks_out["total_clips"], 5)

        status, safety_out = _run_asgi(
            asgi,
            "POST",
            "/v1/safety/detect-outbreak",
            json.dumps(_sample_outbreak_payload()).encode(),
        )
        self.assertEqual(status, 200)
        self.assertTrue(safety_out["triage_brief"]["pii_stripped"])

        status, escrow_out = _run_asgi(
            asgi,
            "POST",
            "/v1/escrow/audit",
            json.dumps(_sample_escrow_payload()).encode(),
        )
        self.assertEqual(status, 200)
        self.assertEqual(escrow_out["escrow_status"], "RELEASED")

    def test_all_tier3_6_routes_over_real_local_http_server(self):
        server = worker_app.create_http_server("127.0.0.1", 0, environ={})
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with urlopen(f"http://127.0.0.1:{port}/v1/stage/weather?dry_run=true") as res:
                self.assertEqual(res.status, 200)
                weather = json.loads(res.read().decode("utf-8"))
                self.assertEqual(weather["venue"]["slug"], "costinesti-beach")

            for route, payload in (
                ("/v1/stage/drain-votes", {"seed_quorum_artist_id": "art-http"}),
                ("/v1/ranks/schedule", {}),
                ("/v1/safety/detect-outbreak", _sample_outbreak_payload()),
                ("/v1/escrow/audit", _sample_escrow_payload()),
            ):
                req = Request(
                    f"http://127.0.0.1:{port}{route}",
                    data=json.dumps(payload).encode("utf-8"),
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with urlopen(req) as res:
                    self.assertEqual(res.status, 200)
                    parsed = json.loads(res.read().decode("utf-8"))
                    self.assertIsInstance(parsed, dict)

            bad_method = Request(
                f"http://127.0.0.1:{port}/v1/stage/weather",
                data=b"{}",
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with self.assertRaises(HTTPError) as ctx:
                urlopen(bad_method)
            self.assertEqual(ctx.exception.code, 405)

            bad_payload = Request(
                f"http://127.0.0.1:{port}/v1/escrow/audit",
                data=b'{"campaign": {}}',
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with self.assertRaises(HTTPError) as ctx2:
                urlopen(bad_payload)
            self.assertEqual(ctx2.exception.code, 400)
        finally:
            server.shutdown()
            server.server_close()

    def test_upstream_runtime_error_returns_json_502_without_url(self):
        original = worker_app.handle_escrow_audit

        def failing_handler(payload, *, environ=None):
            raise RuntimeError("transport failed for https://x.test/v1?key=secret-value")

        worker_app.handle_escrow_audit = failing_handler
        try:
            status, body = worker_app.dispatch_request(
                "POST", "/v1/escrow/audit", json.dumps(_sample_escrow_payload()).encode("utf-8")
            )
        finally:
            worker_app.handle_escrow_audit = original
        self.assertEqual(status, 502)
        self.assertEqual(body["error"], "UPSTREAM_ERROR")
        self.assertNotIn("secret-value", json.dumps(body))

    def test_http_server_rejects_bad_content_length(self):
        server = worker_app.create_http_server("127.0.0.1", 0, environ={})
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            req = Request(
                f"http://127.0.0.1:{port}/v1/ranks/schedule",
                data=b"{}",
                headers={"Content-Type": "application/json", "Content-Length": "abc"},
                method="POST",
            )
            with self.assertRaises(HTTPError) as ctx:
                urlopen(req)
            self.assertEqual(ctx.exception.code, 400)
        finally:
            server.shutdown()
            server.server_close()


class ModalTier3To6FunctionsTest(unittest.TestCase):
    def test_image_includes_tier3_6_packages_and_cpu_only_crons(self):
        image = modal_app.build_worker_image()
        if not modal_app.MODAL_AVAILABLE:
            self.assertIn("stage_worker", image.local_python_sources)
            self.assertIn("safety_escrow_worker", image.local_python_sources)

            for fn_name in (
                "scheduled_weather_poll",
                "scheduled_rank_sync",
                "run_outbreak_triage",
                "run_escrow_audit",
            ):
                self.assertIn(fn_name, modal_app.modal_app.functions)
                cfg = modal_app.modal_app.functions[fn_name].modal_config
                self.assertNotIn("gpu", cfg)

            self.assertEqual(
                modal_app.scheduled_weather_poll.modal_config["schedule"].expr,
                "*/15 * * * *",
            )
            self.assertEqual(
                modal_app.scheduled_rank_sync.modal_config["schedule"].expr,
                "*/10 * * * *",
            )

        self.assertEqual(modal_app.WEATHER_CRON, "*/15 * * * *")
        self.assertEqual(modal_app.RANK_SYNC_CRON, "*/10 * * * *")

        weather_out = modal_app.scheduled_weather_poll.local()
        self.assertEqual(weather_out["venue"]["slug"], "costinesti-beach")

        rank_out = modal_app.scheduled_rank_sync.local()
        self.assertEqual(rank_out["total_clips"], 5)
        self.assertEqual(rank_out["approved_count"], 4)

        outbreak_out = modal_app.run_outbreak_triage.local(_sample_outbreak_payload())
        self.assertTrue(outbreak_out["triage_brief"]["pii_stripped"])

        escrow_out = modal_app.run_escrow_audit.local(_sample_escrow_payload())
        self.assertEqual(escrow_out["escrow_status"], "RELEASED")


if __name__ == "__main__":
    unittest.main()
