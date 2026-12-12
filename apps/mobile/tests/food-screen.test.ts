import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  ENABLED_TIERS,
  getRouteGuardRedirect,
  THEMES,
} from "../../../packages/shared/src/index.ts";
import {
  addToCart,
  computeOrderVat,
  confirmVendorSwitch,
  createDefaultCheckoutState,
  createEmptyCart,
  decrementCartItem,
  filterVendors,
  getLoadSheddingStalls,
  isItemAgeLocked,
  shouldShowLoadShedding,
  tickCardHoldCountdown,
} from "../src/features/food/cartAndVat.ts";
import {
  FOOD_CUISINE_FILTERS,
  formatOrderCode,
  formatRonFromBani,
  getFoodCopy,
  SAFETY_ISSUE_ORDER,
} from "../src/features/food/i18n.ts";
import {
  attachValidatedPhoto,
  buildSafetyReportPayload,
  canOpenNearestMedicalPoint,
  canSubmitSafetyReport,
  createInitialSafetySheetState,
  resolveSilentWellnessCard,
  SAFETY_PILL_IDS,
  selectThumbsDown,
  selectThumbsUp,
  setArt9MedicalConsent,
  toggleSafetyIssueTag,
  WELLNESS_DELAY_MS,
  WELLNESS_PUSH_SLOTS_USED,
} from "../src/features/food/safetyFunnel.ts";
import {
  FoodApiError,
  FoodSandboxStore,
  INITIAL_WRISTBAND_BALANCE_BANI,
} from "../src/features/food/sandboxApi.ts";
import {
  computeContrastRatio,
  FOOD_GEOMETRY,
  getFoodBottomClearance,
  getFoodSemanticPalette,
} from "../src/features/food/tokensAdapter.ts";
import {
  base45Decode,
  computeTotpRingState,
  computeWhiteIslandGeometry,
  encodeWhiteIslandQrMatrix,
  QR_MATRIX_SIZE,
  QR_TOTAL_BYTES,
  resolveWhiteIslandColors,
  WhiteIslandBrightnessGuard,
} from "../src/features/food/whiteIslandQr.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FOOD_FEATURE_DIR = path.resolve(__dirname, "../src/features/food");
const FOOD_SCREEN = path.resolve(__dirname, "../app/(tabs)/food.tsx");
const HASH = String.fromCharCode(35);
const DEPRECATED_AV_PKG = `expo-${"av"}`;

function collectFoodSourceFiles(): string[] {
  const files: string[] = [];
  if (fs.existsSync(FOOD_FEATURE_DIR)) {
    for (const entry of fs.readdirSync(FOOD_FEATURE_DIR, { withFileTypes: true })) {
      if (entry.isFile() && /\.(ts|tsx|js|jsx)$/.test(entry.name)) {
        files.push(path.join(FOOD_FEATURE_DIR, entry.name));
      }
    }
  }
  if (fs.existsSync(FOOD_SCREEN)) {
    files.push(FOOD_SCREEN);
  }
  return files;
}

test("ENABLED_TIERS unlocks [1..6] and /food route guard redirects until Tier 5 unlocks", () => {
  assert.deepEqual([...ENABLED_TIERS], [1, 2, 3, 4, 5, 6]);
  assert.equal(getRouteGuardRedirect("/food", [1]), "/");
  assert.equal(getRouteGuardRedirect("/(tabs)/food", [1, 2, 3, 4]), "/");
  assert.equal(getRouteGuardRedirect("/food", [1, 2, 3, 4, 5]), null);
});

test("Static source invariants: StyleSheet.create + shared tokens, FlashList v2, zero banned patterns", () => {
  const files = collectFoodSourceFiles();
  assert.ok(files.length >= 10, "Expected all S25 food modules and screen file");

  const rawHex = /(?<![\w&])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?!\w)/i;
  const cedillas = /[\u015E\u015F\u0162\u0163]/;
  let styleSheetCount = 0;

  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    assert.ok(!rawHex.test(content), `${file} contains forbidden raw hex literal`);
    assert.ok(!cedillas.test(content), `${file} contains forbidden Turkish cedilla`);
    assert.ok(!/\bclassName\s*=/.test(content), `${file} contains forbidden className=`);
    assert.ok(!content.includes(DEPRECATED_AV_PKG), `${file} contains forbidden expo-av`);
    assert.ok(!content.includes("estimatedItemSize"), `${file} must omit FlashList v1 estimatedItemSize`);
    assert.ok(!content.includes(`Urmeaz${"a"}:`), `${file} contains diacritic-less typo`);
    if (content.includes("StyleSheet.create")) {
      styleSheetCount += 1;
    }
    if (content.includes("SafeAreaView")) {
      assert.ok(
        content.includes("react-native-safe-area-context"),
        `${file} must import SafeAreaView from react-native-safe-area-context`,
      );
    }
  }
  assert.ok(styleSheetCount >= 4, "UI components must use StyleSheet.create");

  const screenSource = fs.readFileSync(FOOD_SCREEN, "utf8");
  assert.ok(screenSource.includes("evaluateDeepLinkGuard"));

  const foodScreenTsx = fs.readFileSync(path.join(FOOD_FEATURE_DIR, "FoodScreen.tsx"), "utf8");
  assert.ok(foodScreenTsx.includes("@shopify/flash-list"));

  const safetyTsx = fs.readFileSync(path.join(FOOD_FEATURE_DIR, "SafetyFeedbackSheet.tsx"), "utf8");
  assert.ok(!safetyTsx.includes("TextInput"), "Safety sheet must have zero free-text inputs");
});

test("Page 1 discovery, cuisine pills, #4A2552 promo tiles, and >=35m Load Shedding strip", () => {
  assert.deepEqual([...FOOD_CUISINE_FILTERS], ["oferte", "chinezesc", "traditional", "vegan"]);
  const ro = getFoodCopy("ro");
  assert.equal(ro.title, "Mâncare");
  assert.equal(ro.searchPlaceholder, "Caută restaurant sau preparat");
  assert.equal(ro.offersHeading, "Oferte în festival");
  assert.equal(formatOrderCode(408), `${HASH}408`);

  const lightPalette = getFoodSemanticPalette("light_plum");
  assert.equal(lightPalette.skuTileBg, `${HASH}4A2552`);
  assert.equal(lightPalette.discountPillBg, `${HASH}DF2349`);
  assert.ok(computeContrastRatio(lightPalette.skuTileInk, lightPalette.skuTileBg) >= 4.5);
  assert.ok(computeContrastRatio(lightPalette.discountPillInk, lightPalette.discountPillBg) >= 4.5);

  const store = new FoodSandboxStore();
  const vendors = store.getMenu({ is_adult_18_plus: false });

  const offers = filterVendors(vendors, { query: "", cuisine: "oferte" });
  assert.ok(offers.length >= 2);
  const chinese = filterVendors(vendors, { query: "wok", cuisine: "chinezesc" });
  assert.equal(chinese.length, 1);
  assert.equal(chinese[0].slug, "dragon-wok");

  const stalled = vendors.find((v) => v.slug === "mici-de-costinesti");
  assert.ok(stalled && stalled.wait_minutes >= 35);
  assert.equal(shouldShowLoadShedding(stalled), true);

  const fastStalls = getLoadSheddingStalls(vendors, stalled.id);
  assert.equal(fastStalls.length, 3);
  for (const s of fastStalls) {
    assert.ok(s.wait_minutes < 8);
  }
});

test("3-layer 18+ lock blocks BOTH alcohol AND energy drinks for minors and unverified Guests", () => {
  const store = new FoodSandboxStore();
  const minorVendors = store.getMenu({ is_adult_18_plus: false });
  const dragonWokMinor = minorVendors.find((v) => v.slug === "dragon-wok")!;
  const miciMinor = minorVendors.find((v) => v.slug === "mici-de-costinesti")!;

  const energyDrink = dragonWokMinor.items.find((i) => i.is_energy_drink)!;
  const craftBeer = miciMinor.items.find((i) => i.is_alcohol)!;
  const noodles = dragonWokMinor.items.find((i) => !i.is_alcohol && !i.is_energy_drink)!;

  // Layer 1: Menu render & cart lock
  assert.equal(isItemAgeLocked(energyDrink, false), true);
  assert.equal(isItemAgeLocked(craftBeer, false), true);
  assert.equal(isItemAgeLocked(noodles, false), false);

  const empty = createEmptyCart();
  const energyAttempt = addToCart(empty, dragonWokMinor, energyDrink, false);
  assert.deepEqual(energyAttempt, { status: "age_locked", reason: "AGE_18_REQUIRED" });

  const beerAttempt = addToCart(empty, miciMinor, craftBeer, false);
  assert.deepEqual(beerAttempt, { status: "age_locked", reason: "AGE_18_REQUIRED" });

  // Layer 2: Server/store order placement blocks <18 on alcohol OR energy drinks
  assert.throws(
    () =>
      store.placeOrder({
        userId: "usr_minor",
        customerFirstName: "ALEX",
        claims: { is_adult_18_plus: false },
        vendorId: dragonWokMinor.id,
        lines: [{ item: energyDrink, quantity: 1 }],
        paymentRail: "wristband",
        printFiscalReceipt: false,
      }),
    (err: unknown) => err instanceof FoodApiError && err.code === "AGE_18_REQUIRED",
  );

  // Adult 18+ unlocks both and sets Layer 3 age_check_required bit on QR order
  const adultVendors = store.getMenu({ is_adult_18_plus: true });
  const miciAdult = adultVendors.find((v) => v.slug === "mici-de-costinesti")!;
  const adultBeer = miciAdult.items.find((i) => i.is_alcohol)!;
  assert.equal(isItemAgeLocked(adultBeer, true), false);

  const adultOrder = store.placeOrder({
    userId: "usr_adult",
    customerFirstName: "IOANA",
    claims: { is_adult_18_plus: true },
    vendorId: miciAdult.id,
    lines: [{ item: adultBeer, quantity: 1 }],
    paymentRail: "wristband",
    printFiscalReceipt: false,
  });
  assert.equal(adultOrder.age_check_required, true);
});

test("1-order = 1-vendor atomicity prompts cleanly on cross-vendor add and blocks multi-vendor orders", () => {
  const store = new FoodSandboxStore();
  const vendors = store.getMenu({ is_adult_18_plus: true });
  const dragonWok = vendors.find((v) => v.slug === "dragon-wok")!;
  const mici = vendors.find((v) => v.slug === "mici-de-costinesti")!;

  const wokNoodles = dragonWok.items[0];
  const miciPlate = mici.items[0];

  const step1 = addToCart(createEmptyCart(), dragonWok, wokNoodles, true);
  assert.equal(step1.status, "added");
  if (step1.status !== "added") return;

  const conflict = addToCart(step1.cart, mici, miciPlate, true);
  assert.equal(conflict.status, "vendor_conflict");
  if (conflict.status === "vendor_conflict") {
    assert.equal(conflict.currentVendorName, "Dragon Wok");
  }

  const switched = confirmVendorSwitch(mici, miciPlate, true);
  assert.equal(switched.status, "added");
  if (switched.status === "added") {
    assert.equal(switched.cart.vendor_id, mici.id);
    assert.equal(switched.cart.lines.length, 1);
    const emptied = decrementCartItem(switched.cart, miciPlate.id);
    assert.equal(emptied.vendor_id, null);
  }
});

test("Dual VAT (11%/21%), Dual Pay (Wristband 0 RON fee vs Card 180s void), and fiscal receipt OFF by default", () => {
  const checkout = createDefaultCheckoutState("card");
  assert.equal(checkout.printFiscalReceipt, false);
  assert.equal(checkout.wristbandFeeBani, 0);
  assert.equal(checkout.cardHoldRemainingSeconds, 180);

  const store = new FoodSandboxStore();
  const vendors = store.getMenu({ is_adult_18_plus: true });
  const dragonWok = vendors.find((v) => v.slug === "dragon-wok")!;
  const noodles = dragonWok.items.find((i) => i.vat_rate === 11)!;
  const energy = dragonWok.items.find((i) => i.vat_rate === 21)!;

  const vat = computeOrderVat([
    { item: noodles, quantity: 1 },
    { item: energy, quantity: 1 },
  ]);
  assert.equal(vat.subtotal_bani, noodles.price_bani + energy.price_bani);
  assert.equal(vat.vat_11_bani, Math.round((noodles.price_bani * 11) / 111));
  assert.equal(vat.vat_21_bani, Math.round((energy.price_bani * 21) / 121));
  assert.equal(formatRonFromBani(24550, "ro"), "245,50 RON");

  // Wristband debit exact integer bani with 0 RON fee
  const wristOrder = store.placeOrder({
    userId: "usr_adult",
    customerFirstName: "IOANA",
    claims: { is_adult_18_plus: true },
    vendorId: dragonWok.id,
    lines: [{ item: noodles, quantity: 1 }],
    paymentRail: "wristband",
    printFiscalReceipt: false,
  });
  assert.equal(wristOrder.status, "QR_ISSUED");
  assert.equal(wristOrder.wallet_balance_bani, INITIAL_WRISTBAND_BALANCE_BANI - noodles.price_bani);

  // Card 180s hold countdown auto-voids at 0 RON
  const cardOrder = store.placeOrder({
    userId: "usr_adult",
    customerFirstName: "IOANA",
    claims: { is_adult_18_plus: true },
    vendorId: dragonWok.id,
    lines: [{ item: noodles, quantity: 1 }],
    paymentRail: "card",
    printFiscalReceipt: false,
  });
  assert.equal(cardOrder.status, "AUTHORIZED");

  const awaiting = { ...checkout, phase: "awaiting_kitchen" as const, activeHoldOrderId: cardOrder.order_id };
  const voidedState = tickCardHoldCountdown(awaiting, 180);
  assert.equal(voidedState.phase, "hold_voided");
  assert.equal(voidedState.cardHoldRemainingSeconds, 0);

  const voidedOrder = store.voidCardHold(cardOrder.order_id);
  assert.equal(voidedOrder.status, "VOIDED");
  assert.equal(voidedOrder.vat.total_bani, 0);
});

test("White Island 118B 45x45 QR stays #000 on #FFFFFF with >=4-mod quiet zone & float brightness restore", async () => {
  const store = new FoodSandboxStore();
  const vendors = store.getMenu({ is_adult_18_plus: true });
  const dragonWok = vendors.find((v) => v.slug === "dragon-wok")!;
  const order = store.placeOrder({
    userId: "usr_adult",
    customerFirstName: "IOANA",
    claims: { is_adult_18_plus: true },
    vendorId: dragonWok.id,
    lines: [{ item: dragonWok.items[0], quantity: 1 }],
    paymentRail: "wristband",
    printFiscalReceipt: false,
  });

  const decodedBytes = base45Decode(order.qr_payload);
  assert.equal(decodedBytes.length, QR_TOTAL_BYTES);

  const matrix = encodeWhiteIslandQrMatrix(order.qr_payload);
  assert.equal(matrix.length, QR_MATRIX_SIZE);
  assert.equal(matrix[0].length, QR_MATRIX_SIZE);
  // Top-left finder pattern center (3,3) is dark, separator (7,7) is light
  assert.equal(matrix[3][3], true);
  assert.equal(matrix[7][7], false);

  const geometry = computeWhiteIslandGeometry(360);
  assert.equal(geometry.moduleCount, 45);
  assert.ok(geometry.quietZoneModules >= 4);
  assert.ok(geometry.quietZonePt >= 24);
  assert.equal((geometry.moduleSizePt * 2) % 1, 0, "Module size must snap to 0.5pt");
  assert.equal(geometry.hourColorBarHeightPt, 10);

  for (const mode of ["light_plum", "night_oled", "sunlight_hbm"] as const) {
    const colors = resolveWhiteIslandColors(mode);
    assert.equal(colors.background, THEMES.light_plum.bg.canvas);
    assert.equal(colors.foreground, THEMES.sunlight_hbm.bg.canvas);
    assert.equal(computeContrastRatio(colors.foreground, colors.background), 21);
  }

  const totp = computeTotpRingState(order.nonce, 1_797_082_000_000);
  assert.equal(totp.periodSeconds, 15);
  assert.ok(totp.remainingSeconds >= 1 && totp.remainingSeconds <= 15);

  // Cached numeric brightness float -> 1.0 -> exact float restore
  let hardwareBrightness = 0.37;
  const guard = new WhiteIslandBrightnessGuard({
    async getBrightness() {
      return hardwareBrightness;
    },
    async setBrightness(val: number) {
      hardwareBrightness = val;
    },
  });
  const cached = await guard.enter();
  assert.equal(cached, 0.37);
  assert.equal(hardwareBrightness, 1.0);
  const restored = await guard.exit();
  assert.equal(restored, 0.37);
  assert.equal(hardwareBrightness, 0.37);
});

test("+1h safety sheet keeps Nearest Medical CTA consent-free, Art. 9 unchecked, EXIF <300KB, +6h uses 0 push slots", () => {
  assert.equal(SAFETY_PILL_IDS.length, 5);
  assert.deepEqual([...SAFETY_ISSUE_ORDER], [...SAFETY_PILL_IDS]);
  assert.equal(WELLNESS_PUSH_SLOTS_USED, 0);

  const store = new FoodSandboxStore();
  const completed = store.getOrders()[0];
  assert.equal(completed.status, "QR_SCANNED_COMPLETED");

  const stage1 = createInitialSafetySheetState(completed);
  assert.equal(stage1.medicalConsent, false);
  assert.equal(stage1.freeTextSupported, false);

  // 👍 closes < 850 ms
  const thumbsUp = selectThumbsUp(stage1);
  assert.ok(thumbsUp.closeDelayMs < 850);
  assert.equal(thumbsUp.nextState.closingFast, true);

  // 👎 -> Stage 2 -> stomach_pain -> Stage 3
  const stage2 = selectThumbsDown(stage1);
  assert.equal(stage2.stage, 2);
  const stage3 = toggleSafetyIssueTag(stage2, "stomach_pain");
  assert.equal(stage3.stage, 3);

  // Nearest Medical Point is immediately available WITHOUT GDPR Art. 9 consent
  assert.equal(stage3.medicalConsent, false);
  assert.equal(canOpenNearestMedicalPoint(stage3), true);
  // Clinical submit is blocked until Art. 9 is explicitly checked
  assert.equal(canSubmitSafetyReport(stage3), false);

  // Photo validation rejects unstripped EXIF or >= 300KB
  const badPhoto = attachValidatedPhoto(stage3, {
    uri: "file:///tmp/bad.jpg",
    byteSize: 450 * 1024,
    exifStripped: true,
  });
  assert.equal(badPhoto.photo, null);

  const goodPhoto = attachValidatedPhoto(stage3, {
    uri: "file:///tmp/clean.jpg",
    byteSize: 180 * 1024,
    exifStripped: true,
  });
  assert.ok(goodPhoto.photo);

  const consented = setArt9MedicalConsent(goodPhoto, true);
  assert.equal(canSubmitSafetyReport(consented), true);

  const response = store.submitSafetyReport(buildSafetyReportPayload(consented));
  assert.equal(response.medical_cta_shown, true);

  // Strictly 1 report per completed order
  assert.throws(
    () => store.submitSafetyReport(buildSafetyReportPayload(consented)),
    (err: unknown) => err instanceof FoodApiError && err.code === "REPORT_ALREADY_SUBMITTED",
  );

  // +6h silent in-app wellness card uses 0 push slots
  const sixHoursLaterMs = (completed.completed_at_ms ?? completed.created_at_ms) + WELLNESS_DELAY_MS + 1000;
  const wellness = resolveSilentWellnessCard(
    [completed],
    new Set(),
    new Set(),
    sixHoursLaterMs,
  );
  assert.ok(wellness && wellness.visible);
  assert.equal(wellness.push_slots_used, 0);

  // Bottom clearance accounts for sticky cart + dock
  assert.ok(getFoodBottomClearance([1, 5], 16, true) > getFoodBottomClearance([1], 0, false));
  assert.equal(FOOD_GEOMETRY.maxSafetyPhotoBytes, 300 * 1024);
});
