import { getRouteGuardRedirect } from "../../../../../packages/shared/src/index.ts";
import {
  verifyQrOffline,
  WHITE_ISLAND_OPTICAL_SPECS,
  type QrOfflineVerifyFailureCode,
  type QrHeaderFields,
} from "../../../../../packages/shared/src/food/qrCodec.ts";
import type { KdsFloodTone } from "./tokensAdapter.ts";

/**
 * Vendor KDS scanner engine (docs/SPEC.md Section 10.2, Skill 02).
 *
 * Pure TypeScript, no native imports, so it runs under `node --test` and on Hermes:
 * - role guard (vendor / wbt_ops / admin) on top of the Tier 5 route gate;
 * - VisionCamera config locked to ['qr-code'], 'preview' resolution, 1200 ms lock;
 * - offline 32-byte Ed25519 verify + redeemed_nonces burn + lane_id partition;
 * - static GREEN / AMBER / RED floods, where AMBER 18+ never auto-dismisses.
 */

export type KdsLocale = "ro" | "en";

// ---------------------------------------------------------------------------
// Access: Tier 5 route gate + role guard
// ---------------------------------------------------------------------------

export const KDS_ROUTE_PATH = "/vendor-scan";
export const KDS_ALLOWED_ROLES = ["vendor", "wbt_ops", "admin"] as const;
export type KdsRole = (typeof KDS_ALLOWED_ROLES)[number];

export function isKdsRoleAllowed(role: string | null | undefined): role is KdsRole {
  return typeof role === "string" && (KDS_ALLOWED_ROLES as readonly string[]).includes(role);
}

export type KdsAccessDecision =
  | { readonly allowed: true; readonly redirectTo: null; readonly reason: null }
  | {
      readonly allowed: false;
      readonly redirectTo: string;
      readonly reason: "TIER_DISABLED" | "ROLE_FORBIDDEN";
    };

/** Tier gate first (ENABLED_TIERS), then the role guard. Attendees never see the KDS. */
export function resolveKdsAccess(
  role: string | null | undefined,
  enabledTiers: readonly number[],
): KdsAccessDecision {
  const tierRedirect = getRouteGuardRedirect(KDS_ROUTE_PATH, enabledTiers);
  if (tierRedirect) {
    return { allowed: false, redirectTo: tierRedirect, reason: "TIER_DISABLED" };
  }
  if (!isKdsRoleAllowed(role)) {
    return { allowed: false, redirectTo: "/", reason: "ROLE_FORBIDDEN" };
  }
  return { allowed: true, redirectTo: null, reason: null };
}

// ---------------------------------------------------------------------------
// Camera configuration (VisionCamera)
// ---------------------------------------------------------------------------

/** Exactly one barcode format: QR only, never a catch-all format list. */
export const KDS_CODE_TYPES = Object.freeze(["qr-code"] as const);
export const KDS_CAMERA_RESOLUTION = "preview" as const;
export const KDS_SCAN_LOCK_MS = WHITE_ISLAND_OPTICAL_SPECS.kdsScanLockMs;
export const KDS_TORCH_BUTTON_PT = WHITE_ISLAND_OPTICAL_SPECS.torchButtonPt;
/** GREEN and RED clear on their own after this; AMBER never does. */
export const KDS_AUTO_DISMISS_MS = 2500;

export interface KdsCameraConfig {
  readonly codeTypes: readonly ["qr-code"];
  readonly resolution: "preview";
  readonly isActive: boolean;
  readonly scanLockMs: number;
  readonly torch: "on" | "off";
}

/** Camera only runs while the screen is focused and the app is in the foreground. */
export function buildKdsCameraConfig(params: {
  readonly screenFocused: boolean;
  readonly appForeground: boolean;
  readonly torchOn: boolean;
}): KdsCameraConfig {
  return {
    codeTypes: KDS_CODE_TYPES,
    resolution: KDS_CAMERA_RESOLUTION,
    isActive: params.screenFocused && params.appForeground,
    scanLockMs: KDS_SCAN_LOCK_MS,
    torch: params.torchOn ? "on" : "off",
  };
}

/** 1200 ms debounce: one physical QR in front of the lens yields one verification. */
export class KdsScanLock {
  private lastAcceptedMs = Number.NEGATIVE_INFINITY;
  private readonly lockMs: number;

  constructor(lockMs: number = KDS_SCAN_LOCK_MS) {
    this.lockMs = lockMs;
  }

  tryAcquire(nowMs: number): boolean {
    if (nowMs - this.lastAcceptedMs < this.lockMs) {
      return false;
    }
    this.lastAcceptedMs = nowMs;
    return true;
  }

  reset(): void {
    this.lastAcceptedMs = Number.NEGATIVE_INFINITY;
  }
}

// ---------------------------------------------------------------------------
// redeemed_nonces burn store (SQLite on device, in-memory in tests / fallback)
// ---------------------------------------------------------------------------

export interface RedeemedNonceStore {
  has(nonceHex: string): boolean;
  /** Returns false when the nonce was already burned (atomic insert-or-ignore). */
  burn(nonceHex: string, redeemedAtMs: number, laneId: number): boolean;
  size(): number;
}

export class InMemoryRedeemedNonceStore implements RedeemedNonceStore {
  private readonly burned = new Map<string, { readonly at: number; readonly lane: number }>();

  has(nonceHex: string): boolean {
    return this.burned.has(nonceHex);
  }

  burn(nonceHex: string, redeemedAtMs: number, laneId: number): boolean {
    if (this.burned.has(nonceHex)) {
      return false;
    }
    this.burned.set(nonceHex, { at: redeemedAtMs, lane: laneId });
    return true;
  }

  size(): number {
    return this.burned.size;
  }
}

/** Minimal subset of the expo-sqlite synchronous API the KDS needs. */
export interface KdsSqliteDatabase {
  execSync(sql: string): void;
  runSync(sql: string, ...params: (string | number)[]): { readonly changes: number };
  getFirstSync<T>(sql: string, ...params: (string | number)[]): T | null;
}

export const REDEEMED_NONCES_DDL =
  "CREATE TABLE IF NOT EXISTS redeemed_nonces (" +
  "nonce_hex TEXT PRIMARY KEY NOT NULL, " +
  "redeemed_at_ms INTEGER NOT NULL, " +
  "lane_id INTEGER NOT NULL)";

export class SqliteRedeemedNonceStore implements RedeemedNonceStore {
  private readonly db: KdsSqliteDatabase;

  constructor(db: KdsSqliteDatabase) {
    this.db = db;
    this.db.execSync(REDEEMED_NONCES_DDL);
  }

  has(nonceHex: string): boolean {
    const row = this.db.getFirstSync<{ readonly nonce_hex: string }>(
      "SELECT nonce_hex FROM redeemed_nonces WHERE nonce_hex = ?",
      nonceHex,
    );
    return row !== null && row !== undefined;
  }

  burn(nonceHex: string, redeemedAtMs: number, laneId: number): boolean {
    const result = this.db.runSync(
      "INSERT OR IGNORE INTO redeemed_nonces (nonce_hex, redeemed_at_ms, lane_id) VALUES (?, ?, ?)",
      nonceHex,
      Math.trunc(redeemedAtMs),
      Math.trunc(laneId),
    );
    return result.changes > 0;
  }

  size(): number {
    const row = this.db.getFirstSync<{ readonly n: number }>(
      "SELECT COUNT(*) AS n FROM redeemed_nonces",
    );
    return row?.n ?? 0;
  }
}

/** Read-only view so verifyQrOffline can check replay against the persistent store. */
function nonceSetView(store: RedeemedNonceStore): ReadonlySet<string> {
  return { has: (v: string) => store.has(v) } as unknown as ReadonlySet<string>;
}

// ---------------------------------------------------------------------------
// Copy (RO uses comma-below glyphs only)
// ---------------------------------------------------------------------------

const HASH = String.fromCharCode(35);

export function formatManualOrderCode(orderNumber: number): string {
  return `${HASH}${Math.max(0, Math.trunc(orderNumber))}`;
}

export function laneLetter(laneId: number): string {
  const safe = Math.max(0, Math.trunc(laneId));
  return String.fromCharCode(65 + (safe > 0 ? (safe - 1) % 26 : 0));
}

export const KDS_COPY = {
  ro: {
    screenTitle: "Scanare comenzi",
    torch: "Lanternă",
    manual: `Manual ${HASH}408`,
    manualPrompt: "Număr comandă",
    manualSubmit: "Verifică",
    idleHint: "Arată codul QR în fața camerei",
    pickedUp: "Comandă ridicată",
    window: (lane: number) => `GHIȘEU ${laneLetter(lane)}`,
    ageCheck: "VERIFICĂ BRĂȚARA 18+",
    ageCheckDetail: "Confirmă brățara 18+ înainte de predare",
    ageConfirm: "Brățară 18+ verificată",
    ageRefuse: "Refuză predarea",
    alreadyPicked: "RIDICAT DEJA",
    wrongWindow: (lane: number) => `Mergi la Ghișeul ${laneLetter(lane)}`,
    replayDetail: "Codul a fost deja folosit",
    invalid: "COD INVALID",
    expired: "COD EXPIRAT",
    otherVendor: "COMANDĂ PENTRU ALT STAND",
    notFound: "Comandă negăsită",
    forbidden: "Acces doar pentru personal",
    cameraDenied: "Permite accesul la cameră",
  },
  en: {
    screenTitle: "Order scanner",
    torch: "Torch",
    manual: `Manual ${HASH}408`,
    manualPrompt: "Order number",
    manualSubmit: "Verify",
    idleHint: "Hold the QR code up to the camera",
    pickedUp: "Order picked up",
    window: (lane: number) => `WINDOW ${laneLetter(lane)}`,
    ageCheck: "CHECK 18+ WRISTBAND",
    ageCheckDetail: "Confirm the 18+ wristband before handing over",
    ageConfirm: "18+ wristband checked",
    ageRefuse: "Refuse hand-over",
    alreadyPicked: "ALREADY PICKED UP",
    wrongWindow: (lane: number) => `Go to Window ${laneLetter(lane)}`,
    replayDetail: "This code was already used",
    invalid: "INVALID CODE",
    expired: "CODE EXPIRED",
    otherVendor: "ORDER FOR ANOTHER STALL",
    notFound: "Order not found",
    forbidden: "Staff only",
    cameraDenied: "Allow camera access",
  },
} as const;

// ---------------------------------------------------------------------------
// Flood state machine
// ---------------------------------------------------------------------------

export interface KdsFloodState {
  readonly tone: KdsFloodTone;
  readonly title: string;
  readonly detail: string | null;
  readonly orderCode: string | null;
  /** True for AMBER: only an explicit staff action clears it. */
  readonly requiresManualDismiss: boolean;
  /** null means "never auto-dismiss". */
  readonly autoDismissAfterMs: number | null;
  readonly errorCode: QrOfflineVerifyFailureCode | "MANUAL_NOT_FOUND" | null;
  readonly nonceHex: string | null;
  readonly laneId: number | null;
  readonly shownAtMs: number;
}

export interface KdsManualOrder {
  readonly orderNumber: number;
  readonly qrPayload: string;
}

export interface KdsControllerOptions {
  /** Cached 32-byte Ed25519 public key (the only key material on the tablet). */
  readonly publicKey32: Uint8Array;
  readonly laneId: number;
  readonly vendorId?: string;
  readonly nonceStore: RedeemedNonceStore;
  readonly locale?: KdsLocale;
  readonly scanLockMs?: number;
  /** Offline order index for the manual order-number fallback (order_number -> QR payload). */
  readonly manualOrders?: readonly KdsManualOrder[];
}

export type KdsScanOutcome =
  | { readonly kind: "IGNORED_LOCKED" }
  | { readonly kind: "IGNORED_AMBER_PENDING" }
  | { readonly kind: "FLOOD"; readonly flood: KdsFloodState };

function idleFlood(nowMs: number): KdsFloodState {
  return {
    tone: "IDLE",
    title: "",
    detail: null,
    orderCode: null,
    requiresManualDismiss: false,
    autoDismissAfterMs: null,
    errorCode: null,
    nonceHex: null,
    laneId: null,
    shownAtMs: nowMs,
  };
}

export class KdsController {
  private readonly options: KdsControllerOptions;
  private readonly lock: KdsScanLock;
  private readonly manualIndex: Map<number, string>;
  private current: KdsFloodState;
  private pendingAmber: { readonly nonceHex: string; readonly fields: QrHeaderFields; readonly orderCode: string | null } | null =
    null;

  constructor(options: KdsControllerOptions) {
    if (options.publicKey32.length !== 32) {
      throw new RangeError("KDS public key must be exactly 32 bytes");
    }
    this.options = options;
    this.lock = new KdsScanLock(options.scanLockMs ?? KDS_SCAN_LOCK_MS);
    this.manualIndex = new Map((options.manualOrders ?? []).map((o) => [o.orderNumber, o.qrPayload]));
    this.current = idleFlood(0);
  }

  get flood(): KdsFloodState {
    return this.current;
  }

  private get copy() {
    return KDS_COPY[this.options.locale ?? "ro"];
  }

  /** Camera callback path: debounced by the 1200 ms lock. */
  handleScan(qrPayload: string, nowMs: number, orderNumber: number | null = null): KdsScanOutcome {
    if (this.pendingAmber) {
      return { kind: "IGNORED_AMBER_PENDING" };
    }
    if (!this.lock.tryAcquire(nowMs)) {
      return { kind: "IGNORED_LOCKED" };
    }
    return { kind: "FLOOD", flood: this.evaluate(qrPayload, nowMs, orderNumber) };
  }

  /** Manual order-number fallback (e.g. 408): verified with the same offline rules. */
  handleManualEntry(orderNumber: number, nowMs: number): KdsScanOutcome {
    if (this.pendingAmber) {
      return { kind: "IGNORED_AMBER_PENDING" };
    }
    const payload = this.manualIndex.get(Math.trunc(orderNumber));
    if (!payload) {
      this.current = {
        ...idleFlood(nowMs),
        tone: "RED",
        title: this.copy.notFound,
        detail: formatManualOrderCode(orderNumber),
        orderCode: formatManualOrderCode(orderNumber),
        autoDismissAfterMs: KDS_AUTO_DISMISS_MS,
        errorCode: "MANUAL_NOT_FOUND",
      };
      return { kind: "FLOOD", flood: this.current };
    }
    return { kind: "FLOOD", flood: this.evaluate(payload, nowMs, Math.trunc(orderNumber)) };
  }

  private evaluate(qrPayload: string, nowMs: number, orderNumber: number | null): KdsFloodState {
    const copy = this.copy;
    const orderCode = orderNumber === null ? null : formatManualOrderCode(orderNumber);
    const result = verifyQrOffline(qrPayload, this.options.publicKey32, {
      expectedLaneId: this.options.laneId,
      expectedVendorId: this.options.vendorId,
      nowEpochSec: Math.floor(nowMs / 1000),
      redeemedNonces: nonceSetView(this.options.nonceStore),
      wristbandVerified18Plus: false,
    });

    if (!result.valid) {
      const base = {
        ...idleFlood(nowMs),
        tone: "RED" as const,
        orderCode,
        autoDismissAfterMs: KDS_AUTO_DISMISS_MS,
        errorCode: result.errorCode,
        laneId: result.fields?.laneId ?? null,
      };
      switch (result.errorCode) {
        case "NONCE_ALREADY_REDEEMED":
          this.current = { ...base, title: copy.alreadyPicked, detail: copy.replayDetail };
          break;
        case "LANE_MISMATCH":
          this.current = {
            ...base,
            title: copy.alreadyPicked,
            detail: copy.wrongWindow(result.fields?.laneId ?? 0),
          };
          break;
        case "QR_EXPIRED":
          this.current = { ...base, title: copy.expired, detail: null };
          break;
        case "VENDOR_MISMATCH":
          this.current = { ...base, title: copy.otherVendor, detail: null };
          break;
        default:
          this.current = { ...base, title: copy.invalid, detail: null };
      }
      return this.current;
    }

    if (result.kdsFlood === "AMBER") {
      this.pendingAmber = { nonceHex: result.nonceHex, fields: result.fields, orderCode };
      this.current = {
        ...idleFlood(nowMs),
        tone: "AMBER",
        title: copy.ageCheck,
        detail: copy.ageCheckDetail,
        orderCode,
        requiresManualDismiss: true,
        autoDismissAfterMs: null,
        nonceHex: result.nonceHex,
        laneId: result.fields.laneId,
      };
      return this.current;
    }

    return this.redeem(result.nonceHex, result.fields.laneId, orderCode, nowMs);
  }

  private redeem(nonceHex: string, laneId: number, orderCode: string | null, nowMs: number): KdsFloodState {
    const copy = this.copy;
    if (!this.options.nonceStore.burn(nonceHex, nowMs, laneId)) {
      this.current = {
        ...idleFlood(nowMs),
        tone: "RED",
        title: copy.alreadyPicked,
        detail: copy.replayDetail,
        orderCode,
        autoDismissAfterMs: KDS_AUTO_DISMISS_MS,
        errorCode: "NONCE_ALREADY_REDEEMED",
        laneId,
      };
      return this.current;
    }
    this.current = {
      ...idleFlood(nowMs),
      tone: "GREEN",
      title: copy.pickedUp,
      detail: copy.window(laneId),
      orderCode,
      autoDismissAfterMs: KDS_AUTO_DISMISS_MS,
      nonceHex,
      laneId,
    };
    return this.current;
  }

  /** Staff checked the 18+ wristband: burn the nonce and show GREEN. */
  confirmAgeVerified(nowMs: number): KdsFloodState {
    const pending = this.pendingAmber;
    if (!pending) {
      return this.current;
    }
    this.pendingAmber = null;
    return this.redeem(pending.nonceHex, pending.fields.laneId, pending.orderCode, nowMs);
  }

  /** Staff refused the hand-over: clear AMBER without burning, so the order stays open. */
  refuseAgeCheck(nowMs: number): KdsFloodState {
    if (!this.pendingAmber) {
      return this.current;
    }
    this.pendingAmber = null;
    this.current = idleFlood(nowMs);
    return this.current;
  }

  /**
   * Timer / tap-to-clear path. Refuses while AMBER is pending: the 18+ gate can only
   * be cleared through confirmAgeVerified or refuseAgeCheck.
   */
  dismiss(nowMs: number): boolean {
    if (this.pendingAmber || this.current.requiresManualDismiss) {
      return false;
    }
    this.current = idleFlood(nowMs);
    return true;
  }

  /** True once a GREEN/RED flood has been on screen for KDS_AUTO_DISMISS_MS. */
  shouldAutoDismiss(nowMs: number): boolean {
    const after = this.current.autoDismissAfterMs;
    if (after === null || this.current.requiresManualDismiss) {
      return false;
    }
    return nowMs - this.current.shownAtMs >= after;
  }
}
