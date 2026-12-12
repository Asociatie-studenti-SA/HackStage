/**
 * Deterministic in-memory Tier 5 "Mâncare" sandbox store (docs/SPEC.md Section 10).
 *
 * Active when SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (and Stripe keys) are
 * unset so every food Edge Function works 100% offline for cross-OS CI.
 *
 * Enforces: dual 11%/21% VAT, the 3-layer 18+ lock on alcohol AND energy
 * drinks, 1 order = 1 vendor atomicity, the 180s card auth/void hold, the
 * integer-bani double-entry wristband ledger, 118-byte Ed25519 White Island
 * QR issuance, offline lane_id / nonce double-pickup rejection, and the
 * 1-report-per-completed-order Art. 9 safety gate feeding the 3-signal
 * outbreak engine.
 */

import { EdgeHttpError } from "./http.ts";
import type { FoodAuthContext, FoodBackend, OrderLineInput } from "./contract.ts";
import { MEDICAL_ISSUE_TAGS } from "./validation.ts";
import {
  base45Encode,
  bytesToHex,
  concat,
  ed25519PublicKey,
  ed25519Sign,
  idToBytes,
  packHeader,
  sha256,
  utf8,
} from "./qr.ts";
import type {
  FoodMenuItemRow,
  FoodOrderItemRow,
  FoodOrderRow,
  FoodSafetyReportRow,
  FoodVendorRow,
  PaymentRail,
  StallOutbreakAlertRow,
  VatRate,
  WalletLedgerEntryRow,
  WristbandWalletRow,
} from "./types.ts";

/** Card auth hold auto-voids at 0 RON after this window (docs: 180s). */
export const CARD_HOLD_MS = 180_000;
/** A vendor wait beyond this surfaces the 3-stall Load Shedding strip. */
export const LOAD_SHED_WAIT_MIN = 35;
/** QR protocol version nibble for the current White Island format. */
export const QR_VERSION = 7;
/** Fixed sandbox signing key id (docs: kid). */
export const QR_KID = 1;
/** Issued QR lifetime (docs: exp); 15 minutes keeps the TOTP ring fresh. */
export const QR_TTL_SEC = 900;
/** Deterministic 32-byte Ed25519 seed for the offline sandbox signer. */
export const SANDBOX_QR_SEED: Uint8Array = sha256(utf8("stagebuddy:tier5:food:qr:sandbox:kid1"));

/** Signals-firing threshold that arms a stall for a 1-tap Ops halt. */
export const OUTBREAK_SIGNAL_THRESHOLD = 3;

const VENDOR_A = "vendor-dragon-wok";
const VENDOR_B = "vendor-mici-de-costinesti";

export interface MenuVendor {
  id: string;
  slug: string;
  name: string;
  cuisine: FoodVendorRow["cuisine"];
  accent_token: string;
  rating: number;
  prep_min: number;
  prep_max: number;
  zone_label: string;
  wait_minutes: number;
  has_offers: boolean;
  load_shedding: boolean;
  items: MenuItemView[];
}

export interface MenuItemView {
  id: string;
  name_i18n: { ro: string; en: string };
  price_bani: number;
  list_price_bani: number | null;
  discount_pct: number;
  vat_rate: VatRate;
  is_alcohol: boolean;
  is_energy_drink: boolean;
  is_available: boolean;
  /** True when hidden/dimmed behind the 18+ lock for this caller. */
  age_locked: boolean;
}

export interface FoodMenuResponse {
  mode: "sandbox" | "supabase";
  viewer_is_adult: boolean;
  vendors: MenuVendor[];
}

export interface OrderVatBreakdown {
  subtotal_bani: number;
  vat_11_bani: number;
  vat_21_bani: number;
  total_bani: number;
}

export interface FoodOrderResponse {
  mode: "sandbox" | "supabase";
  order_id: string;
  vendor_id: string;
  status: FoodOrderRow["status"];
  payment_rail: PaymentRail;
  lane_id: number;
  items_hash: string;
  nonce: string;
  qr_payload: string;
  print_fiscal_receipt: boolean;
  age_check_required: boolean;
  vat: OrderVatBreakdown;
  /** Card: epoch ms the 0 RON auto-void fires; null for wristband. */
  card_hold_expires_ms: number | null;
  /** Wristband: cleared balance after the double-entry debit; null for card. */
  wallet_balance_bani: number | null;
}

export interface QrRedeemResult {
  mode: "sandbox" | "supabase";
  order_id: string;
  vendor_id: string;
  status: FoodOrderRow["status"];
  /** Static non-strobing KDS flood color (docs: GREEN/AMBER/RED). */
  kds_flood: "GREEN" | "AMBER" | "RED";
  /** AMBER blocks auto-dismiss until the wristband 18+ check clears. */
  requires_manual_dismiss: boolean;
  age_check_required: boolean;
  message_i18n: { ro: string; en: string };
}

export interface SafetyReportResult {
  mode: "sandbox" | "supabase";
  report_id: string;
  order_id: string;
  vendor_id: string;
  medical_cta_shown: boolean;
  outbreak: {
    vendor_id: string;
    distinct_reporters: number;
    completed_orders: number;
    signal_a_binomial: boolean;
    signal_b_cusum: boolean;
    signal_c_fisher: boolean;
    signals_firing: number;
    stall_armed_for_halt: boolean;
  };
  message_i18n: { ro: string; en: string };
}

export interface FoodStoreOptions {
  now?: () => Date;
}

export class FoodSandboxStore implements FoodBackend {
  readonly mode = "sandbox" as const;

  private readonly now: () => Date;
  private readonly vendors = new Map<string, FoodVendorRow>();
  private readonly menuItems = new Map<string, FoodMenuItemRow>();
  private readonly orders = new Map<string, FoodOrderRow>();
  private readonly wallets = new Map<string, WristbandWalletRow>();
  private readonly ledger: WalletLedgerEntryRow[] = [];
  private readonly reports = new Map<string, FoodSafetyReportRow>();
  private readonly redeemedNonces = new Set<string>();
  private readonly redeemedLanes = new Set<string>();
  private readonly reportsByOrder = new Set<string>();
  private readonly outbreaks = new Map<string, StallOutbreakAlertRow>();
  /** Linked tickets: user_id -> age-verified bit (seed age gate). */
  private readonly linkedAdults = new Map<string, boolean>();
  private readonly walletByUser = new Map<string, string>();
  private sequence = 0;

  constructor(options: FoodStoreOptions = {}) {
    this.now = options.now ?? (() => new Date());
    this.seed();
  }

  // -- auth ------------------------------------------------------------------

  resolveAuth(request: Request, options: { required: boolean }): FoodAuthContext | null {
    const userId = extractUserIdLocal(request);
    if (!userId) {
      if (options.required) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      return null;
    }
    const headerAdult = request.headers.get("x-age-tier")?.trim().toUpperCase();
    const seededAdult = this.linkedAdults.get(userId);
    const isAdult =
      headerAdult === "18_PLUS_VERIFIED" ? true : headerAdult ? false : seededAdult ?? false;
    return { userId, isAdult18Plus: isAdult };
  }

  // -- menu ------------------------------------------------------------------

  getMenu(params: {
    auth: FoodAuthContext | null;
    vendorSlug: string | null;
    cuisine: string | null;
  }): FoodMenuResponse {
    const viewerIsAdult = params.auth?.isAdult18Plus ?? false;
    const vendors: MenuVendor[] = [];
    for (const vendor of this.vendors.values()) {
      if (params.vendorSlug && vendor.slug !== params.vendorSlug) {
        continue;
      }
      if (params.cuisine && params.cuisine !== "oferte" && vendor.cuisine !== params.cuisine) {
        continue;
      }
      if (params.cuisine === "oferte" && !vendor.has_offers) {
        continue;
      }
      vendors.push(this.toMenuVendor(vendor, viewerIsAdult));
    }
    vendors.sort((a, b) => a.slug.localeCompare(b.slug));
    return { mode: this.mode, viewer_is_adult: viewerIsAdult, vendors };
  }

  private toMenuVendor(vendor: FoodVendorRow, viewerIsAdult: boolean): MenuVendor {
    const items: MenuItemView[] = [];
    for (const item of this.menuItems.values()) {
      if (item.vendor_id !== vendor.id) {
        continue;
      }
      const restricted = item.is_alcohol || item.is_energy_drink;
      items.push({
        id: item.id,
        name_i18n: item.name_i18n,
        price_bani: item.price_bani,
        list_price_bani: item.list_price_bani,
        discount_pct: item.discount_pct,
        vat_rate: item.vat_rate,
        is_alcohol: item.is_alcohol,
        is_energy_drink: item.is_energy_drink,
        is_available: item.is_available,
        age_locked: restricted && !viewerIsAdult,
      });
    }
    items.sort((a, b) => a.id.localeCompare(b.id));
    return {
      id: vendor.id,
      slug: vendor.slug,
      name: vendor.name,
      cuisine: vendor.cuisine,
      accent_token: vendor.accent_token,
      rating: vendor.rating,
      prep_min: vendor.prep_min,
      prep_max: vendor.prep_max,
      zone_label: vendor.zone_label,
      wait_minutes: vendor.wait_minutes,
      has_offers: vendor.has_offers,
      load_shedding: vendor.wait_minutes > LOAD_SHED_WAIT_MIN,
      items,
    };
  }

  // -- order -----------------------------------------------------------------

  placeOrder(params: {
    auth: FoodAuthContext;
    vendorId: string;
    lines: OrderLineInput[];
    paymentRail: PaymentRail;
    printFiscalReceipt: boolean;
  }): FoodOrderResponse {
    const vendor = this.vendors.get(params.vendorId);
    if (!vendor) {
      throw new EdgeHttpError(404, "VENDOR_NOT_FOUND");
    }

    const orderItems: FoodOrderItemRow[] = [];
    let ageCheckRequired = false;
    for (const line of params.lines) {
      const item = this.menuItems.get(line.menu_item_id);
      if (!item) {
        throw new EdgeHttpError(404, "MENU_ITEM_NOT_FOUND", `Unknown item ${line.menu_item_id}`);
      }
      // 1 order = 1 vendor atomicity (docs: 10.1).
      if (item.vendor_id !== params.vendorId) {
        throw new EdgeHttpError(409, "MULTI_VENDOR_ORDER", "1 order = 1 vendor", {
          menu_item_id: item.id,
        });
      }
      if (!item.is_available) {
        throw new EdgeHttpError(409, "ITEM_UNAVAILABLE", `Item ${item.id} is unavailable`);
      }
      const restricted = item.is_alcohol || item.is_energy_drink;
      // 3-layer 18+ lock, server RPC layer (docs: Legea 61/1991 & 42/2024).
      if (restricted && !params.auth.isAdult18Plus) {
        throw new EdgeHttpError(403, "AGE_18_REQUIRED", "Blocked for minors & unverified Guests", {
          menu_item_id: item.id,
        });
      }
      if (restricted) {
        ageCheckRequired = true;
      }
      orderItems.push({
        menu_item_id: item.id,
        vendor_id: item.vendor_id,
        quantity: line.quantity,
        unit_price_bani: item.price_bani,
        vat_rate: item.vat_rate,
        is_alcohol: item.is_alcohol,
        is_energy_drink: item.is_energy_drink,
      });
    }

    const vat = computeVat(orderItems);
    const nowMs = this.now().getTime();
    const orderId = this.nextId("ord");
    const nonce = this.nextNonce();
    const laneId = this.laneForOrder();
    const itemsHash = computeItemsHash(orderItems);

    let cardHoldExpiresMs: number | null = null;
    let walletBalanceBani: number | null = null;
    let status: FoodOrderRow["status"];

    if (params.paymentRail === "card") {
      // 2-phase manual auth: hold now, auto-void to 0 RON at +180s.
      cardHoldExpiresMs = nowMs + CARD_HOLD_MS;
      status = "AUTHORIZED";
    } else {
      walletBalanceBani = this.debitWristband(params.auth.userId, orderId, vat.total_bani, nowMs);
      status = "PAID";
    }

    const qrPayload = this.buildQrPayload({
      orderId,
      vendorId: params.vendorId,
      userId: params.auth.userId,
      itemsHash,
      nonce,
      laneId,
      ageCheckRequired,
      nowMs,
    });

    const order: FoodOrderRow = {
      id: orderId,
      user_id: params.auth.userId,
      vendor_id: params.vendorId,
      status: status === "PAID" ? "QR_ISSUED" : status,
      payment_rail: params.paymentRail,
      lane_id: String(laneId),
      items: orderItems,
      subtotal_bani: vat.subtotal_bani,
      vat_11_bani: vat.vat_11_bani,
      vat_21_bani: vat.vat_21_bani,
      total_bani: vat.total_bani,
      print_fiscal_receipt: params.printFiscalReceipt,
      items_hash: itemsHash,
      nonce,
      qr_payload: qrPayload,
      card_hold_expires_ms: cardHoldExpiresMs,
      age_check_required: ageCheckRequired,
      created_at_ms: nowMs,
      updated_at_ms: nowMs,
    };
    this.orders.set(orderId, order);

    return {
      mode: this.mode,
      order_id: orderId,
      vendor_id: params.vendorId,
      status: order.status,
      payment_rail: params.paymentRail,
      lane_id: laneId,
      items_hash: itemsHash,
      nonce,
      qr_payload: qrPayload,
      print_fiscal_receipt: params.printFiscalReceipt,
      age_check_required: ageCheckRequired,
      vat,
      card_hold_expires_ms: cardHoldExpiresMs,
      wallet_balance_bani: walletBalanceBani,
    };
  }

  private debitWristband(userId: string, orderId: string, amountBani: number, nowMs: number): number {
    const uid = this.walletByUser.get(userId);
    const wallet = uid ? this.wallets.get(uid) : undefined;
    if (!wallet) {
      throw new EdgeHttpError(404, "WALLET_NOT_FOUND", "No wristband wallet for this user");
    }
    if (wallet.balance_bani < amountBani) {
      throw new EdgeHttpError(402, "INSUFFICIENT_WRISTBAND_BALANCE");
    }
    // Double-entry: debit the wallet, record the balance after.
    wallet.balance_bani -= amountBani;
    this.ledger.push({
      id: this.nextId("led"),
      wristband_qr_uid: wallet.wristband_qr_uid,
      order_id: orderId,
      direction: "debit",
      amount_bani: amountBani,
      balance_after_bani: wallet.balance_bani,
      memo: "food order",
      created_at_ms: nowMs,
    });
    return wallet.balance_bani;
  }

  private buildQrPayload(input: {
    orderId: string;
    vendorId: string;
    userId: string;
    itemsHash: string;
    nonce: string;
    laneId: number;
    ageCheckRequired: boolean;
    nowMs: number;
  }): string {
    const header = packHeader({
      version: QR_VERSION,
      ageCheckRequired: input.ageCheckRequired,
      laneId: input.laneId,
      kid: QR_KID,
      orderId6: idToBytes(input.orderId, 6),
      vendorId6: idToBytes(input.vendorId, 6),
      userId6: idToBytes(input.userId, 6),
      itemsHash16: hexPrefix(input.itemsHash, 16),
      nonce12: idToBytes(input.nonce, 12),
      expEpochSec: Math.floor(input.nowMs / 1000) + QR_TTL_SEC,
    });
    const signature = ed25519Sign(header, SANDBOX_QR_SEED);
    return base45Encode(concat(header, signature));
  }

  // -- QR redeem -------------------------------------------------------------

  redeemQr(params: {
    auth: FoodAuthContext;
    qrPayload: string;
    laneId: number;
    wristbandVerified18Plus: boolean;
  }): QrRedeemResult {
    const order = this.findOrderByPayload(params.qrPayload);
    if (!order) {
      throw new EdgeHttpError(404, "ORDER_NOT_FOUND", "QR does not match any issued order");
    }

    // Offline nonce burn: a single-use nonce cannot be redeemed twice.
    if (this.redeemedNonces.has(order.nonce)) {
      throw new EdgeHttpError(409, "NONCE_ALREADY_REDEEMED", "Double-pickup rejected");
    }
    // Offline lane double-scan protection: one completion per (order, lane).
    const laneKey = `${order.id}:${params.laneId}`;
    if (this.redeemedLanes.has(laneKey) || order.status === "QR_SCANNED_COMPLETED") {
      throw new EdgeHttpError(409, "LANE_ALREADY_SCANNED", "Double-scan rejected");
    }

    // AMBER 18+ gate: alcohol/energy orders block auto-dismiss until verified.
    if (order.age_check_required && !params.wristbandVerified18Plus) {
      return {
        mode: this.mode,
        order_id: order.id,
        vendor_id: order.vendor_id,
        status: order.status,
        kds_flood: "AMBER",
        requires_manual_dismiss: true,
        age_check_required: true,
        message_i18n: {
          ro: "VERIFICĂ BRĂȚARA 18+",
          en: "CHECK 18+ WRISTBAND",
        },
      };
    }

    this.redeemedNonces.add(order.nonce);
    this.redeemedLanes.add(laneKey);
    order.status = "QR_SCANNED_COMPLETED";
    order.updated_at_ms = this.now().getTime();
    this.ensureOutbreak(order.vendor_id).completed_orders += 1;

    return {
      mode: this.mode,
      order_id: order.id,
      vendor_id: order.vendor_id,
      status: order.status,
      kds_flood: "GREEN",
      requires_manual_dismiss: false,
      age_check_required: order.age_check_required,
      message_i18n: {
        ro: "Comandă ridicată",
        en: "Order picked up",
      },
    };
  }

  private findOrderByPayload(payload: string): FoodOrderRow | undefined {
    for (const order of this.orders.values()) {
      if (order.qr_payload === payload) {
        return order;
      }
    }
    return undefined;
  }

  // -- safety report ---------------------------------------------------------

  submitSafetyReport(params: {
    auth: FoodAuthContext;
    orderId: string;
    issueTags: string[];
    medicalConsent: boolean;
    hasPhoto: boolean;
  }): SafetyReportResult {
    const order = this.orders.get(params.orderId);
    if (!order) {
      throw new EdgeHttpError(404, "ORDER_NOT_FOUND");
    }
    if (order.user_id !== params.auth.userId) {
      throw new EdgeHttpError(403, "NOT_ORDER_OWNER");
    }
    // Strictly 1 report per QR_SCANNED_COMPLETED order (docs: 10.2).
    if (order.status !== "QR_SCANNED_COMPLETED") {
      throw new EdgeHttpError(409, "ORDER_NOT_COMPLETED", "Reports open only after pickup");
    }
    if (this.reportsByOrder.has(order.id)) {
      throw new EdgeHttpError(409, "REPORT_ALREADY_SUBMITTED", "1 report per completed order");
    }

    const nowMs = this.now().getTime();
    const reportId = this.nextId("rep");
    const medicalFlag = params.issueTags.some((tag) => MEDICAL_ISSUE_TAGS.has(tag));
    this.reports.set(reportId, {
      id: reportId,
      order_id: order.id,
      vendor_id: order.vendor_id,
      user_id: params.auth.userId,
      issue_tags: params.issueTags,
      medical_consent: params.medicalConsent,
      has_photo: params.hasPhoto,
      created_at_ms: nowMs,
    });
    this.reportsByOrder.add(order.id);

    const outbreak = this.ensureOutbreak(order.vendor_id);
    if (medicalFlag) {
      outbreak.distinct_reporters += 1;
    }
    this.recomputeOutbreak(outbreak);

    return {
      mode: this.mode,
      report_id: reportId,
      order_id: order.id,
      vendor_id: order.vendor_id,
      medical_cta_shown: medicalFlag,
      outbreak: {
        vendor_id: outbreak.vendor_id,
        distinct_reporters: outbreak.distinct_reporters,
        completed_orders: outbreak.completed_orders,
        signal_a_binomial: outbreak.signal_a_binomial,
        signal_b_cusum: outbreak.signal_b_cusum,
        signal_c_fisher: outbreak.signal_c_fisher,
        signals_firing: outbreak.signals_firing,
        stall_armed_for_halt: outbreak.signals_firing >= OUTBREAK_SIGNAL_THRESHOLD,
      },
      message_i18n: medicalFlag
        ? {
            ro: "Mergi la cel mai apropiat Punct Medical",
            en: "Go to the nearest Medical Point",
          }
        : {
            ro: "Îți mulțumim pentru feedback",
            en: "Thank you for your feedback",
          },
    };
  }

  private ensureOutbreak(vendorId: string): StallOutbreakAlertRow {
    let row = this.outbreaks.get(vendorId);
    if (!row) {
      row = {
        vendor_id: vendorId,
        distinct_reporters: 0,
        completed_orders: 0,
        signal_a_binomial: false,
        signal_b_cusum: false,
        signal_c_fisher: false,
        signals_firing: 0,
        stall_halted: false,
        fridge_cleared: false,
      };
      this.outbreaks.set(vendorId, row);
    }
    return row;
  }

  /**
   * 3-signal outbreak engine (docs: 10.2). Each signal is a deterministic,
   * monotone proxy over the (distinct reporters / completed orders) ratio:
   *   A — Dynamic Exact Binomial: reporters exceed a 5% baseline.
   *   B — Poisson CUSUM: >= 3 reporters accumulate the cumulative-sum alarm.
   *   C — 2x2 Fisher co-exposure: >= 20% of completed orders report.
   */
  private recomputeOutbreak(row: StallOutbreakAlertRow): void {
    const reporters = row.distinct_reporters;
    const trials = Math.max(row.completed_orders, reporters, 1);
    const rate = reporters / trials;
    row.signal_a_binomial = reporters >= 2 && rate > 0.05;
    row.signal_b_cusum = reporters >= 3;
    row.signal_c_fisher = reporters >= 2 && rate >= 0.2;
    row.signals_firing =
      Number(row.signal_a_binomial) + Number(row.signal_b_cusum) + Number(row.signal_c_fisher);
  }

  // -- deterministic helpers -------------------------------------------------

  private laneForOrder(): number {
    // Lanes cycle 1..8 deterministically off the order sequence.
    return ((this.sequence - 1) % 8) + 1;
  }

  private nextId(prefix: string): string {
    this.sequence += 1;
    return `${prefix}-${this.sequence.toString().padStart(8, "0")}`;
  }

  private nextNonce(): string {
    return `nonce-${this.sequence.toString().padStart(8, "0")}`;
  }

  // -- seed ------------------------------------------------------------------

  private seed(): void {
    const vendorA: FoodVendorRow = {
      id: VENDOR_A,
      slug: "dragon-wok",
      name: "Dragon Wok",
      cuisine: "chinezesc",
      accent_token: "brand.plum",
      rating: 4.6,
      prep_min: 20,
      prep_max: 25,
      zone_label: "Zona A",
      wait_minutes: 22,
      has_offers: true,
    };
    const vendorB: FoodVendorRow = {
      id: VENDOR_B,
      slug: "mici-de-costinesti",
      name: "Mici de Costinești",
      cuisine: "traditional",
      accent_token: "brand.navy",
      rating: 4.8,
      prep_min: 15,
      prep_max: 20,
      zone_label: "Zona B",
      // > 35 min triggers the Load Shedding strip on the client.
      wait_minutes: 40,
      has_offers: false,
    };
    this.vendors.set(vendorA.id, vendorA);
    this.vendors.set(vendorB.id, vendorB);

    const items: FoodMenuItemRow[] = [
      {
        id: "item-wok-noodles",
        vendor_id: VENDOR_A,
        name_i18n: { ro: "Tăiței wok cu legume", en: "Vegetable wok noodles" },
        price_bani: 2550,
        list_price_bani: 3000,
        discount_pct: 15,
        vat_rate: 11,
        is_alcohol: false,
        is_energy_drink: false,
        is_available: true,
      },
      {
        id: "item-wok-water",
        vendor_id: VENDOR_A,
        name_i18n: { ro: "Apă plată 500 ml", en: "Still water 500 ml" },
        price_bani: 600,
        list_price_bani: null,
        discount_pct: 0,
        vat_rate: 11,
        is_alcohol: false,
        is_energy_drink: false,
        is_available: true,
      },
      {
        id: "item-wok-energy",
        vendor_id: VENDOR_A,
        name_i18n: { ro: "Băutură energizantă", en: "Energy drink" },
        price_bani: 1200,
        list_price_bani: null,
        discount_pct: 0,
        vat_rate: 21,
        is_alcohol: false,
        is_energy_drink: true,
        is_available: true,
      },
      {
        id: "item-mici-plate",
        vendor_id: VENDOR_B,
        name_i18n: { ro: "Platou 5 mici", en: "Plate of 5 mici" },
        price_bani: 3500,
        list_price_bani: null,
        discount_pct: 0,
        vat_rate: 11,
        is_alcohol: false,
        is_energy_drink: false,
        is_available: true,
      },
      {
        id: "item-mici-beer",
        vendor_id: VENDOR_B,
        name_i18n: { ro: "Bere artizanală", en: "Craft beer" },
        price_bani: 1800,
        list_price_bani: null,
        discount_pct: 0,
        vat_rate: 21,
        is_alcohol: true,
        is_energy_drink: false,
        is_available: true,
      },
    ];
    for (const item of items) {
      this.menuItems.set(item.id, item);
    }

    // Seed linked tickets: one adult, one minor, and a wristband wallet.
    this.linkedAdults.set("user-adult", true);
    this.linkedAdults.set("user-minor", false);
    const walletUid = "wrist-0001";
    this.wallets.set(walletUid, {
      wristband_qr_uid: walletUid,
      user_id: "user-adult",
      balance_bani: 50_000,
    });
    this.walletByUser.set("user-adult", walletUid);
  }

  // -- read-only accessors used by the Supabase adapter parity + tests -------

  getSigningPublicKey(): Uint8Array {
    return ed25519PublicKey(SANDBOX_QR_SEED);
  }

  getLedgerForWallet(walletUid: string): readonly WalletLedgerEntryRow[] {
    return this.ledger.filter((entry) => entry.wristband_qr_uid === walletUid);
  }

  getOutbreak(vendorId: string): StallOutbreakAlertRow | undefined {
    return this.outbreaks.get(vendorId);
  }
}

// ---------------------------------------------------------------------------
// Pure fiscal helpers (shared by the adapter so VAT math stays identical).
// ---------------------------------------------------------------------------

/**
 * Dual VAT (Legea 141/2025). Prices are VAT-inclusive integer bani; the VAT
 * component of each line is extracted at its 11% or 21% rate and rounded to
 * the nearest ban, so totals never drift by sub-ban fractions.
 */
export function computeVat(items: readonly FoodOrderItemRow[]): OrderVatBreakdown {
  let subtotal = 0;
  let vat11 = 0;
  let vat21 = 0;
  for (const item of items) {
    const gross = item.unit_price_bani * item.quantity;
    subtotal += gross;
    const vatComponent = Math.round((gross * item.vat_rate) / (100 + item.vat_rate));
    if (item.vat_rate === 11) {
      vat11 += vatComponent;
    } else {
      vat21 += vatComponent;
    }
  }
  return { subtotal_bani: subtotal, vat_11_bani: vat11, vat_21_bani: vat21, total_bani: subtotal };
}

export function computeItemsHash(items: readonly FoodOrderItemRow[]): string {
  const canonical = items
    .map((i) => `${i.menu_item_id}x${i.quantity}@${i.unit_price_bani}:${i.vat_rate}`)
    .sort()
    .join("|");
  return bytesToHex(sha256(utf8(canonical)));
}

function hexPrefix(hex: string, bytes: number): Uint8Array {
  const out = new Uint8Array(bytes);
  for (let i = 0; i < bytes; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

function extractUserIdLocal(request: Request): string | null {
  const headerUserId = request.headers.get("x-user-id")?.trim();
  if (headerUserId) {
    const lower = headerUserId.toLowerCase();
    if (lower === "anon" || lower === "anonymous") {
      return null;
    }
    return headerUserId;
  }
  const authHeader = request.headers.get("authorization");
  if (authHeader) {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match) {
      const token = match[1].trim();
      const lower = token.toLowerCase();
      if (!token || lower === "anon" || lower === "anonymous" || lower === "invalid") {
        return null;
      }
      if (token.startsWith("user:") || token.startsWith("sandbox:")) {
        return token.slice(token.indexOf(":") + 1).trim() || null;
      }
      return token;
    }
  }
  return null;
}
