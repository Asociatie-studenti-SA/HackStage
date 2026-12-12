import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { ENABLED_TIERS } from "../../../packages/shared/src/index.ts";
import {
  bytesToHex,
  ed25519PublicKey,
  encodeSignedQr,
  sha256,
  utf8,
  type SignQrInput,
} from "../../../packages/shared/src/food/qrCodec.ts";
import {
  buildKdsCameraConfig,
  formatManualOrderCode,
  InMemoryRedeemedNonceStore,
  isKdsRoleAllowed,
  KDS_AUTO_DISMISS_MS,
  KDS_CAMERA_RESOLUTION,
  KDS_CODE_TYPES,
  KDS_COPY,
  KDS_SCAN_LOCK_MS,
  KDS_TORCH_BUTTON_PT,
  KdsController,
  KdsScanLock,
  resolveKdsAccess,
  SqliteRedeemedNonceStore,
  type KdsSqliteDatabase,
} from "../src/features/vendor/kdsEngine.ts";
import { getKdsPalette, KDS_FLOOD_ANIMATION, KDS_GEOMETRY } from "../src/features/vendor/tokensAdapter.ts";
import { getKdsSandboxPubkey, KDS_SANDBOX_PUBKEY_HEX } from "../src/features/vendor/sandboxKey.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const mobileRoot = path.resolve(here, "..");
const repoRoot = path.resolve(mobileRoot, "..", "..");

const SEED = sha256(utf8("kds-test-seed"));
const PUB = ed25519PublicKey(SEED);
const NOW_MS = 1_797_000_000_000;
const NOW_SEC = Math.floor(NOW_MS / 1000);

function makeQr(overrides: Partial<SignQrInput> = {}): string {
  return encodeSignedQr(
    {
      ageCheckRequired: false,
      laneId: 1,
      kid: 1,
      orderId: "ord_408",
      vendorId: "ven_mcd",
      userId: "usr_ioana",
      itemsHashHex: "ab".repeat(32),
      nonce: `nonce_${Math.random()}`,
      expEpochSec: NOW_SEC + 900,
      ...overrides,
    },
    SEED,
  ).qrPayloadBase45;
}

function makeController(extra: Partial<ConstructorParameters<typeof KdsController>[0]> = {}) {
  return new KdsController({
    publicKey32: PUB,
    laneId: 1,
    vendorId: "ven_mcd",
    nonceStore: new InMemoryRedeemedNonceStore(),
    ...extra,
  });
}

test("role guard: only vendor / wbt_ops / admin, and only once Tier 5 is on", () => {
  for (const role of ["vendor", "wbt_ops", "admin"]) {
    assert.equal(isKdsRoleAllowed(role), true, role);
    assert.deepEqual(resolveKdsAccess(role, [1, 2, 3, 4, 5]), { allowed: true, redirectTo: null, reason: null });
  }
  for (const role of ["attendee", "artist_manager", "", null, undefined]) {
    assert.equal(isKdsRoleAllowed(role), false, String(role));
    const d = resolveKdsAccess(role, [1, 2, 3, 4, 5]);
    assert.equal(d.allowed, false);
    assert.equal(d.reason, "ROLE_FORBIDDEN");
    assert.equal(d.redirectTo, "/");
  }
  const tierOff = resolveKdsAccess("admin", [1]);
  assert.equal(tierOff.allowed, false);
  assert.equal(tierOff.reason, "TIER_DISABLED");
  assert.equal(tierOff.redirectTo, "/");
});

test("ENABLED_TIERS unlocks [1..6] on main", () => {
  assert.deepEqual([...ENABLED_TIERS], [1, 2, 3, 4, 5, 6]);
});

test("VisionCamera binds exclusively ['qr-code'], 'preview', focus isActive, 1200 ms lock, 56 pt torch", () => {
  assert.deepEqual([...KDS_CODE_TYPES], ["qr-code"]);
  assert.equal(Object.isFrozen(KDS_CODE_TYPES), true);
  assert.equal(KDS_CAMERA_RESOLUTION, "preview");
  assert.equal(KDS_SCAN_LOCK_MS, 1200);
  assert.equal(KDS_TORCH_BUTTON_PT, 56);
  assert.equal(KDS_GEOMETRY.torchButtonPt, 56);

  const on = buildKdsCameraConfig({ screenFocused: true, appForeground: true, torchOn: true });
  assert.deepEqual([...on.codeTypes], ["qr-code"]);
  assert.equal(on.resolution, "preview");
  assert.equal(on.isActive, true);
  assert.equal(on.torch, "on");
  assert.equal(buildKdsCameraConfig({ screenFocused: false, appForeground: true, torchOn: false }).isActive, false);
  assert.equal(buildKdsCameraConfig({ screenFocused: true, appForeground: false, torchOn: false }).isActive, false);
});

test("1200 ms scan lock debounces repeated camera frames", () => {
  const lock = new KdsScanLock();
  assert.equal(lock.tryAcquire(0), true);
  assert.equal(lock.tryAcquire(600), false);
  assert.equal(lock.tryAcquire(1199), false);
  assert.equal(lock.tryAcquire(1200), true);

  const kds = makeController();
  const qr = makeQr();
  assert.equal(kds.handleScan(qr, NOW_MS).kind, "FLOOD");
  assert.equal(kds.handleScan(qr, NOW_MS + 300).kind, "IGNORED_LOCKED");
});

test("valid adult order: static GREEN, nonce burned, auto-dismisses", () => {
  const store = new InMemoryRedeemedNonceStore();
  const kds = makeController({ nonceStore: store });
  const out = kds.handleScan(makeQr(), NOW_MS, 408);
  assert.equal(out.kind, "FLOOD");
  if (out.kind !== "FLOOD") return;
  assert.equal(out.flood.tone, "GREEN");
  assert.equal(out.flood.title, KDS_COPY.ro.pickedUp);
  assert.equal(out.flood.detail, "GHIȘEU A");
  assert.equal(out.flood.orderCode, formatManualOrderCode(408));
  assert.equal(out.flood.requiresManualDismiss, false);
  assert.equal(out.flood.autoDismissAfterMs, KDS_AUTO_DISMISS_MS);
  assert.equal(store.size(), 1);
  assert.equal(kds.shouldAutoDismiss(NOW_MS + KDS_AUTO_DISMISS_MS), true);
  assert.equal(kds.dismiss(NOW_MS + KDS_AUTO_DISMISS_MS), true);
  assert.equal(kds.flood.tone, "IDLE");
});

test("AMBER 18+ flood never auto-dismisses and blocks further scans until staff decides", () => {
  const store = new InMemoryRedeemedNonceStore();
  const kds = makeController({ nonceStore: store });
  const out = kds.handleScan(makeQr({ ageCheckRequired: true }), NOW_MS);
  assert.equal(out.kind, "FLOOD");
  assert.equal(kds.flood.tone, "AMBER");
  assert.equal(kds.flood.title, "VERIFICĂ BRĂȚARA 18+");
  assert.equal(kds.flood.requiresManualDismiss, true);
  assert.equal(kds.flood.autoDismissAfterMs, null);
  assert.equal(store.size(), 0, "nonce is not burned before the wristband check");

  // Timers and taps cannot clear it, however long it sits there.
  assert.equal(kds.shouldAutoDismiss(NOW_MS + 60 * 60 * 1000), false);
  assert.equal(kds.dismiss(NOW_MS + 60 * 60 * 1000), false);
  assert.equal(kds.flood.tone, "AMBER");
  assert.equal(kds.handleScan(makeQr(), NOW_MS + 5000).kind, "IGNORED_AMBER_PENDING");
  assert.equal(kds.handleManualEntry(408, NOW_MS + 5000).kind, "IGNORED_AMBER_PENDING");

  const green = kds.confirmAgeVerified(NOW_MS + 6000);
  assert.equal(green.tone, "GREEN");
  assert.equal(store.size(), 1);
});

test("AMBER refuse clears without burning the nonce", () => {
  const store = new InMemoryRedeemedNonceStore();
  const kds = makeController({ nonceStore: store });
  kds.handleScan(makeQr({ ageCheckRequired: true }), NOW_MS);
  assert.equal(kds.refuseAgeCheck(NOW_MS + 1000).tone, "IDLE");
  assert.equal(store.size(), 0);
});

test("replayed nonce triggers static RED RIDICAT DEJA", () => {
  const kds = makeController();
  const qr = makeQr({ nonce: "nonce_fixed" });
  assert.equal(kds.handleScan(qr, NOW_MS).kind, "FLOOD");
  assert.equal(kds.flood.tone, "GREEN");
  kds.dismiss(NOW_MS + 3000);
  kds.handleScan(qr, NOW_MS + 4000);
  assert.equal(kds.flood.tone, "RED");
  assert.equal(kds.flood.title, "RIDICAT DEJA");
  assert.equal(kds.flood.errorCode, "NONCE_ALREADY_REDEEMED");
});

test("lane_id mismatch triggers static RED RIDICAT DEJA with the right window", () => {
  const kds = makeController({ laneId: 2 });
  kds.handleScan(makeQr({ laneId: 1 }), NOW_MS);
  assert.equal(kds.flood.tone, "RED");
  assert.equal(kds.flood.title, "RIDICAT DEJA");
  assert.equal(kds.flood.errorCode, "LANE_MISMATCH");
  assert.equal(kds.flood.detail, "Mergi la Ghișeul A");
});

test("forged, expired, foreign-vendor and garbage codes all flood RED", () => {
  const otherSeed = sha256(utf8("attacker"));
  const forged = encodeSignedQr(
    {
      ageCheckRequired: false, laneId: 1, kid: 1, orderId: "o", vendorId: "ven_mcd", userId: "u",
      itemsHashHex: "00".repeat(32), nonce: "n", expEpochSec: NOW_SEC + 900,
    },
    otherSeed,
  ).qrPayloadBase45;
  const cases: [string, string][] = [
    [forged, "INVALID_SIGNATURE"],
    [makeQr({ expEpochSec: NOW_SEC - 1 }), "QR_EXPIRED"],
    [makeQr({ vendorId: "ven_wok" }), "VENDOR_MISMATCH"],
    ["hello", "INVALID_QR_ENCODING"],
  ];
  let t = NOW_MS;
  for (const [payload, code] of cases) {
    const kds = makeController();
    kds.handleScan(payload, (t += 5000));
    assert.equal(kds.flood.tone, "RED", code);
    assert.equal(kds.flood.errorCode, code);
  }
});

test("manual #408 fallback verifies offline with the same rules", () => {
  const qr = makeQr({ nonce: "manual_nonce" });
  const kds = makeController({ manualOrders: [{ orderNumber: 408, qrPayload: qr }] });
  assert.equal(KDS_COPY.ro.manual, `Manual ${formatManualOrderCode(408)}`);
  kds.handleManualEntry(408, NOW_MS);
  assert.equal(kds.flood.tone, "GREEN");
  assert.equal(kds.flood.orderCode, formatManualOrderCode(408));
  kds.dismiss(NOW_MS + 3000);
  kds.handleManualEntry(408, NOW_MS + 4000);
  assert.equal(kds.flood.title, "RIDICAT DEJA");
  kds.dismiss(NOW_MS + 8000);
  kds.handleManualEntry(999, NOW_MS + 9000);
  assert.equal(kds.flood.tone, "RED");
  assert.equal(kds.flood.errorCode, "MANUAL_NOT_FOUND");
});

test("SQLite redeemed_nonces store burns atomically (INSERT OR IGNORE)", () => {
  const rows = new Map<string, number>();
  const sql: string[] = [];
  const db: KdsSqliteDatabase = {
    execSync: (s) => void sql.push(s),
    runSync: (_s, nonce) => {
      if (rows.has(String(nonce))) return { changes: 0 };
      rows.set(String(nonce), 1);
      return { changes: 1 };
    },
    getFirstSync: <T,>(s: string, nonce?: string | number) =>
      (s.includes("COUNT")
        ? { n: rows.size }
        : rows.has(String(nonce))
          ? { nonce_hex: String(nonce) }
          : null) as T | null,
  };
  const store = new SqliteRedeemedNonceStore(db);
  assert.match(sql[0] ?? "", /CREATE TABLE IF NOT EXISTS redeemed_nonces/);
  assert.equal(store.burn("aa", NOW_MS, 1), true);
  assert.equal(store.burn("aa", NOW_MS, 1), false);
  assert.equal(store.has("aa"), true);
  assert.equal(store.size(), 1);

  const kds = makeController({ nonceStore: store });
  const qr = makeQr({ nonce: "sqlite_nonce" });
  kds.handleScan(qr, NOW_MS);
  assert.equal(kds.flood.tone, "GREEN");
  kds.dismiss(NOW_MS + 3000);
  kds.handleScan(qr, NOW_MS + 4000);
  assert.equal(kds.flood.title, "RIDICAT DEJA");
});

test("tablet holds only a 32-byte public key that matches the sandbox signer", () => {
  assert.equal(getKdsSandboxPubkey().length, 32);
  const serverSeed = sha256(utf8("stagebuddy:tier5:food:qr:sandbox:kid1"));
  assert.equal(bytesToHex(ed25519PublicKey(serverSeed)), KDS_SANDBOX_PUBKEY_HEX);
  assert.throws(() => makeController({ publicKey32: new Uint8Array(31) }), RangeError);
});

test("floods are static and come from shared tokens", () => {
  assert.equal(KDS_FLOOD_ANIMATION, "none");
  const p = getKdsPalette();
  for (const tone of ["GREEN", "AMBER", "RED"] as const) {
    assert.ok(p.floods[tone].background.length > 0);
    assert.notEqual(p.floods[tone].background, p.floods[tone].ink);
  }
  assert.notEqual(p.floods.GREEN.background, p.floods.AMBER.background);
  assert.notEqual(p.floods.AMBER.background, p.floods.RED.background);
});

test("source hygiene: no raw hex, className=, expo-av, Turkish cedillas or all-formats", () => {
  const files = [
    path.join(mobileRoot, "app", "vendor-scan.tsx"),
    ...fs
      .readdirSync(path.join(mobileRoot, "src", "features", "vendor"))
      .map((f) => path.join(mobileRoot, "src", "features", "vendor", f)),
  ];
  const cedillas = new RegExp("[\\u015E\\u015F\\u0162\\u0163]");
  for (const file of files) {
    const src = fs.readFileSync(file, "utf8");
    const rel = path.relative(repoRoot, file);
    assert.doesNotMatch(src, /(?<![\w&])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?!\w)/i, `${rel} raw hex`);
    assert.doesNotMatch(src, /\bclassName\s*=/, `${rel} className=`);
    assert.doesNotMatch(src, /["'`]expo-av/, `${rel} expo-av`);
    assert.doesNotMatch(src, cedillas, `${rel} cedilla`);
    assert.doesNotMatch(src, /all-formats/, `${rel} all-formats`);
  }
  const screen = fs.readFileSync(path.join(mobileRoot, "src", "features", "vendor", "VendorScanScreen.tsx"), "utf8");
  assert.match(screen, /StyleSheet\.create/);
  assert.match(screen, /useObjectOutput/);
  assert.doesNotMatch(screen, /useCodeScanner/);
});
