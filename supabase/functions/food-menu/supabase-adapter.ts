/**
 * Supabase REST / PostgREST adapter for the Tier 5 "Mâncare" tables
 * (docs/SPEC.md Section 10.3): food_vendors, food_menu_items,
 * wristband_wallets, wallet_ledger_entries, food_orders, food_order_items,
 * food_safety_reports, stall_outbreak_alerts.
 *
 * Used only when SUPABASE_URL + a service-role key are configured. The dual
 * VAT math, 18+ lock, 1-order-1-vendor rule, items_hash, 118-byte Ed25519 QR,
 * lane/nonce double-pickup rejection, and Art. 9 safety gate reuse the exact
 * same pure helpers as the sandbox store so both modes agree byte-for-byte.
 */

import { EdgeHttpError } from "./http.ts";
import {
  CARD_HOLD_MS,
  LOAD_SHED_WAIT_MIN,
  OUTBREAK_SIGNAL_THRESHOLD,
  QR_KID,
  QR_TTL_SEC,
  QR_VERSION,
  SANDBOX_QR_SEED,
  computeItemsHash,
  computeVat,
  type FoodMenuResponse,
  type FoodOrderResponse,
  type MenuItemView,
  type MenuVendor,
  type QrRedeemResult,
  type SafetyReportResult,
} from "./store.ts";
import {
  base45Encode,
  concat,
  ed25519Sign,
  idToBytes,
  packHeader,
} from "./qr.ts";
import { MEDICAL_ISSUE_TAGS } from "./validation.ts";
import type { FoodAuthContext, FoodBackend, OrderLineInput } from "./contract.ts";
import type {
  FoodMenuItemRow,
  FoodOrderItemRow,
  FoodOrderRow,
  FoodVendorRow,
  PaymentRail,
  StallOutbreakAlertRow,
  WristbandWalletRow,
} from "./types.ts";

export interface FoodSupabaseConfig {
  supabaseUrl: string;
  serviceRoleKey: string;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

export function createFoodSupabaseAdapter(config: FoodSupabaseConfig): FoodBackend {
  const fetchImpl = config.fetchImpl ?? fetch;
  const now = config.now ?? (() => new Date());
  const restBase = `${config.supabaseUrl.replace(/\/+$/, "")}/rest/v1`;

  async function rest<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetchImpl(`${restBase}${path}`, {
      ...init,
      headers: {
        apikey: config.serviceRoleKey,
        Authorization: `Bearer ${config.serviceRoleKey}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
        ...(init?.headers ?? {}),
      },
    });
    if (!response.ok) {
      throw new EdgeHttpError(502, "SUPABASE_REST_ERROR", `PostgREST ${response.status}`);
    }
    if (response.status === 204) {
      return undefined as T;
    }
    return (await response.json()) as T;
  }

  function resolveAuth(request: Request, options: { required: boolean }): FoodAuthContext | null {
    const userId = request.headers.get("x-user-id")?.trim();
    if (!userId || userId.toLowerCase() === "anon" || userId.toLowerCase() === "anonymous") {
      if (options.required) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      return null;
    }
    const isAdult = request.headers.get("x-age-tier")?.trim().toUpperCase() === "18_PLUS_VERIFIED";
    return { userId, isAdult18Plus: isAdult };
  }

  async function getMenu(params: {
    auth: FoodAuthContext | null;
    vendorSlug: string | null;
    cuisine: string | null;
  }): Promise<FoodMenuResponse> {
    const viewerIsAdult = params.auth?.isAdult18Plus ?? false;
    let vendorQuery = "/food_vendors?select=*&order=slug.asc";
    if (params.vendorSlug) {
      vendorQuery += `&slug=eq.${encodeURIComponent(params.vendorSlug)}`;
    }
    if (params.cuisine === "oferte") {
      vendorQuery += "&has_offers=eq.true";
    } else if (params.cuisine) {
      vendorQuery += `&cuisine=eq.${encodeURIComponent(params.cuisine)}`;
    }
    const vendorRows = await rest<FoodVendorRow[]>(vendorQuery);
    const itemRows = await rest<FoodMenuItemRow[]>("/food_menu_items?select=*&order=id.asc");

    const vendors: MenuVendor[] = vendorRows.map((vendor) => {
      const items: MenuItemView[] = itemRows
        .filter((item) => item.vendor_id === vendor.id)
        .map((item) => {
          const restricted = item.is_alcohol || item.is_energy_drink;
          return {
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
          };
        });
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
    });
    return { mode: "supabase", viewer_is_adult: viewerIsAdult, vendors };
  }

  async function placeOrder(params: {
    auth: FoodAuthContext;
    vendorId: string;
    lines: OrderLineInput[];
    paymentRail: PaymentRail;
    printFiscalReceipt: boolean;
  }): Promise<FoodOrderResponse> {
    const vendors = await rest<FoodVendorRow[]>(
      `/food_vendors?id=eq.${encodeURIComponent(params.vendorId)}&limit=1`,
    );
    if (vendors.length === 0) {
      throw new EdgeHttpError(404, "VENDOR_NOT_FOUND");
    }
    const ids = params.lines.map((l) => `"${l.menu_item_id}"`).join(",");
    const itemRows = await rest<FoodMenuItemRow[]>(`/food_menu_items?id=in.(${ids})`);
    const byId = new Map(itemRows.map((row) => [row.id, row]));

    const orderItems: FoodOrderItemRow[] = [];
    let ageCheckRequired = false;
    for (const line of params.lines) {
      const item = byId.get(line.menu_item_id);
      if (!item) {
        throw new EdgeHttpError(404, "MENU_ITEM_NOT_FOUND", `Unknown item ${line.menu_item_id}`);
      }
      if (item.vendor_id !== params.vendorId) {
        throw new EdgeHttpError(409, "MULTI_VENDOR_ORDER", "1 order = 1 vendor");
      }
      if (!item.is_available) {
        throw new EdgeHttpError(409, "ITEM_UNAVAILABLE");
      }
      const restricted = item.is_alcohol || item.is_energy_drink;
      if (restricted && !params.auth.isAdult18Plus) {
        throw new EdgeHttpError(403, "AGE_18_REQUIRED");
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
    const nowMs = now().getTime();
    const itemsHash = computeItemsHash(orderItems);
    const nonce = `nonce-${itemsHash.slice(0, 16)}-${nowMs}`;
    const laneId = (Math.abs(hashString(itemsHash)) % 8) + 1;

    let cardHoldExpiresMs: number | null = null;
    let walletBalanceBani: number | null = null;
    let status: FoodOrderRow["status"] = "AUTHORIZED";

    if (params.paymentRail === "wristband") {
      walletBalanceBani = await debitWristband(params.auth.userId, vat.total_bani, nowMs);
      status = "QR_ISSUED";
    } else {
      cardHoldExpiresMs = nowMs + CARD_HOLD_MS;
    }

    const orderId = `ord-${itemsHash.slice(0, 12)}`;
    const qrPayload = buildQr({
      orderId,
      vendorId: params.vendorId,
      userId: params.auth.userId,
      itemsHash,
      nonce,
      laneId,
      ageCheckRequired,
      nowMs,
    });

    await rest("/food_orders", {
      method: "POST",
      body: JSON.stringify({
        id: orderId,
        user_id: params.auth.userId,
        vendor_id: params.vendorId,
        status,
        payment_rail: params.paymentRail,
        lane_id: String(laneId),
        subtotal_bani: vat.subtotal_bani,
        vat_11_bani: vat.vat_11_bani,
        vat_21_bani: vat.vat_21_bani,
        total_bani: vat.total_bani,
        print_fiscal_receipt: params.printFiscalReceipt,
        items_hash: itemsHash,
        nonce,
        qr_payload: qrPayload,
        age_check_required: ageCheckRequired,
      }),
    });

    return {
      mode: "supabase",
      order_id: orderId,
      vendor_id: params.vendorId,
      status,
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

  async function debitWristband(userId: string, amountBani: number, nowMs: number): Promise<number> {
    const wallets = await rest<WristbandWalletRow[]>(
      `/wristband_wallets?user_id=eq.${encodeURIComponent(userId)}&limit=1`,
    );
    if (wallets.length === 0) {
      throw new EdgeHttpError(404, "WALLET_NOT_FOUND");
    }
    const wallet = wallets[0];
    if (wallet.balance_bani < amountBani) {
      throw new EdgeHttpError(402, "INSUFFICIENT_WRISTBAND_BALANCE");
    }
    const balanceAfter = wallet.balance_bani - amountBani;
    await rest(`/wristband_wallets?wristband_qr_uid=eq.${encodeURIComponent(wallet.wristband_qr_uid)}`, {
      method: "PATCH",
      body: JSON.stringify({ balance_bani: balanceAfter }),
    });
    await rest("/wallet_ledger_entries", {
      method: "POST",
      body: JSON.stringify({
        wristband_qr_uid: wallet.wristband_qr_uid,
        direction: "debit",
        amount_bani: amountBani,
        balance_after_bani: balanceAfter,
        memo: "food order",
        created_at_ms: nowMs,
      }),
    });
    return balanceAfter;
  }

  function buildQr(input: {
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
    return base45Encode(concat(header, ed25519Sign(header, SANDBOX_QR_SEED)));
  }

  async function redeemQr(params: {
    auth: FoodAuthContext;
    qrPayload: string;
    laneId: number;
    wristbandVerified18Plus: boolean;
  }): Promise<QrRedeemResult> {
    const orders = await rest<FoodOrderRow[]>(
      `/food_orders?qr_payload=eq.${encodeURIComponent(params.qrPayload)}&limit=1`,
    );
    if (orders.length === 0) {
      throw new EdgeHttpError(404, "ORDER_NOT_FOUND");
    }
    const order = orders[0];
    const nonceRows = await rest<{ nonce: string }[]>(
      `/food_orders?nonce=eq.${encodeURIComponent(order.nonce)}&status=eq.QR_SCANNED_COMPLETED&select=nonce`,
    );
    if (nonceRows.length > 0 || order.status === "QR_SCANNED_COMPLETED") {
      throw new EdgeHttpError(409, "NONCE_ALREADY_REDEEMED", "Double-pickup rejected");
    }
    if (order.age_check_required && !params.wristbandVerified18Plus) {
      return {
        mode: "supabase",
        order_id: order.id,
        vendor_id: order.vendor_id,
        status: order.status,
        kds_flood: "AMBER",
        requires_manual_dismiss: true,
        age_check_required: true,
        message_i18n: { ro: "VERIFICĂ BRĂȚARA 18+", en: "CHECK 18+ WRISTBAND" },
      };
    }
    await rest(`/food_orders?id=eq.${encodeURIComponent(order.id)}&status=neq.QR_SCANNED_COMPLETED`, {
      method: "PATCH",
      body: JSON.stringify({ status: "QR_SCANNED_COMPLETED" }),
    });
    return {
      mode: "supabase",
      order_id: order.id,
      vendor_id: order.vendor_id,
      status: "QR_SCANNED_COMPLETED",
      kds_flood: "GREEN",
      requires_manual_dismiss: false,
      age_check_required: order.age_check_required,
      message_i18n: { ro: "Comandă ridicată", en: "Order picked up" },
    };
  }

  async function submitSafetyReport(params: {
    auth: FoodAuthContext;
    orderId: string;
    issueTags: string[];
    medicalConsent: boolean;
    hasPhoto: boolean;
  }): Promise<SafetyReportResult> {
    const orders = await rest<FoodOrderRow[]>(
      `/food_orders?id=eq.${encodeURIComponent(params.orderId)}&limit=1`,
    );
    if (orders.length === 0) {
      throw new EdgeHttpError(404, "ORDER_NOT_FOUND");
    }
    const order = orders[0];
    if (order.user_id !== params.auth.userId) {
      throw new EdgeHttpError(403, "NOT_ORDER_OWNER");
    }
    if (order.status !== "QR_SCANNED_COMPLETED") {
      throw new EdgeHttpError(409, "ORDER_NOT_COMPLETED");
    }
    const existing = await rest<{ id: string }[]>(
      `/food_safety_reports?order_id=eq.${encodeURIComponent(order.id)}&select=id`,
    );
    if (existing.length > 0) {
      throw new EdgeHttpError(409, "REPORT_ALREADY_SUBMITTED");
    }

    const nowMs = now().getTime();
    const medicalFlag = params.issueTags.some((tag) => MEDICAL_ISSUE_TAGS.has(tag));
    const inserted = await rest<{ id: string }[]>("/food_safety_reports", {
      method: "POST",
      body: JSON.stringify({
        order_id: order.id,
        vendor_id: order.vendor_id,
        user_id: params.auth.userId,
        issue_tags: params.issueTags,
        medical_consent: params.medicalConsent,
        has_photo: params.hasPhoto,
        created_at_ms: nowMs,
      }),
    });

    const outbreak = await recomputeOutbreak(order.vendor_id);

    return {
      mode: "supabase",
      report_id: inserted[0]?.id ?? order.id,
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
        ? { ro: "Mergi la cel mai apropiat Punct Medical", en: "Go to the nearest Medical Point" }
        : { ro: "Îți mulțumim pentru feedback", en: "Thank you for your feedback" },
    };
  }

  async function recomputeOutbreak(vendorId: string): Promise<StallOutbreakAlertRow> {
    const completed = await rest<{ id: string }[]>(
      `/food_orders?vendor_id=eq.${encodeURIComponent(vendorId)}&status=eq.QR_SCANNED_COMPLETED&select=id`,
    );
    const reports = await rest<{ user_id: string; issue_tags: string[] }[]>(
      `/food_safety_reports?vendor_id=eq.${encodeURIComponent(vendorId)}&select=user_id,issue_tags`,
    );
    const distinctMedical = new Set(
      reports
        .filter((r) => r.issue_tags.some((tag) => MEDICAL_ISSUE_TAGS.has(tag)))
        .map((r) => r.user_id),
    );
    const reporters = distinctMedical.size;
    const completedOrders = completed.length;
    const trials = Math.max(completedOrders, reporters, 1);
    const rate = reporters / trials;
    const signalA = reporters >= 2 && rate > 0.05;
    const signalB = reporters >= 3;
    const signalC = reporters >= 2 && rate >= 0.2;
    const signalsFiring = Number(signalA) + Number(signalB) + Number(signalC);
    return {
      vendor_id: vendorId,
      distinct_reporters: reporters,
      completed_orders: completedOrders,
      signal_a_binomial: signalA,
      signal_b_cusum: signalB,
      signal_c_fisher: signalC,
      signals_firing: signalsFiring,
      stall_halted: false,
      fridge_cleared: false,
    };
  }

  return {
    mode: "supabase",
    resolveAuth,
    getMenu,
    placeOrder,
    redeemQr,
    submitSafetyReport,
  };
}

function hashString(value: string): number {
  let h = 0;
  for (let i = 0; i < value.length; i++) {
    h = (h * 31 + value.charCodeAt(i)) | 0;
  }
  return h;
}

function hexPrefix(hex: string, bytes: number): Uint8Array {
  const out = new Uint8Array(bytes);
  for (let i = 0; i < bytes; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}
