import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  BASELINE_ILLNESS_RATE_HEATWAVE,
  BASELINE_ILLNESS_RATE_NORMAL,
  CARD_HOLD_TIMEOUT_MS,
  DEFAULT_EFACTURA_ANONYMOUS_CNP,
  DEFAULT_PRINT_FISCAL_RECEIPT,
  FRIDGE_CLEARANCE_MAX_TEMP_C,
  LOAD_SHEDDING_ALTERNATIVE_MAX_WAIT_MIN,
  LOAD_SHEDDING_MAX_STALLS,
  LOAD_SHEDDING_TRIGGER_WAIT_MIN,
  QR_HEADER_BYTES,
  QR_PAYLOAD_BYTES,
  QR_SIGNATURE_BYTES,
  QR_VERSION,
  SAFETY_ISSUE_PILLS,
  WHITE_ISLAND_OPTICAL_SPECS,
  WRISTBAND_PLATFORM_FEE_BANI,
  applyWristbandOrderDebit,
  applyWristbandOrderVoid,
  base45Decode,
  buildMedicalFunnelPrompt,
  checkSingleVendorCartSwitch,
  classifyVatRate,
  clearStallWithFridgeProbe,
  computeCanonicalItemsHashHex,
  computeKdsFireAtMs,
  computeOrderVat,
  computeTotpRingStep,
  confirmStallHalt,
  dynamicBaselineRate,
  ed25519PublicKey,
  encodeSignedQr,
  evaluateFoodItemAccess,
  evaluateSignalABinomial,
  evaluateSignalBCusum,
  evaluateSignalCFisher,
  evaluateStallOutbreak,
  evaluateWeightedPrepSlot,
  ingestSafetyReportsAntiSabotage,
  isAgeRestrictedItem,
  selectLoadSheddingStalls,
  sha256,
  shouldAutoVoidCardHold,
  unpackQrHeader,
  utf8,
  validateOrderLegalAndVendor,
  verifyQrOffline,
  type FoodLegalItemInput,
  type FoodViewerContext,
  type LoadSheddingVendorCandidate,
} from "../src/food/index.ts";
import {
  base45Decode as edgeBase45Decode,
  ed25519Verify as edgeEd25519Verify,
  unpackHeader as edgeUnpackHeader,
} from "../../../supabase/functions/food-menu/qr.ts";

const ADULT_VIEWER: FoodViewerContext = {
  userId: "user-adult-21",
  isAuthenticated: true,
  ageTier: "18_PLUS_VERIFIED",
};

const MINOR_VIEWER: FoodViewerContext = {
  userId: "user-minor-16",
  isAuthenticated: true,
  ageTier: "MINOR_OR_UNVERIFIED",
};

const GUEST_VIEWER: FoodViewerContext = {
  userId: null,
  isAuthenticated: false,
  ageTier: "MINOR_OR_UNVERIFIED",
};

const WOK_NOODLES: FoodLegalItemInput = {
  id: "item-wok-noodles",
  vendorId: "vendor-dragon-wok",
  priceBani: 2550,
  vatRate: 11,
  isAlcohol: false,
  isEnergyDrink: false,
};

const ENERGY_DRINK: FoodLegalItemInput = {
  id: "item-wok-energy",
  vendorId: "vendor-dragon-wok",
  priceBani: 1200,
  vatRate: 21,
  isAlcohol: false,
  isEnergyDrink: true,
};

const CRAFT_BEER: FoodLegalItemInput = {
  id: "item-mici-beer",
  vendorId: "vendor-mici",
  priceBani: 1800,
  vatRate: 21,
  isAlcohol: true,
  isEnergyDrink: false,
};

describe("vatAndLegal: dual 11%/21% VAT, 18+ alcohol+energy lock, 1-vendor, double-entry bani", () => {
  it("classifies 11% for food/water and 21% for alcohol, energy drinks & CN 2202 sodas", () => {
    assert.equal(classifyVatRate({ isAlcohol: false, isEnergyDrink: false }), 11);
    assert.equal(classifyVatRate({ isAlcohol: true, isEnergyDrink: false }), 21);
    assert.equal(classifyVatRate({ isAlcohol: false, isEnergyDrink: true }), 21);
    assert.equal(classifyVatRate({ isAlcohol: false, isEnergyDrink: false, isSugarySodaCn2202: true }), 21);
  });

  it("computes integer-bani dual VAT extraction matching Legea 141/2025", () => {
    const vat = computeOrderVat([
      { item: WOK_NOODLES, quantity: 2 }, // 5100 @ 11% -> 505
      { item: ENERGY_DRINK, quantity: 1 }, // 1200 @ 21% -> 208
    ]);
    assert.equal(vat.subtotalBani, 6300);
    assert.equal(vat.vat11Bani, 505);
    assert.equal(vat.vat21Bani, 208);
    assert.equal(vat.net11Bani + vat.vat11Bani, 5100);
    assert.equal(vat.net21Bani + vat.vat21Bani, 1200);
    assert.equal(vat.totalBani, 6300);
  });

  it("blocks BOTH alcohol AND energy drinks for minors and unverified Guests (Legea 61/1991 & 42/2024)", () => {
    assert.equal(isAgeRestrictedItem({ isAlcohol: true, isEnergyDrink: false }), true);
    assert.equal(isAgeRestrictedItem({ isAlcohol: false, isEnergyDrink: true }), true);
    assert.equal(isAgeRestrictedItem({ isAlcohol: false, isEnergyDrink: false, containsEnergyDrinkCombo: true }), true);

    for (const viewer of [MINOR_VIEWER, GUEST_VIEWER]) {
      const beerAccess = evaluateFoodItemAccess(CRAFT_BEER, viewer);
      assert.equal(beerAccess.allowed, false);
      assert.equal(beerAccess.lockedAtRender, true);
      assert.equal(beerAccess.reason, "AGE_18_REQUIRED");

      const energyAccess = evaluateFoodItemAccess(ENERGY_DRINK, viewer);
      assert.equal(energyAccess.allowed, false);
      assert.equal(energyAccess.lockedAtRender, true);
      assert.equal(energyAccess.reason, "AGE_18_REQUIRED");

      const orderRes = validateOrderLegalAndVendor({
        targetVendorId: "vendor-dragon-wok",
        lines: [{ item: ENERGY_DRINK, quantity: 1 }],
        viewer,
      });
      assert.equal(orderRes.ok, false);
      if (!orderRes.ok) {
        assert.equal(orderRes.error, "AGE_18_REQUIRED");
      }
    }

    const adultEnergyOrder = validateOrderLegalAndVendor({
      targetVendorId: "vendor-dragon-wok",
      lines: [{ item: ENERGY_DRINK, quantity: 1 }],
      viewer: ADULT_VIEWER,
    });
    assert.equal(adultEnergyOrder.ok, true);
    if (adultEnergyOrder.ok) {
      assert.equal(adultEnergyOrder.ageCheckRequired, true);
      assert.equal(adultEnergyOrder.printFiscalReceipt, false);
    }
    assert.equal(DEFAULT_PRINT_FISCAL_RECEIPT, false);
    assert.equal(DEFAULT_EFACTURA_ANONYMOUS_CNP, "0000000000000");
  });

  it("enforces 1 order = 1 vendor atomicity", () => {
    const res = validateOrderLegalAndVendor({
      targetVendorId: "vendor-dragon-wok",
      lines: [
        { item: WOK_NOODLES, quantity: 1 },
        { item: CRAFT_BEER, quantity: 1 },
      ],
      viewer: ADULT_VIEWER,
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.error, "MULTI_VENDOR_ORDER");
    }
    const prompt = checkSingleVendorCartSwitch({
      currentVendorId: "vendor-dragon-wok",
      nextItemVendorId: "vendor-mici",
      nextVendorName: "Mici de Costinești",
    });
    assert.equal(prompt.requiresNewOrderPrompt, true);
    assert.equal(/[\u015E\u015F\u0162\u0163]/.test(prompt.promptI18n?.ro ?? ""), false);
  });

  it("performs 0.00 RON fee integer-bani double-entry debit/void and 180s card hold check", () => {
    assert.equal(WRISTBAND_PLATFORM_FEE_BANI, 0);
    const debit = applyWristbandOrderDebit({
      walletBalanceBani: 25_000,
      orderTotalBani: 6_300,
      txGroupId: "tx-1",
    });
    assert.equal(debit.balanceAfterBani, 18_700);
    assert.equal(debit.feeBani, 0);
    assert.equal(debit.entries[0].direction, "debit");
    assert.equal(debit.entries[1].direction, "credit");
    assert.equal(debit.entries[0].amountBani, debit.entries[1].amountBani);

    assert.throws(
      () => applyWristbandOrderDebit({ walletBalanceBani: 1_000, orderTotalBani: 6_300, txGroupId: "tx-2" }),
      /INSUFFICIENT_WRISTBAND_BALANCE/,
    );

    const voided = applyWristbandOrderVoid({
      walletBalanceBani: 18_700,
      refundTotalBani: 6_300,
      txGroupId: "tx-3",
    });
    assert.equal(voided.balanceAfterBani, 25_000);

    assert.equal(CARD_HOLD_TIMEOUT_MS, 180_000);
    assert.equal(shouldAutoVoidCardHold({ authorizedAtMs: 1_000, nowMs: 181_000, kitchenAccepted: false }), true);
    assert.equal(shouldAutoVoidCardHold({ authorizedAtMs: 1_000, nowMs: 181_000, kitchenAccepted: true }), false);
  });
});

describe("qrCodec: 118B Version 7 ECC-M White Island Base45 Ed25519 QR", () => {
  const seed32 = sha256(utf8("stagebuddy:tier5:food:qr:sandbox:kid1"));
  const pub32 = ed25519PublicKey(seed32);

  it("packs deterministic 54B header + 64B Ed25519 signature (118B) compatible with Edge Functions", () => {
    assert.equal(QR_HEADER_BYTES, 54);
    assert.equal(QR_SIGNATURE_BYTES, 64);
    assert.equal(QR_PAYLOAD_BYTES, 118);
    assert.equal(WHITE_ISLAND_OPTICAL_SPECS.modulesPerSide, 45);
    assert.equal(WHITE_ISLAND_OPTICAL_SPECS.eccLevel, "M");
    assert.equal(WHITE_ISLAND_OPTICAL_SPECS.minQuietZonePt, 24);
    assert.equal(WHITE_ISLAND_OPTICAL_SPECS.minQuietZoneModules, 4);

    const itemsHashHex = computeCanonicalItemsHashHex([
      { menuItemId: "item-wok-energy", quantity: 1, unitPriceBani: 1200, vatRate: 21 },
    ]);
    const signed = encodeSignedQr(
      {
        ageCheckRequired: true,
        laneId: 3,
        kid: 1,
        orderId: "ord-00000042",
        vendorId: "vendor-dragon-wok",
        userId: "user-adult",
        itemsHashHex,
        nonce: "nonce-00000042",
        expEpochSec: 1_800_000_900,
      },
      seed32,
    );

    assert.equal(signed.headerBytes.length, 54);
    assert.equal(signed.signatureBytes.length, 64);
    assert.equal(signed.rawBytes.length, 118);
    assert.deepEqual(base45Decode(signed.qrPayloadBase45), signed.rawBytes);

    // Byte-for-byte parity with supabase/functions/food-menu/qr.ts
    const edgeDecoded = edgeBase45Decode(signed.qrPayloadBase45);
    assert.equal(edgeDecoded.length, 118);
    assert.equal(edgeEd25519Verify(edgeDecoded.slice(0, 54), edgeDecoded.slice(54), pub32), true);
    const edgeHeader = edgeUnpackHeader(edgeDecoded.slice(0, 54));
    assert.equal(edgeHeader.version, QR_VERSION);
    assert.equal(edgeHeader.laneId, 3);
    assert.equal(edgeHeader.ageCheckRequired, true);
    assert.equal(unpackQrHeader(signed.headerBytes).expEpochSec, 1_800_000_900);
  });

  it("verifies offline: GREEN food, AMBER 18+ non-dismissible, RED on tamper / lane mismatch / replay / expiry", () => {
    const itemsHashHex = computeCanonicalItemsHashHex([
      { menuItemId: "item-wok-noodles", quantity: 1, unitPriceBani: 2550, vatRate: 11 },
    ]);
    const foodQr = encodeSignedQr(
      {
        ageCheckRequired: false,
        laneId: 2,
        kid: 1,
        orderId: "ord-food-1",
        vendorId: "vendor-dragon-wok",
        userId: "user-adult",
        itemsHashHex,
        nonce: "nonce-food-1",
        expEpochSec: 1_800_000_900,
      },
      seed32,
    );

    const green = verifyQrOffline(foodQr.qrPayloadBase45, pub32, {
      expectedLaneId: 2,
      expectedVendorId: "vendor-dragon-wok",
      nowEpochSec: 1_800_000_100,
    });
    assert.equal(green.valid, true);
    assert.equal(green.kdsFlood, "GREEN");
    assert.equal(green.requiresManualDismiss, false);

    // Wrong lane rejected (deterministic lane_id partition)
    const wrongLane = verifyQrOffline(foodQr.qrPayloadBase45, pub32, { expectedLaneId: 5 });
    assert.equal(wrongLane.valid, false);
    if (!wrongLane.valid) assert.equal(wrongLane.errorCode, "LANE_MISMATCH");

    // Burned nonce rejected
    const burned = new Set<string>([green.valid ? green.nonceHex : ""]);
    const replay = verifyQrOffline(foodQr.qrPayloadBase45, pub32, {
      expectedLaneId: 2,
      redeemedNonces: burned,
    });
    assert.equal(replay.valid, false);
    if (!replay.valid) assert.equal(replay.errorCode, "NONCE_ALREADY_REDEEMED");

    // Expired rejected
    const expired = verifyQrOffline(foodQr.qrPayloadBase45, pub32, { nowEpochSec: 1_800_001_000 });
    assert.equal(expired.valid, false);
    if (!expired.valid) assert.equal(expired.errorCode, "QR_EXPIRED");

    // Tampered character fails Ed25519
    const tampered = foodQr.qrPayloadBase45.slice(0, -2) + (foodQr.qrPayloadBase45.endsWith("AA") ? "BB" : "AA");
    const invalidSig = verifyQrOffline(tampered, pub32);
    assert.equal(invalidSig.valid, false);
    if (!invalidSig.valid) assert.equal(invalidSig.errorCode, "INVALID_SIGNATURE");

    // Alcohol/energy QR triggers AMBER VERIFICĂ BRĂȚARA 18+ blocking auto-dismiss
    const energyQr = encodeSignedQr(
      {
        ageCheckRequired: true,
        laneId: 2,
        kid: 1,
        orderId: "ord-energy-1",
        vendorId: "vendor-dragon-wok",
        userId: "user-adult",
        itemsHashHex,
        nonce: "nonce-energy-1",
        expEpochSec: 1_800_000_900,
      },
      seed32,
    );
    const amber = verifyQrOffline(energyQr.qrPayloadBase45, pub32, { expectedLaneId: 2 });
    assert.equal(amber.valid, true);
    assert.equal(amber.kdsFlood, "AMBER");
    assert.equal(amber.requiresManualDismiss, true);
    assert.equal(amber.messageI18n.ro, "VERIFICĂ BRĂȚARA 18+");

    const totp = computeTotpRingStep(15_000 * 10 + 4_000);
    assert.equal(totp.step, 10);
    assert.equal(totp.secondsRemaining, 11);
  });
});

describe("loadShedding: <8m 3-stall Load Shedding at >=35m wait & weighted slots", () => {
  const candidates: LoadSheddingVendorCandidate[] = [
    { id: "v-busy", slug: "busy", name: "Busy Grill", cuisine: "traditional", zoneLabel: "A", waitMinutes: 35, rating: 4.5 },
    { id: "v-fast-1", slug: "fast-1", name: "Nibiru Tacos", cuisine: "general", zoneLabel: "A", waitMinutes: 5, rating: 4.8, distanceMeters: 60 },
    { id: "v-fast-2", slug: "fast-2", name: "Sea Gyros", cuisine: "general", zoneLabel: "A", waitMinutes: 6, rating: 4.6, distanceMeters: 95 },
    { id: "v-fast-3", slug: "fast-3", name: "Beach Bao", cuisine: "chinezesc", zoneLabel: "B", waitMinutes: 7, rating: 4.7, distanceMeters: 120 },
    { id: "v-fast-4", slug: "fast-4", name: "Slowish", cuisine: "vegan", zoneLabel: "C", waitMinutes: 8, rating: 4.9, distanceMeters: 40 },
    { id: "v-halted", slug: "halted", name: "Halted Stall", cuisine: "vegan", zoneLabel: "A", waitMinutes: 2, rating: 4.9, isHalted: true, distanceMeters: 20 },
  ];

  it("triggers at >=35m wait and selects up to 3 active non-halted booths with <8m wait", () => {
    assert.equal(LOAD_SHEDDING_TRIGGER_WAIT_MIN, 35);
    assert.equal(LOAD_SHEDDING_ALTERNATIVE_MAX_WAIT_MIN, 8);
    assert.equal(LOAD_SHEDDING_MAX_STALLS, 3);

    const res = selectLoadSheddingStalls(candidates[0]!, candidates);
    assert.equal(res.triggered, true);
    assert.deepEqual(
      res.alternatives.map((a) => a.id),
      ["v-fast-1", "v-fast-2", "v-fast-3"],
    );

    const notTriggered = selectLoadSheddingStalls({ ...candidates[0]!, waitMinutes: 34 }, candidates);
    assert.equal(notTriggered.triggered, false);
    assert.equal(notTriggered.alternatives.length, 0);
  });

  it("reserves 15%-20% walk-up capacity and computes JIT KDS fire timestamp", () => {
    const slot = evaluateWeightedPrepSlot({
      totalSlotPoints: 100,
      walkUpReserveRatio: 0.2,
      bookedPoints: 75,
      requestedOrderPoints: 5,
    });
    assert.equal(slot.preOrderCapPoints, 80);
    assert.equal(slot.accepted, true);

    const rejected = evaluateWeightedPrepSlot({
      totalSlotPoints: 100,
      walkUpReserveRatio: 0.2,
      bookedPoints: 78,
      requestedOrderPoints: 5,
    });
    assert.equal(rejected.accepted, false);

    assert.equal(computeKdsFireAtMs({ readyAtMs: 1_000_000, tauCookSec: 180 }), 700_000);
  });
});

describe("safetyStats: +1h/+6h anti-sabotage & Binomial/CUSUM/Fisher outbreak math", () => {
  it("enforces 5 structured pills, Art. 9 default-false consent, and 1-report-per-completed-order", () => {
    assert.equal(SAFETY_ISSUE_PILLS.length, 5);
    const funnel = buildMedicalFunnelPrompt(["stomach_pain"]);
    assert.equal(funnel.medicalCtaShown, true);
    assert.equal(funnel.defaultMedicalConsent, false);
    assert.equal(funnel.ctaI18n?.ro, "Mergi la cel mai apropiat Punct Medical");

    const orders = [
      { orderId: "o1", userId: "u1", vendorId: "v1", skuIds: ["s1"], status: "QR_SCANNED_COMPLETED" },
      { orderId: "o2", userId: "u1", vendorId: "v1", skuIds: ["s1"], status: "QR_SCANNED_COMPLETED" },
      { orderId: "o3", userId: "u2", vendorId: "v1", skuIds: ["s1"], status: "QR_ISSUED" },
    ];
    const ingestion = ingestSafetyReportsAntiSabotage(orders, [
      { reportId: "r1", orderId: "o1", userId: "u1", vendorId: "v1", issueTags: ["stomach_pain"] },
      { reportId: "r1-dup", orderId: "o1", userId: "u1", vendorId: "v1", issueTags: ["nausea"] },
      { reportId: "r2-same-user", orderId: "o2", userId: "u1", vendorId: "v1", issueTags: ["nausea"] },
      { reportId: "r3-uncompleted", orderId: "o3", userId: "u2", vendorId: "v1", issueTags: ["nausea"] },
      { reportId: "r4-freetext", orderId: "o2", userId: "u1", vendorId: "v1", issueTags: ["free-text"] },
    ]);

    assert.equal(ingestion.acceptedReports.length, 2);
    assert.equal(ingestion.rejectedReasons.get("r1-dup"), "REPORT_ALREADY_SUBMITTED");
    assert.equal(ingestion.rejectedReasons.get("r3-uncompleted"), "ORDER_NOT_COMPLETED");
    // COUNT(DISTINCT user_id) -> 1 despite 2 completed orders from same user u1
    assert.equal(ingestion.distinctMedicalReportersByVendor.get("v1"), 1);
  });

  it("shifts Signal A Dynamic Exact Binomial baseline at >=35C heatwave", () => {
    assert.equal(dynamicBaselineRate({ ambientTempC: 24 }), BASELINE_ILLNESS_RATE_NORMAL);
    assert.equal(dynamicBaselineRate({ ambientTempC: 35 }), BASELINE_ILLNESS_RATE_HEATWAVE);

    const normal3 = evaluateSignalABinomial({ vendorId: "v1", observedCases: 3, totalOrders: 50, ambientTempC: 24 });
    assert.equal(normal3.severity, "AMBER");

    const normal4 = evaluateSignalABinomial({ vendorId: "v1", observedCases: 4, totalOrders: 50, ambientTempC: 24 });
    assert.equal(normal4.severity, "RED");

    const heatwave3 = evaluateSignalABinomial({ vendorId: "v1", observedCases: 3, totalOrders: 50, ambientTempC: 36 });
    assert.equal(heatwave3.heatwaveAdjusted, true);
    assert.equal(heatwave3.severity, "NONE");

    const heatwave4 = evaluateSignalABinomial({ vendorId: "v1", observedCases: 4, totalOrders: 50, ambientTempC: 36 });
    assert.equal(heatwave4.severity, "AMBER");

    const heatwave5 = evaluateSignalABinomial({ vendorId: "v1", observedCases: 5, totalOrders: 50, ambientTempC: 36 });
    assert.equal(heatwave5.severity, "RED");
  });

  it("evaluates Signal B Poisson CUSUM and Signal C 2x2 Fisher's Exact Co-Exposure", () => {
    const cusum = evaluateSignalBCusum({
      vendorId: "v1",
      windows: [
        { windowId: "h1", ordersCount: 40, casesCount: 2 },
        { windowId: "h2", ordersCount: 40, casesCount: 2 },
        { windowId: "h3", ordersCount: 40, casesCount: 2 },
      ],
    });
    assert.equal(cusum.triggered, true);
    assert.equal(cusum.severity, "RED");

    const chickenMayo = evaluateSignalCFisher({
      vendorId: "v1",
      skuId: "crispy-chicken-mayo",
      exposedIll: 10,
      exposedWell: 10,
      unexposedIll: 1,
      unexposedWell: 80,
    });
    assert.equal(chickenMayo.implicated, true);
    assert.equal(chickenMayo.severity, "RED");
    assert.ok((chickenMayo.relativeRisk ?? 0) > 20);

    const innocentWater = evaluateSignalCFisher({
      vendorId: "v1",
      skuId: "still-water",
      exposedIll: 1,
      exposedWell: 60,
      unexposedIll: 10,
      unexposedWell: 30,
    });
    assert.equal(innocentWater.implicated, false);
    assert.equal(innocentWater.severity, "NONE");
  });

  it("requires 1-tap Ops confirmation before halting and <=4.0C fridge probe before clearing", () => {
    const alert = evaluateStallOutbreak({
      vendorId: "v1",
      distinctReporters: 6,
      completedOrders: 50,
      windows: [
        { windowId: "h1", ordersCount: 25, casesCount: 3 },
        { windowId: "h2", ordersCount: 25, casesCount: 3 },
      ],
      skuExposures: [
        { skuId: "crispy-chicken-mayo", exposedIll: 6, exposedWell: 8, unexposedIll: 0, unexposedWell: 36 },
      ],
    });
    assert.equal(alert.signalsFiring, 3);
    assert.equal(alert.stallHalted, false);
    assert.equal(alert.state, "PENDING_OPS_CONFIRMATION");

    assert.throws(
      () => confirmStallHalt({ alert, opsUserId: "u1", opsRole: "attendee" }),
      /FORBIDDEN_OPS_ROLE/,
    );
    const halted = confirmStallHalt({ alert, opsUserId: "ops-1", opsRole: "wbt_ops" });
    assert.equal(halted.stallHalted, true);
    assert.equal(halted.state, "HALTED_PENDING_PROBE");

    assert.equal(FRIDGE_CLEARANCE_MAX_TEMP_C, 4.0);
    assert.throws(
      () =>
        clearStallWithFridgeProbe({
          alert: halted,
          probeTempC: 4.1,
          photoUrl: "r2://probes/p1.jpg",
          opsRole: "wbt_ops",
        }),
      /PROBE_TEMP_TOO_HIGH/,
    );
    const cleared = clearStallWithFridgeProbe({
      alert: halted,
      probeTempC: 3.4,
      photoUrl: "r2://probes/p1.jpg",
      opsRole: "wbt_ops",
    });
    assert.equal(cleared.stallHalted, false);
    assert.equal(cleared.fridgeCleared, true);
    assert.equal(cleared.state, "CLEARED");
  });
});
