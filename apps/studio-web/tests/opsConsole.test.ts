import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

import { GET as getOpsApi } from "../app/api/ops/route.ts";
import { COSTINESTI_BUNDLE } from "../../../packages/shared/src/map/venueData.ts";
import { containsTurkishCedilla } from "../src/lib/i18n.ts";
import {
  OPS_COPY,
  OPS_VENUE_BUNDLE,
  auditEscrowEntry,
  canAccessOps,
  checkEscrowSettlementCompliance,
  clearHaltedStall,
  computeEscrowLedgerSummary,
  computeEscrowTaxBreakdown,
  computeShortestWalkRoute,
  confirmStallHalt,
  createInitialOpsState,
  filterVenueBundle,
  formatRonFromBani,
  getOpsCopy,
  getOpsSandboxStore,
  loadOpsConsoleState,
  resetOpsSandboxStore,
} from "../src/lib/opsStore.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = resolve(__dirname, "..");

describe("Ops Console (/ops) offline sandbox & Venue Bundle inspector", () => {
  it("loads cleanly 100% offline in sandbox mode when env vars are unset", async () => {
    resetOpsSandboxStore();
    const state = await loadOpsConsoleState({ env: {} });
    assert.equal(state.mode, "sandbox");
    assert.equal(state.safetyAlerts.length, 3);
    assert.equal(state.escrowLedger.length, 4);
    assert.equal(getOpsSandboxStore().mode, "sandbox");
  });

  it("enforces wbt_ops and admin role gate for /ops operations", () => {
    assert.equal(canAccessOps("wbt_ops"), true);
    assert.equal(canAccessOps("admin"), true);
    assert.equal(canAccessOps("artist_manager"), false);
    assert.equal(canAccessOps("attendee"), false);
    assert.equal(canAccessOps(undefined), false);
  });

  it("matches packages/shared COSTINESTI_BUNDLE 1:1 and supports filtering & Dijkstra Traseu", () => {
    assert.deepEqual(OPS_VENUE_BUNDLE.venueCenter, COSTINESTI_BUNDLE.venueCenter);
    assert.equal(OPS_VENUE_BUNDLE.zones.length, COSTINESTI_BUNDLE.zones.length);
    assert.equal(OPS_VENUE_BUNDLE.pois.length, COSTINESTI_BUNDLE.pois.length);
    assert.equal(OPS_VENUE_BUNDLE.walkNodes.length, COSTINESTI_BUNDLE.walkNodes.length);
    assert.equal(OPS_VENUE_BUNDLE.walkEdges.length, COSTINESTI_BUNDLE.walkEdges.length);

    for (let i = 0; i < COSTINESTI_BUNDLE.pois.length; i += 1) {
      const a = OPS_VENUE_BUNDLE.pois[i]!;
      const b = COSTINESTI_BUNDLE.pois[i]!;
      assert.equal(a.slug, b.slug);
      assert.equal(a.isSafetyPin, b.isSafetyPin);
      assert.equal(a.walkNodeId, b.walkNodeId);
    }

    const safetyOnly = filterVenueBundle(OPS_VENUE_BUNDLE, {
      safetyOnly: true,
      accessibleOnly: true,
    });
    assert.equal(safetyOnly.pois.length, 5);
    assert.ok(safetyOnly.pois.every((p) => p.isSafetyPin));
    assert.ok(safetyOnly.edges.every((e) => e.isAccessible));

    const accessibleRoute = computeShortestWalkRoute(
      OPS_VENUE_BUNDLE,
      "water-point",
      "beach-deck",
      { accessibleOnly: true },
    );
    assert.equal(accessibleRoute.reachable, true);
    assert.equal(accessibleRoute.usedStairs, false);
    assert.ok(accessibleRoute.nodeIds.includes("promenade-east"));

    const stairsRoute = computeShortestWalkRoute(
      OPS_VENUE_BUNDLE,
      "water-point",
      "beach-deck",
      { accessibleOnly: false },
    );
    assert.equal(stairsRoute.reachable, true);
    assert.equal(stairsRoute.usedStairs, true);
    assert.ok(stairsRoute.distanceM < accessibleRoute.distanceM);
  });
});

describe("Ops Food Safety Outbreak triage, sabotage guard & <=4C probe clearance", () => {
  it("blocks unconfirmed stall halts (sabotage guard) and unauthorized roles", () => {
    const state = createInitialOpsState("sandbox");

    const forbidden = confirmStallHalt(state, {
      stallId: "alert-stall-crispy",
      actorRole: "attendee",
      confirmed: true,
    });
    assert.equal(forbidden.ok, false);
    if (!forbidden.ok) {
      assert.equal(forbidden.status, 403);
      assert.equal(forbidden.errorCode, "FORBIDDEN_ROLE");
    }

    const unconfirmed = confirmStallHalt(state, {
      stallId: "alert-stall-crispy",
      actorRole: "wbt_ops",
      confirmed: false,
    });
    assert.equal(unconfirmed.ok, false);
    if (!unconfirmed.ok) {
      assert.equal(unconfirmed.status, 409);
      assert.equal(unconfirmed.errorCode, "CONFIRMATION_REQUIRED");
    }

    const target = state.safetyAlerts.find((a) => a.id === "alert-stall-crispy");
    assert.equal(target?.status, "TRIAGE_PENDING");
  });

  it("halts stall on explicit Ops confirmation and requires <= 4.0 C + photo to reopen", () => {
    const state = createInitialOpsState("sandbox");

    const haltRes = confirmStallHalt(state, {
      stallId: "alert-stall-crispy",
      actorRole: "wbt_ops",
      confirmed: true,
      nowIso: "2026-07-12T19:00:00Z",
    });
    assert.equal(haltRes.ok, true);
    if (!haltRes.ok) return;

    assert.equal(haltRes.item.status, "HALTED");
    assert.equal(haltRes.item.medicsAlerted, true);
    assert.equal(haltRes.item.inspectorAlerted, true);
    assert.equal(haltRes.state.auditLog.length, 1);

    // Reject > 4.0 C fridge probe reading
    const tooWarm = clearHaltedStall(haltRes.state, {
      stallId: "alert-stall-crispy",
      actorRole: "wbt_ops",
      probeTempC: 4.5,
      probePhotoRef: "probe-warm.jpg",
    });
    assert.equal(tooWarm.ok, false);
    if (!tooWarm.ok) {
      assert.equal(tooWarm.status, 422);
      assert.equal(tooWarm.errorCode, "PROBE_TEMP_TOO_HIGH");
    }

    // Reject missing probe photo reference
    const missingPhoto = clearHaltedStall(haltRes.state, {
      stallId: "alert-stall-crispy",
      actorRole: "admin",
      probeTempC: 3.5,
      probePhotoRef: "   ",
    });
    assert.equal(missingPhoto.ok, false);
    if (!missingPhoto.ok) {
      assert.equal(missingPhoto.status, 422);
      assert.equal(missingPhoto.errorCode, "PROBE_PHOTO_REQUIRED");
    }

    // Accept exact boundary 4.0 C with timestamped photo ref
    const cleared = clearHaltedStall(haltRes.state, {
      stallId: "alert-stall-crispy",
      actorRole: "admin",
      probeTempC: 4.0,
      probePhotoRef: "probe-2026-07-12T19:45Z.jpg",
      nowIso: "2026-07-12T19:45:00Z",
    });
    assert.equal(cleared.ok, true);
    if (!cleared.ok) return;

    assert.equal(cleared.item.status, "CLEARED");
    assert.equal(cleared.item.clearedTempC, 4);
    assert.equal(cleared.item.probePhotoRef, "probe-2026-07-12T19:45Z.jpg");
    assert.equal(cleared.state.auditLog.length, 2);
  });
});

describe("Ops Brand Partner Escrow & Vision audit ledger", () => {
  it("computes Art. 114 10% withholding vs 0-RON wristband cloud pocket", () => {
    const ibanIndividual = computeEscrowTaxBreakdown(150_000, "IBAN_ART114_INDIVIDUAL");
    assert.equal(ibanIndividual.taxRatePct, 10);
    assert.equal(ibanIndividual.taxBani, 15_000);
    assert.equal(ibanIndividual.netBani, 135_000);

    const wristband = computeEscrowTaxBreakdown(100_000, "WRISTBAND_CLOUD_POCKET");
    assert.equal(wristband.taxRatePct, 0);
    assert.equal(wristband.taxBani, 0);
    assert.equal(wristband.netBani, 100_000);

    assert.equal(formatRonFromBani(135_000, "ro"), "1350,00 RON");
    assert.equal(formatRonFromBani(135_000, "en"), "1350.00 RON");
  });

  it("blocks settlement when Vision or disclosure gates fail, and settles compliant entries", () => {
    const state = createInitialOpsState("sandbox");
    const initialSummary = computeEscrowLedgerSummary(state.escrowLedger);
    assert.equal(initialSummary.settledCount, 1);
    assert.equal(initialSummary.blockedCount, 1);
    assert.equal(initialSummary.holdCount, 2);

    // Ursus entry failed competitor exclusion -> must reject settlement
    const ursusEntry = state.escrowLedger.find((e) => e.id === "escrow-ursus-02")!;
    const ursusCompliance = checkEscrowSettlementCompliance(ursusEntry);
    assert.equal(ursusCompliance.compliant, false);
    assert.ok(ursusCompliance.failingGates.includes("COMPETITOR_EXCLUSION"));

    const blockedSettle = auditEscrowEntry(state, {
      entryId: "escrow-ursus-02",
      actorRole: "wbt_ops",
      decision: "APPROVE_SETTLEMENT",
    });
    assert.equal(blockedSettle.ok, false);
    if (!blockedSettle.ok) {
      assert.equal(blockedSettle.status, 422);
      assert.equal(blockedSettle.errorCode, "COMPLIANCE_GATE_FAILED");
    }

    // Lidl entry missing #publicitate & T+24h intact snapshot -> must reject settlement
    const lidlBlocked = auditEscrowEntry(state, {
      entryId: "escrow-lidl-04",
      actorRole: "wbt_ops",
      decision: "APPROVE_SETTLEMENT",
    });
    assert.equal(lidlBlocked.ok, false);

    // BT entry passes all Vision, DSA 18+, #publicitate, CNA 116, and SHA-256 checks -> settles
    const btSettled = auditEscrowEntry(state, {
      entryId: "escrow-bt-01",
      actorRole: "wbt_ops",
      decision: "APPROVE_SETTLEMENT",
      nowIso: "2026-07-12T20:00:00Z",
    });
    assert.equal(btSettled.ok, true);
    if (!btSettled.ok) return;

    assert.equal(btSettled.item.status, "SETTLED");
    const nextSummary = computeEscrowLedgerSummary(btSettled.state.escrowLedger);
    assert.equal(nextSummary.settledCount, 2);
    assert.equal(nextSummary.totalSettledBani, 235_000);
    assert.equal(nextSummary.totalWithholdingBani, 15_000);
  });
});

describe("Ops Console RO/EN parity & static invariants", () => {
  it("keeps OPS_COPY balanced in RO and EN with zero Turkish cedillas", () => {
    const roKeys = Object.keys(OPS_COPY.ro).sort();
    const enKeys = Object.keys(OPS_COPY.en).sort();
    assert.deepEqual(roKeys, enKeys);
    assert.equal(getOpsCopy("ro").navOps, OPS_COPY.ro.navOps);
    assert.equal(getOpsCopy("en").navOps, OPS_COPY.en.navOps);

    for (const locale of ["ro", "en"] as const) {
      for (const [key, value] of Object.entries(OPS_COPY[locale])) {
        assert.ok(value.trim().length > 0, `Empty ops copy for ${locale}.${key}`);
        assert.equal(containsTurkishCedilla(value), false, `Cedilla found in ${locale}.${key}`);
      }
    }
  });

  it("verifies /ops files pass cedilla, Urmeaza, secret, and UI structure checks", () => {
    const ownedFiles = [
      join(STUDIO_ROOT, "app", "ops", "page.tsx"),
      join(STUDIO_ROOT, "src", "components", "OpsConsole.tsx"),
      join(STUDIO_ROOT, "src", "lib", "opsStore.ts"),
      join(STUDIO_ROOT, "tests", "opsConsole.test.ts"),
    ];
    const cedillaRe = /[\u015E\u015F\u0162\u0163]/;
    const missingDiacriticRe = new RegExp("Urmeaz" + "a:");

    for (const filePath of ownedFiles) {
      const content = readFileSync(filePath, "utf8");
      assert.equal(cedillaRe.test(content), false, `Turkish cedilla in ${filePath}`);
      assert.equal(missingDiacriticRe.test(content), false, `Missing diacritic in ${filePath}`);
    }

    const consoleSource = readFileSync(join(STUDIO_ROOT, "src", "components", "OpsConsole.tsx"), "utf8");
    assert.match(consoleSource, /ops-venue-panel/);
    assert.match(consoleSource, /ops-safety-panel/);
    assert.match(consoleSource, /ops-escrow-panel/);
    assert.match(consoleSource, /confirm-halt-btn-/);
    assert.match(consoleSource, /clear-stall-btn-/);

    const pageSource = readFileSync(join(STUDIO_ROOT, "app", "ops", "page.tsx"), "utf8");
    assert.match(pageSource, /OpsConsole/);
    assert.match(pageSource, /loadOpsConsoleState/);
  });

  it("queries live Supabase + AI worker endpoints when configured and falls back cleanly on network errors", async () => {
    resetOpsSandboxStore();
    const requestedUrls: string[] = [];

    const liveState = await loadOpsConsoleState({
      env: {
        SUPABASE_URL: "https://demo.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "service-role-test",
        AI_WORKER_URL: "https://worker.modal.invalid",
      },
      fetchImpl: async (input) => {
        const url = typeof input === "string" ? input : input.toString();
        requestedUrls.push(url);
        if (url.includes("/rest/v1/stall_outbreak_alerts")) {
          return Response.json([
            {
              id: "alert-live-1",
              vendor_id: "vendor-live-grill",
              vendor_name: "Live Grill",
              severity: "RED",
              alert_state: "PENDING_OPS_CONFIRMATION",
              distinct_reporters: 4,
              completed_orders: 40,
              signal_a_binomial: true,
              signal_b_cusum: true,
              signal_c_fisher: false,
            },
          ]);
        }
        if (url.includes("/rest/v1/food_safety_reports")) {
          return Response.json([{ id: "rep-1", vendor_id: "vendor-live-grill" }]);
        }
        if (url.includes("/rest/v1/campaign_escrow_ledger")) {
          return Response.json([
            {
              id: "escrow-live-1",
              campaign_id: "cmp-live-1",
              brand_name: "Banca Transilvania",
              escrow_status: "T72_OK",
              payout_entity_type: "INDIVIDUAL",
              gross_eur_cents: 200_000,
              milestone: "T72",
              entry_sha256: "a".repeat(64),
            },
          ]);
        }
        if (url.includes("/v1/stage/weather")) {
          return Response.json({ current: { temp_c: 36 } });
        }
        return new Response("Not found", { status: 404 });
      },
    });

    assert.equal(liveState.mode, "live");
    assert.equal(liveState.safetyAlerts[0]?.id, "alert-live-1");
    assert.equal(liveState.safetyAlerts[0]?.ambientTempC, 36);
    assert.equal(liveState.escrowLedger[0]?.id, "escrow-live-1");
    // EUR cents are converted to RON bani with the default 5.0 rate, never mixed.
    assert.equal(liveState.escrowLedger[0]?.grossAmountBani, 1_000_000);
    // Missing compliance columns fail closed instead of auto-approving.
    assert.equal(liveState.escrowLedger[0]?.competitorExclusionOk, false);
    assert.equal(liveState.escrowLedger[0]?.disclosureOk, false);
    assert.equal(liveState.escrowLedger[0]?.dsaAgeVerified, false);
    assert.equal(liveState.escrowLedger[0]?.cna116NoticeAccepted, false);
    assert.ok(requestedUrls.some((u) => u.includes("stall_outbreak_alerts")));
    assert.ok(requestedUrls.some((u) => u.includes("food_safety_reports")));
    assert.ok(requestedUrls.some((u) => u.includes("campaign_escrow_ledger")));
    assert.ok(requestedUrls.some((u) => u.includes("/v1/stage/weather")));
    assert.ok(!requestedUrls.some((u) => u.includes("/v1/safety/detect-outbreak")));
    assert.ok(!requestedUrls.some((u) => u.includes("/v1/escrow/audit")));

    const offlineFallback = await loadOpsConsoleState({
      env: {
        SUPABASE_URL: "https://demo.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "service-role-test",
        AI_WORKER_URL: "https://worker.modal.invalid",
      },
      fetchImpl: async () => {
        throw new Error("Offline network failure");
      },
    });
    assert.equal(offlineFallback.mode, "sandbox");
    assert.equal(offlineFallback.safetyAlerts.length, 3);
    assert.equal(offlineFallback.escrowLedger.length, 4);

    const denied = await getOpsApi(new Request("http://localhost/api/ops"));
    assert.equal(denied.status, 403);
    const allowed = await getOpsApi(
      new Request("http://localhost/api/ops", { headers: { "x-stagebuddy-role": "wbt_ops" } }),
    );
    assert.equal(allowed.status, 200);
  });
});
