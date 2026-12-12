import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import * as shared from "../../packages/shared/src/index.ts";
import {
  DOCK_DISPLAY_ORDER,
  ENABLED_TIERS,
  SAFETY_POIS,
  VAT_RATE_ALCOHOL_ENERGY_SODA,
  VAT_RATE_FOOD_WATER,
  clampPeakHz,
  computeLeaderboardScore,
  computeOrderVat,
  ed25519PublicKey,
  encodeSignedQr,
  evaluateAgeGate,
  evaluateDisclosureCompliance,
  evaluateFoodItemAccess,
  getDockTabs,
  getRouteGuardRedirect,
  isBannedSaturatedRed,
  isMosaicPaletteSafe,
  isPeakHzSafe,
  planLightshowCue,
  rankCampaignForCreator,
  resolveCampaignId,
  routeBetween,
  safeMosaicPalette,
  sha256,
  splitBarState,
  utf8,
} from "../../packages/shared/src/index.ts";
import {
  InMemoryRedeemedNonceStore,
  KDS_ALLOWED_ROLES,
  KdsController,
} from "../../apps/mobile/src/features/vendor/kdsEngine.ts";
import { GET as getHealth } from "../../apps/studio-web/app/api/health/route.ts";
import { scanRepository } from "../../scripts/check-invariants.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

describe("StageBuddy All-Tiers Integration (Tiers 1–6)", () => {
  it("exposes unified @stagebuddy/shared exports from all 9 submodules without collisions", () => {
    assert.deepEqual([...ENABLED_TIERS], [1, 2, 3, 4, 5, 6]);
    assert.ok(shared.THEMES.light_plum);
    assert.ok(shared.COSTINESTI_BUNDLE);
    assert.equal(typeof shared.routeBetween, "function");
    assert.equal(typeof shared.planLightshowCue, "function");
    assert.equal(typeof shared.computeLeaderboardScore, "function");
    assert.equal(typeof shared.computeOrderVat, "function");
    assert.equal(typeof shared.rankCampaignForCreator, "function");
  });

  it("wires all 6 dock tabs in [6,4,2,1,5,3] display order and verifies all 10 mobile route files", () => {
    const tabs = getDockTabs();
    assert.deepEqual([...DOCK_DISPLAY_ORDER], [6, 4, 2, 1, 5, 3]);
    assert.deepEqual(
      tabs.map((tab) => tab.tier),
      [6, 4, 2, 1, 5, 3],
    );
    assert.deepEqual(
      tabs.map((tab) => tab.routeName),
      ["partners", "ranks", "map", "index", "food", "stage"],
    );

    const expectedRoutes = [
      "apps/mobile/app/_layout.tsx",
      "apps/mobile/app/(tabs)/_layout.tsx",
      "apps/mobile/app/(tabs)/index.tsx",
      "apps/mobile/app/(tabs)/map.tsx",
      "apps/mobile/app/(tabs)/stage.tsx",
      "apps/mobile/app/(tabs)/ranks.tsx",
      "apps/mobile/app/(tabs)/food.tsx",
      "apps/mobile/app/(tabs)/partners.tsx",
      "apps/mobile/app/settings.tsx",
      "apps/mobile/app/notifications.tsx",
      "apps/mobile/app/friends.tsx",
      "apps/mobile/app/vendor-scan.tsx",
    ];
    for (const rel of expectedRoutes) {
      assert.equal(fs.existsSync(path.join(REPO_ROOT, rel)), true, `missing route ${rel}`);
    }

    for (const p of ["/", "/map", "/friends", "/stage", "/ranks", "/food", "/vendor-scan", "/partners"]) {
      assert.equal(getRouteGuardRedirect(p), null, `${p} should be unlocked`);
      if (p !== "/") {
        assert.equal(getRouteGuardRedirect(p, [1]), "/", `${p} must redirect when Tier 1 only`);
      }
    }
  });

  it("connects Tier 6 Brand Partners -> Tier 1 campaign_id -> Studio health telemetry", async () => {
    assert.equal(resolveCampaignId("cmp-coca-cola-01"), "cmp-coca-cola-01");
    assert.equal(resolveCampaignId("cmp-coca-cola-01", [1, 2, 3, 4, 5]), null);

    const minorAlcohol = evaluateAgeGate({
      viewerAgeTier: "MINOR_OR_UNVERIFIED",
      campaignRequiresAdult: true,
      campaignIsAlcohol: true,
    });
    assert.equal(minorAlcohol.allowed, false);
    assert.ok(minorAlcohol.reasons.includes("alcohol_hidden_from_minor"));

    const adultQualified = rankCampaignForCreator({
      stats: {
        followers: 15_000,
        medianViews: 4_500,
        engagementRatePct: 6.2,
        postsLast90Days: 12,
      },
      requirements: {
        minFollowers: 1_000,
        requiresAdult18Plus: true,
      },
      viewerAgeTier: "18_PLUS_VERIFIED",
    });
    assert.equal(adultQualified.tier, "TIER_1_QUALIFIED");
    assert.ok(adultQualified.score >= 100 && adultQualified.score <= 200);

    const missingDisclosure = evaluateDisclosureCompliance({
      caption: "Vibe pe plajă cu Coca-Cola",
      hashtags: ["#beachplease"],
      isPaid: true,
    });
    assert.equal(missingDisclosure.compliant, false);
    assert.ok(missingDisclosure.reasons.includes("missing_publicitate_disclosure"));

    const validDisclosure = evaluateDisclosureCompliance({
      caption: "Vibe pe plajă #publicitate #ad",
      isPaid: true,
    });
    assert.equal(validDisclosure.compliant, true);

    const healthRes = await getHealth();
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.deepEqual(health.enabledTiers, [1, 2, 3, 4, 5, 6]);
  });

  it("bridges Tier 2 Hartă safety pins & routing with Tier 3 Scenă lightshow & numberless sentiment", () => {
    const safetySlugs = new Set(SAFETY_POIS.map((p) => p.slug));
    assert.equal(SAFETY_POIS.every((p) => p.isSafetyPin), true);
    assert.equal(safetySlugs.has("medical"), true);
    assert.equal(safetySlugs.has("wc"), true);
    assert.equal(safetySlugs.has("exit"), true);
    assert.equal(safetySlugs.has("info"), true);

    const route = routeBetween("food-court", "stage-main", { accessibleOnly: true });
    assert.ok(route.nodeIds.length >= 2);
    assert.ok(route.distanceM > 0);
    assert.ok(route.walkTimeMin >= 1);

    assert.equal(clampPeakHz(12, "SAFE_MOSAIC"), 2.5);
    assert.equal(clampPeakHz(2.0, "GENTLE_GLOW"), 0.5);
    assert.equal(isPeakHzSafe(2.5, "SAFE_MOSAIC"), true);
    assert.equal(isPeakHzSafe(3.0, "SAFE_MOSAIC"), false);
    assert.equal(isBannedSaturatedRed("#FF0000"), true);
    assert.equal(isBannedSaturatedRed("#DC2626"), true);
    assert.equal(isMosaicPaletteSafe(safeMosaicPalette(["#FF0000", "#9428AA", "#22C55E"])), true);

    const cue = planLightshowCue({
      mode: "SAFE_MOSAIC",
      peakHz: 8,
      palette: ["#FF0000", "#9428AA", "#22C55E"],
      serverNowMs: 1_797_080_000_000,
      pings: [
        { clientSentMs: 1_000, serverTimeMs: 1_020, clientReceivedMs: 1_040 },
        { clientSentMs: 2_000, serverTimeMs: 2_012, clientReceivedMs: 2_024 },
        { clientSentMs: 3_000, serverTimeMs: 3_015, clientReceivedMs: 3_030 },
      ],
    });
    assert.equal(cue.peakHz, 2.5);
    assert.equal(isMosaicPaletteSafe(cue.palette), true);
    assert.equal(cue.startAtUtcMs, 1_797_080_002_000);

    const bar = splitBarState({ up: 90, down: 10 }, "LIVE", "PUBLIC_BAR");
    assert.equal(bar.state, "PUBLIC_BAR");
    assert.ok(bar.leftRatio >= 0.08 && bar.leftRatio <= 0.92);
    assert.equal(JSON.stringify(bar).includes("%"), false);
  });

  it("bridges Tier 4 Clasament + Tier 5 Mâncare 18+/VAT + offline White Island QR -> Vendor KDS", () => {
    const scoreOlder = computeLeaderboardScore(15_000, 1_797_000_000);
    const scoreNewer = computeLeaderboardScore(15_000, 1_797_000_060);
    assert.ok(scoreOlder > scoreNewer);

    const burger = {
      id: "sku-burger",
      vendorId: "ven_mcd",
      priceBani: 3500,
      vatRate: VAT_RATE_FOOD_WATER,
      isAlcohol: false,
      isEnergyDrink: false,
    };
    const energy = {
      id: "sku-energy",
      vendorId: "ven_mcd",
      priceBani: 1500,
      vatRate: VAT_RATE_ALCOHOL_ENERGY_SODA,
      isAlcohol: false,
      isEnergyDrink: true,
    };
    const alcohol = {
      id: "sku-beer",
      vendorId: "ven_mcd",
      priceBani: 2200,
      vatRate: VAT_RATE_ALCOHOL_ENERGY_SODA,
      isAlcohol: true,
      isEnergyDrink: false,
    };

    const minor = { userId: "u_minor", isAuthenticated: true, ageTier: "MINOR_OR_UNVERIFIED" };
    assert.equal(evaluateFoodItemAccess(energy, minor).allowed, false);
    assert.equal(evaluateFoodItemAccess(alcohol, minor).allowed, false);
    assert.equal(evaluateFoodItemAccess(burger, minor).allowed, true);

    const vat = computeOrderVat([
      { item: burger, quantity: 1 },
      { item: energy, quantity: 1 },
    ]);
    assert.equal(vat.totalBani, 5000);
    assert.ok(vat.vat11Bani > 0 && vat.vat21Bani > 0);

    const seed = sha256(utf8("s33-all-tiers-qr-seed"));
    const pub = ed25519PublicKey(seed);
    const nowMs = 1_797_080_000_000;
    const nowSec = Math.floor(nowMs / 1000);
    assert.equal(KDS_ALLOWED_ROLES.includes("vendor"), true);
    assert.equal(KDS_ALLOWED_ROLES.includes("wbt_ops"), true);

    const kds = new KdsController({
      publicKey32: pub,
      laneId: 1,
      vendorId: "ven_mcd",
      nonceStore: new InMemoryRedeemedNonceStore(),
      locale: "ro",
    });

    const adultQr = encodeSignedQr(
      {
        ageCheckRequired: false,
        laneId: 1,
        kid: 1,
        orderId: "ord_101",
        vendorId: "ven_mcd",
        userId: "usr_adult",
        itemsHashHex: "ab".repeat(32),
        nonce: "nonce_s33_adult",
        expEpochSec: nowSec + 600,
      },
      seed,
    ).qrPayloadBase45;

    const first = kds.handleScan(adultQr, nowMs, 101);
    assert.equal(first.kind, "FLOOD");
    if (first.kind === "FLOOD") {
      assert.equal(first.flood.tone, "GREEN");
    }

    const replay = kds.handleScan(adultQr, nowMs + 2_000, 101);
    assert.equal(replay.kind, "FLOOD");
    if (replay.kind === "FLOOD") {
      assert.equal(replay.flood.tone, "RED");
      assert.equal(replay.flood.title, "RIDICAT DEJA");
    }

    const restrictedQr = encodeSignedQr(
      {
        ageCheckRequired: true,
        laneId: 1,
        kid: 1,
        orderId: "ord_102",
        vendorId: "ven_mcd",
        userId: "usr_energy",
        itemsHashHex: "cd".repeat(32),
        nonce: "nonce_s33_18plus",
        expEpochSec: nowSec + 600,
      },
      seed,
    ).qrPayloadBase45;

    const amber = kds.handleScan(restrictedQr, nowMs + 4_000, 102);
    assert.equal(amber.kind, "FLOOD");
    if (amber.kind === "FLOOD") {
      assert.equal(amber.flood.tone, "AMBER");
      assert.equal(amber.flood.requiresManualDismiss, true);
      assert.equal(amber.flood.autoDismissAfterMs, null);
      assert.equal(amber.flood.title, "VERIFICĂ BRĂȚARA 18+");
    }
  });

  it("passes static repository invariants cleanly", () => {
    const violations = scanRepository(REPO_ROOT);
    assert.equal(violations.length, 0, JSON.stringify(violations));
  });
});
