"""Offline unit tests for StageBuddy Food Safety Outbreak Detector & Escrow Auditor (S31).

Run: python -m unittest discover -s services/ai-worker/tests -p "test_safety_escrow_worker.py"
Zero network calls or external packages are required.
"""

from __future__ import annotations

import json
import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from safety_escrow_worker import (  # noqa: E402
    ALERT_RECIPIENTS,
    ART_114_TAX_RATE_BPS,
    BASELINE_ILLNESS_RATE_HEATWAVE,
    BASELINE_ILLNESS_RATE_NORMAL,
    COMPLETED_ORDER_STATUS,
    FRIDGE_CLEARANCE_MAX_TEMP_C,
    BrandCampaignSpec,
    CreatorAuditProfile,
    CusumWindowObservation,
    EscrowAuditor,
    FoodOrderRecord,
    OutbreakDetector,
    PostCheckpointSnapshot,
    SafetyReportRecord,
    TriageBriefGenerator,
    VisionAuditInput,
    assert_no_pii,
    compute_art_114_tax,
    compute_disclosure_sha256,
    compute_views_payout_bani,
    dynamic_baseline_rate,
    evaluate_signal_a_binomial,
    evaluate_signal_b_cusum,
    evaluate_signal_c_fisher,
    ingest_safety_reports,
    strip_pii_from_text,
)

NOW = datetime(2026, 7, 11, 20, 0, tzinfo=timezone.utc)


def make_ursus_campaign(**overrides) -> BrandCampaignSpec:
    base = {
        "campaign_id": "camp-ursus-01",
        "brand_name": "Ursus",
        "platform": "tiktok",
        "sponsor_cui_vat": "RO12345678",
        "required_hashtags": ("#publicitate", "#ursuscostinesti"),
        "competitor_exclusions": ("Heineken", "Tuborg", "Timișoreana", "Ciuc"),
        "is_alcohol_campaign": True,
        "targets_minors": False,
        "payout_rate_eur_cents": 2000,
        "payout_per_views": 10_000,
        "require_native_paid_partnership": True,
    }
    base.update(overrides)
    return BrandCampaignSpec(**base)


def make_adult_creator(**overrides) -> CreatorAuditProfile:
    base = {
        "creator_id": "creator-andrei-01",
        "handle": "@andrei.fest",
        "age_tier": "18_PLUS_VERIFIED",
        "followers": 45_000,
        "entity_type": "INDIVIDUAL",
        "payout_rail": "BT_IBAN",
        "cna_116_acknowledged": False,
    }
    base.update(overrides)
    return CreatorAuditProfile(**base)


class OutbreakDetectorTest(unittest.TestCase):
    def test_anti_sabotage_ingestion_enforces_one_report_per_completed_order_and_distinct_users(self):
        orders = [
            FoodOrderRecord("ord-1", "user-1", "vendor-a", ("sku-chicken",), COMPLETED_ORDER_STATUS),
            FoodOrderRecord("ord-2", "user-1", "vendor-a", ("sku-chicken",), COMPLETED_ORDER_STATUS),
            FoodOrderRecord("ord-3", "user-2", "vendor-a", ("sku-chicken",), "PAYMENT_AUTHORIZED"),
            FoodOrderRecord("ord-4", "user-3", "vendor-a", ("sku-chicken",), COMPLETED_ORDER_STATUS),
            FoodOrderRecord("ord-5", "user-4", "vendor-a", ("sku-chicken",), COMPLETED_ORDER_STATUS),
        ]
        reports = [
            SafetyReportRecord("rep-1", "ord-1", "user-1", "vendor-a", "stomach_pain", reported_at_utc=NOW),
            # Duplicate report on same order_id must be rejected.
            SafetyReportRecord("rep-2", "ord-1", "user-1", "vendor-a", "nausea", reported_at_utc=NOW + timedelta(minutes=1)),
            # Same user buying a second order cannot inflate COUNT(DISTINCT user_id).
            SafetyReportRecord("rep-3", "ord-2", "user-1", "vendor-a", "stomach_pain", reported_at_utc=NOW + timedelta(minutes=2)),
            # Unredeemed order cannot submit a food-safety outbreak report.
            SafetyReportRecord("rep-4", "ord-3", "user-2", "vendor-a", "stomach_pain", reported_at_utc=NOW + timedelta(minutes=3)),
            # Non-biological complaint (long wait) must not count toward biological signal.
            SafetyReportRecord("rep-5", "ord-4", "user-3", "vendor-a", "long_wait", reported_at_utc=NOW + timedelta(minutes=4)),
            # Legitimate second distinct user report.
            SafetyReportRecord(
                "rep-6",
                "ord-5",
                "user-4",
                "vendor-a",
                "nausea",
                symptom_tags=("stomach_pain",),
                reported_at_utc=NOW + timedelta(minutes=5),
            ),
        ]

        result = ingest_safety_reports(orders, reports)
        self.assertEqual([r.report_id for r in result.accepted_reports], ["rep-1", "rep-6"])
        self.assertEqual(result.distinct_reporters_by_vendor["vendor-a"], 2)
        self.assertEqual(result.distinct_reporters_by_sku[("vendor-a", "sku-chicken")], 2)
        reasons = dict(result.rejected_reports)
        self.assertEqual(reasons["rep-2"], "DUPLICATE_ORDER_REPORT")
        self.assertEqual(reasons["rep-3"], "DUPLICATE_USER_VENDOR_REPORT")
        self.assertEqual(reasons["rep-4"], "ORDER_NOT_QR_COMPLETED")
        self.assertEqual(reasons["rep-5"], "NON_BIOLOGICAL_COMPLAINT")

    def test_signal_a_dynamic_binomial_adjusts_for_35c_heatwave(self):
        self.assertEqual(dynamic_baseline_rate(24.0), BASELINE_ILLNESS_RATE_NORMAL)
        self.assertEqual(dynamic_baseline_rate(35.0), BASELINE_ILLNESS_RATE_HEATWAVE)

        # At 0.5% normal baseline: 2/50 is NONE, 3/50 triggers AMBER, 4/50 triggers RED.
        res_normal_2 = evaluate_signal_a_binomial("v-1", 2, 50, ambient_temp_c=24.0)
        res_normal_3 = evaluate_signal_a_binomial("v-1", 3, 50, ambient_temp_c=24.0)
        res_normal_4 = evaluate_signal_a_binomial("v-1", 4, 50, ambient_temp_c=24.0)
        self.assertEqual(res_normal_2.severity, "NONE")
        self.assertEqual(res_normal_3.severity, "AMBER")
        self.assertEqual(res_normal_4.severity, "RED")
        self.assertFalse(res_normal_3.heatwave_adjusted)

        # At >=35C heatwave (1.0% baseline): 3/50 avoids false positive, 4/50 AMBER, 5/50 RED.
        res_heat_3 = evaluate_signal_a_binomial("v-1", 3, 50, ambient_temp_c=36.0)
        res_heat_4 = evaluate_signal_a_binomial("v-1", 4, 50, ambient_temp_c=36.0)
        res_heat_5 = evaluate_signal_a_binomial("v-1", 5, 50, ambient_temp_c=36.0)
        self.assertTrue(res_heat_3.heatwave_adjusted)
        self.assertEqual(res_heat_3.severity, "NONE")
        self.assertEqual(res_heat_4.severity, "AMBER")
        self.assertEqual(res_heat_5.severity, "RED")

        # High-volume stall: 3 cases out of 1000 orders (0.3% < 0.5%) must not false-alarm.
        res_high_vol = evaluate_signal_a_binomial("v-big", 3, 1000, ambient_temp_c=24.0)
        self.assertEqual(res_high_vol.severity, "NONE")

    def test_signal_b_poisson_cusum_catches_slow_burn_fridge_and_decays_isolated_noise(self):
        # Failing fridge: 1-2 cases per hour across 5 hours at 40 orders/hour.
        slow_burn = [
            CusumWindowObservation("h1", orders_count=40, cases_count=1),
            CusumWindowObservation("h2", orders_count=40, cases_count=1),
            CusumWindowObservation("h3", orders_count=40, cases_count=2),
            CusumWindowObservation("h4", orders_count=40, cases_count=1),
            CusumWindowObservation("h5", orders_count=40, cases_count=2),
        ]
        # Notice each individual hour would NOT trip Signal A Binomial (1/40 or 2/40 < min 3).
        cusum_slow = evaluate_signal_b_cusum("v-fridge", slow_burn, ambient_temp_c=22.0)
        self.assertEqual(cusum_slow.severity, "RED")
        self.assertGreaterEqual(cusum_slow.max_cusum, 4.5)

        # Isolated single case followed by normal zero-case hours decays back to zero.
        sporadic = [
            CusumWindowObservation("h1", orders_count=40, cases_count=1),
            CusumWindowObservation("h2", orders_count=40, cases_count=0),
            CusumWindowObservation("h3", orders_count=40, cases_count=0),
            CusumWindowObservation("h4", orders_count=40, cases_count=0),
        ]
        cusum_ok = evaluate_signal_b_cusum("v-clean", sporadic, ambient_temp_c=22.0)
        self.assertEqual(cusum_ok.severity, "NONE")
        self.assertEqual(cusum_ok.final_cusum, 0.0)

    def test_signal_c_fisher_pinpoints_contaminated_sku_and_clears_drink_stand(self):
        # Contaminated SKU: Crispy Chicken & Mayo (18/150 vs 2/441 -> RR ~ 26.48).
        chicken = evaluate_signal_c_fisher(
            vendor_id="v-chicken",
            sku_id="sku-crispy-chicken-mayo",
            sku_name="Crispy Chicken & Mayo",
            exposed_ill=18,
            exposed_well=132,
            unexposed_ill=2,
            unexposed_well=439,
        )
        self.assertTrue(chicken.implicated)
        self.assertEqual(chicken.severity, "RED")
        self.assertAlmostEqual(chicken.relative_risk, 26.46, delta=0.1)
        self.assertLess(chicken.p_value, 1e-8)

        # Innocent high-traffic drink stand: 2,005 customers, 5 happened to also get ill elsewhere.
        drinks = evaluate_signal_c_fisher(
            vendor_id="v-drinks",
            sku_id="sku-water-05",
            sku_name="Mineral Water 0.5L",
            exposed_ill=5,
            exposed_well=2000,
            unexposed_ill=15,
            unexposed_well=2000,
        )
        self.assertFalse(drinks.implicated)
        self.assertEqual(drinks.severity, "NONE")
        self.assertLess(drinks.relative_risk, 1.0)

    def test_end_to_end_detector_ops_confirmation_and_4c_probe_clearance(self):
        orders: list[FoodOrderRecord] = []
        reports: list[SafetyReportRecord] = []
        # 60 completed orders at chicken stall: 50 bought chicken+fries, 10 bought soda only.
        # Plus 120 orders at innocent drink stand.
        for i in range(50):
            uid = f"u-ch-{i}"
            oid = f"o-ch-{i}"
            orders.append(FoodOrderRecord(oid, uid, "v-grill", ("sku-chicken", "sku-fries")))
            if i < 6:
                reports.append(
                    SafetyReportRecord(
                        f"r-ch-{i}",
                        oid,
                        uid,
                        "v-grill",
                        "stomach_pain",
                        symptom_tags=("nausea", "cramps"),
                        reported_at_utc=NOW + timedelta(minutes=i),
                    )
                )
        for i in range(10):
            orders.append(FoodOrderRecord(f"o-gr-soda-{i}", f"u-gs-{i}", "v-grill", ("sku-soda",)))
        for i in range(120):
            orders.append(FoodOrderRecord(f"o-dr-{i}", f"u-dr-{i}", "v-drinks", ("sku-water",)))

        detector = OutbreakDetector()
        alert = detector.evaluate_vendor(
            "v-grill",
            "Nibiru Crispy Grill",
            orders,
            reports,
            sku_names={"sku-chicken": "Crispy Chicken & Mayo", "sku-fries": "Fries", "sku-soda": "Soda"},
            now=NOW,
        )
        self.assertEqual(alert.severity, "RED")
        self.assertEqual(alert.state, "PENDING_OPS_CONFIRMATION")
        self.assertTrue(alert.ops_confirmation_required)
        self.assertFalse(alert.stall_halted)
        self.assertEqual(alert.recipients, ALERT_RECIPIENTS)
        self.assertIn("sku-chicken", alert.suspected_sku_ids)
        self.assertNotIn("sku-soda", alert.suspected_sku_ids)

        # Innocent drink stand evaluated against same cohort stays NONE.
        drink_alert = detector.evaluate_vendor("v-drinks", "Beach Hydration Bar", orders, reports, now=NOW)
        self.assertEqual(drink_alert.severity, "NONE")
        self.assertEqual(drink_alert.state, "NO_ALERT")
        self.assertFalse(drink_alert.stall_halted)

        # 1-tap Ops confirmation halts the stall.
        halted = detector.confirm_stall_halt(alert, "ops-lead-elena", confirmed_at=NOW + timedelta(minutes=5))
        self.assertEqual(halted.state, "HALTED_PENDING_PROBE")
        self.assertTrue(halted.stall_halted)
        self.assertFalse(halted.ops_confirmation_required)

        # Fridge probe > 4.0C must NOT clear the stall.
        failed_probe = detector.submit_fridge_probe_clearance(
            halted,
            "inspector-mihai",
            probe_temp_c=6.4,
            photo_ref="r2://probes/grill-fail.jpg",
            measured_at=NOW + timedelta(minutes=15),
        )
        self.assertEqual(failed_probe.state, "HALTED_PENDING_PROBE")
        self.assertTrue(failed_probe.stall_halted)
        self.assertIn("PROBE_TEMP_ABOVE_4C", failed_probe.last_probe_rejection_reason or "")

        # Timestamped probe <= 4.0C clears the stall.
        cleared = detector.submit_fridge_probe_clearance(
            failed_probe,
            "inspector-mihai",
            probe_temp_c=FRIDGE_CLEARANCE_MAX_TEMP_C - 0.6,
            photo_ref="r2://probes/grill-pass.jpg",
            measured_at=NOW + timedelta(minutes=25),
        )
        self.assertEqual(cleared.state, "CLEARED")
        self.assertFalse(cleared.stall_halted)
        self.assertEqual(cleared.clearance_probe_temp_c, 3.4)


class TriageBriefTest(unittest.TestCase):
    def test_triage_brief_strips_all_pii_before_gemini_and_enforces_gates(self):
        orders = [
            FoodOrderRecord(f"ord-{i}", f"user-secret-{i}", "v-grill", ("sku-chicken",))
            for i in range(50)
        ]
        pii_reports = [
            SafetyReportRecord(
                report_id="rep-pii-1",
                order_id="ord-0",
                user_id="user-secret-0",
                vendor_id="v-grill",
                issue_code="stomach_pain ion.popescu@gmail.com +40722123456 CNP 1990101123456",
                symptom_tags=("nausea", "@ionpopescu"),
                onset_bucket="1-3h RO49AAAA1B31007593840000 192.168.1.44 TKT-998877",
                gdpr_art9_consent=True,
                photo_url="r2://evidence/photo-1.jpg",
                photo_exif_stripped=True,
                reported_at_utc=NOW,
            ),
            SafetyReportRecord("rep-2", "ord-1", "user-secret-1", "v-grill", "stomach_pain", reported_at_utc=NOW),
            SafetyReportRecord("rep-3", "ord-2", "user-secret-2", "v-grill", "nausea", reported_at_utc=NOW),
            SafetyReportRecord("rep-4", "ord-3", "user-secret-3", "v-grill", "cramps", reported_at_utc=NOW),
        ]

        detector = OutbreakDetector()
        alert = detector.evaluate_vendor(
            "v-grill",
            "Grill Costinești",
            orders,
            pii_reports,
            sku_names={"sku-chicken": "Crispy Chicken & Mayo"},
            now=NOW,
        )

        captured_requests = []

        def fake_gemini_transport(req):
            captured_requests.append(req)
            body_text = req.body.decode("utf-8")
            assert_no_pii(body_text, extra_pii_tokens=("Ion Popescu", "user-secret-0"))
            return {
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {
                                    "text": (
                                        "4 distinct completed-order patrons reported acute GI symptoms "
                                        "linked to Crispy Chicken & Mayo. Hold sales pending Ops confirm."
                                    )
                                }
                            ]
                        }
                    }
                ]
            }

        gen = TriageBriefGenerator(gemini_api_key="test-gemini-key", transport=fake_gemini_transport)
        brief = gen.generate_brief(
            alert,
            pii_reports,
            sku_names={"sku-chicken": "Crispy Chicken & Mayo"},
            extra_pii_tokens=("Ion Popescu",),
            now=NOW,
        )

        self.assertEqual(len(captured_requests), 1)
        self.assertNotIn("key=", captured_requests[0].url)
        self.assertEqual(captured_requests[0].headers.get("x-goog-api-key"), "test-gemini-key")
        sent_payload = captured_requests[0].body.decode("utf-8")
        for leaked in (
            "ion.popescu@gmail.com",
            "+40722123456",
            "1990101123456",
            "RO49AAAA1B31007593840000",
            "192.168.1.44",
            "@ionpopescu",
            "TKT-998877",
            "user-secret-0",
            "Ion Popescu",
        ):
            self.assertNotIn(leaked, sent_payload)
            self.assertNotIn(leaked, brief.summary_en)
            self.assertNotIn(leaked, brief.summary_ro)

        self.assertTrue(brief.pii_stripped)
        self.assertTrue(brief.ops_confirmation_required)
        self.assertFalse(brief.stall_halted)
        self.assertTrue(brief.requires_fridge_probe_le_4c)
        self.assertEqual(brief.fridge_clearance_max_temp_c, 4.0)
        self.assertEqual(brief.recipients, ALERT_RECIPIENTS)
        self.assertTrue(all(r.anon_ref.startswith("anon_") for r in brief.sanitized_reports))

    def test_triage_brief_offline_sandbox_fallback_when_no_api_key(self):
        orders = [FoodOrderRecord(f"o-{i}", f"u-{i}", "v-1", ("sku-1",)) for i in range(50)]
        reports = [
            SafetyReportRecord(f"r-{i}", f"o-{i}", f"u-{i}", "v-1", "stomach_pain", reported_at_utc=NOW)
            for i in range(4)
        ]
        alert = OutbreakDetector().evaluate_vendor("v-1", "Stand Test", orders, reports, now=NOW)
        brief = TriageBriefGenerator(gemini_api_key="").generate_brief(alert, reports, now=NOW)
        self.assertEqual(brief.llm_provider, "sandbox_deterministic")
        self.assertIn("4.0°C", brief.summary_en)
        self.assertIn("4.0°C", brief.summary_ro)
        self.assertEqual(strip_pii_from_text("Contact test@example.com"), "Contact [REDACTED_EMAIL]")


class EscrowAuditorTest(unittest.TestCase):
    def test_blocks_rival_competitor_logos_via_sandbox_and_gemini_vision(self):
        campaign = make_ursus_campaign()
        creator = make_adult_creator()
        t0 = PostCheckpointSnapshot(
            checkpoint_hours=0,
            post_exists=True,
            caption="Vibe la mare! #publicitate #ursuscostinesti",
            hashtags=("#publicitate", "#ursuscostinesti"),
            native_disclosure_ok=True,
            views=25_000,
        )

        auditor = EscrowAuditor(gemini_api_key="")
        res_logo = auditor.audit_deliverable(
            campaign,
            creator,
            VisionAuditInput(
                deliverable_id="deliv-1",
                detected_logos=("Heineken", "StageBuddy"),
            ),
            [t0],
            now=NOW,
        )
        self.assertEqual(res_logo.escrow_status, "BLOCKED_COMPLIANCE")
        self.assertFalse(res_logo.payout_eligible)
        self.assertIn("Heineken", res_logo.vision_result.blocked_competitors)
        self.assertIn("COMPETITOR_LOGO_DETECTED:Heineken", res_logo.failure_reasons)

        # Also test Gemini Vision transport detecting a rival logo from frame image_urls.
        def fake_vision_transport(_req):
            return {
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {"text": json.dumps({"detected_logos": ["Timișoreana"], "ocr_texts": []})}
                            ]
                        }
                    }
                ]
            }

        remote_auditor = EscrowAuditor(gemini_api_key="fake-key", transport=fake_vision_transport)
        res_remote = remote_auditor.audit_deliverable(
            campaign,
            creator,
            VisionAuditInput(deliverable_id="deliv-2", image_urls=("https://cdn.stagebuddy.ro/f1.jpg",)),
            [t0],
            now=NOW,
        )
        self.assertEqual(res_remote.escrow_status, "BLOCKED_COMPLIANCE")
        self.assertIn("Timișoreana", res_remote.vision_result.blocked_competitors)

    def test_blocks_unsubstantiated_greenwashing_and_allows_substantiated(self):
        campaign = make_ursus_campaign(is_alcohol_campaign=False, brand_name="Lidl", competitor_exclusions=("Kaufland",))
        creator = make_adult_creator()
        bad_t0 = PostCheckpointSnapshot(
            checkpoint_hours=0,
            post_exists=True,
            caption="Festival 100% eco și prietenos cu mediul! #publicitate #ursuscostinesti",
            hashtags=("#publicitate", "#ursuscostinesti"),
            native_disclosure_ok=True,
        )
        auditor = EscrowAuditor(gemini_api_key="")
        blocked = auditor.audit_deliverable(
            campaign,
            creator,
            VisionAuditInput(deliverable_id="deliv-gw-1"),
            [bad_t0],
            now=NOW,
        )
        self.assertEqual(blocked.escrow_status, "BLOCKED_COMPLIANCE")
        self.assertFalse(blocked.payout_eligible)
        self.assertTrue(any("GREENWASHING_OUG_18_2026" in r for r in blocked.failure_reasons))

        # When officially substantiated, same claim is permitted.
        allowed = auditor.audit_deliverable(
            campaign,
            creator,
            VisionAuditInput(deliverable_id="deliv-gw-2"),
            [bad_t0],
            green_claim_substantiated=True,
            now=NOW,
        )
        self.assertEqual(allowed.escrow_status, "LOCKED_IN_PROGRESS")
        self.assertTrue(allowed.t0_passed)

    def test_blocks_missing_publicitate_at_t24_t48_t72_and_hash_drift(self):
        campaign = make_ursus_campaign()
        creator = make_adult_creator()
        valid_caption = "Apus la Costinești cu Ursus #publicitate #ursuscostinesti"
        valid_tags = ("#publicitate", "#ursuscostinesti")

        for fail_hour in (24, 48, 72):
            snaps = []
            for h in (0, 24, 48, 72):
                if h == fail_hour:
                    snaps.append(
                        PostCheckpointSnapshot(
                            checkpoint_hours=h,
                            post_exists=True,
                            caption="Apus la Costinești cu Ursus #ursuscostinesti",
                            hashtags=("#ursuscostinesti",),
                            native_disclosure_ok=True,
                            views=40_000,
                        )
                    )
                else:
                    snaps.append(
                        PostCheckpointSnapshot(
                            checkpoint_hours=h,
                            post_exists=True,
                            caption=valid_caption,
                            hashtags=valid_tags,
                            native_disclosure_ok=True,
                            views=40_000,
                        )
                    )
            res = EscrowAuditor(gemini_api_key="").audit_deliverable(
                campaign,
                creator,
                VisionAuditInput(deliverable_id=f"deliv-fail-t{fail_hour}"),
                snaps,
                now=NOW,
            )
            self.assertEqual(res.escrow_status, "FROZEN_CHECKPOINT_FAILED")
            self.assertFalse(res.payout_eligible)
            self.assertIsNone(res.tax_breakdown)
            self.assertIn(f"MISSING_PUBLICITATE_AT_T{fail_hour}", res.failure_reasons)
            self.assertIn(f"DISCLOSURE_SHA256_DRIFT_AT_T{fail_hour}", res.failure_reasons)

    def test_releases_escrow_after_t72_sha256_persistence_and_computes_art_114_tax(self):
        campaign = make_ursus_campaign(payout_rate_eur_cents=2000, payout_per_views=10_000)
        creator = make_adult_creator(entity_type="INDIVIDUAL", payout_rail="BT_IBAN")
        caption = "Apus la Costinești cu Ursus #publicitate #ursuscostinesti"
        tags = ("#publicitate", "#ursuscostinesti")

        snaps = [
            PostCheckpointSnapshot(h, True, caption, tags, True, views=50_000)
            for h in (0, 24, 48, 72)
        ]
        res = EscrowAuditor(gemini_api_key="").audit_deliverable(
            campaign,
            creator,
            VisionAuditInput(deliverable_id="deliv-ok-1", detected_logos=("Ursus",)),
            snaps,
            eur_to_ron_rate_bps=50_000,  # 5.00 RON / EUR for exact round numbers
            now=NOW,
        )
        self.assertEqual(res.escrow_status, "RELEASED")
        self.assertTrue(res.payout_eligible)
        self.assertTrue(res.t0_passed)
        self.assertEqual(len(res.checkpoints), 4)
        self.assertTrue(all(cp.hash_matches_baseline and cp.passed for cp in res.checkpoints))
        expected_sha = compute_disclosure_sha256("deliv-ok-1", "tiktok", caption, tags, True)
        self.assertEqual(res.baseline_sha256, expected_sha)

        # 50,000 views * 20 EUR / 10,000 views = 100 EUR = 500 RON = 50,000 bani gross.
        # Art. 114 10% withholding = 5,000 bani (50 RON), net = 45,000 bani (450 RON).
        assert res.tax_breakdown is not None
        self.assertEqual(res.tax_breakdown.gross_bani, 50_000)
        self.assertEqual(res.tax_breakdown.withholding_tax_rate_bps, ART_114_TAX_RATE_BPS)
        self.assertEqual(res.tax_breakdown.withholding_tax_bani, 5_000)
        self.assertEqual(res.tax_breakdown.net_payout_bani, 45_000)
        self.assertEqual(res.tax_breakdown.platform_fee_bani, 0)

    def test_art_114_tax_modes_and_dsa_audio_cna_compliance_gates(self):
        # Individual cash vs PFA/SRL B2B vs VIP_PERKS vs WRISTBAND_POCKET
        ind_bank = compute_art_114_tax(10_005, "INDIVIDUAL", "BT_IBAN")
        self.assertEqual(ind_bank.withholding_tax_bani, 1_001)
        self.assertEqual(ind_bank.net_payout_bani, 9_004)

        ind_wristband = compute_art_114_tax(20_000, "INDIVIDUAL", "WRISTBAND_POCKET")
        self.assertEqual(ind_wristband.platform_fee_bani, 0)
        self.assertEqual(ind_wristband.withholding_tax_bani, 2_000)
        self.assertEqual(ind_wristband.net_payout_bani, 18_000)

        pfa = compute_art_114_tax(20_000, "PFA", "BT_IBAN")
        self.assertEqual(pfa.withholding_tax_bani, 0)
        self.assertEqual(pfa.net_payout_bani, 20_000)
        self.assertEqual(pfa.settlement_mode, "B2B_INVOICE")

        srl = compute_art_114_tax(20_000, "SRL", "STRIPE_CONNECT_EXPRESS")
        self.assertEqual(srl.withholding_tax_bani, 0)
        self.assertEqual(srl.net_payout_bani, 20_000)

        perks = compute_art_114_tax(20_000, "INDIVIDUAL", "VIP_PERKS")
        self.assertEqual(perks.withholding_tax_bani, 0)
        self.assertEqual(perks.platform_fee_bani, 0)

        self.assertEqual(compute_views_payout_bani(10_000, 2000, eur_to_ron_rate_bps=50_000), 10_000)

        # Minor / unverified creator blocked by DSA Art. 28 + Legea 148/2000, plus unlicensed audio & CNA 116/2026
        minor = make_adult_creator(age_tier="MINOR_OR_UNVERIFIED", followers=150_000, cna_116_acknowledged=False)
        t0 = PostCheckpointSnapshot(0, True, "#publicitate #ursuscostinesti", ("#publicitate", "#ursuscostinesti"), True)
        blocked = EscrowAuditor(gemini_api_key="").audit_deliverable(
            make_ursus_campaign(),
            minor,
            VisionAuditInput(deliverable_id="deliv-minor"),
            [t0],
            audio_tier="TIER_A_GLOBAL",
            now=NOW,
        )
        self.assertEqual(blocked.escrow_status, "BLOCKED_COMPLIANCE")
        self.assertTrue(blocked.cna_116_notice_required)
        self.assertIn("BLOCKED_DSA_ART_28_AGE_TIER_NOT_18_PLUS", blocked.failure_reasons)
        self.assertIn("BLOCKED_LEGEA_148_2000_ALCOHOL_UNDER_18", blocked.failure_reasons)
        self.assertIn("BLOCKED_UNLICENSED_AD_AUDIO_TIER:TIER_A_GLOBAL", blocked.failure_reasons)
        self.assertIn("MISSING_CNA_116_2026_CREATOR_NOTICE_ACK", blocked.failure_reasons)


if __name__ == "__main__":
    unittest.main()
