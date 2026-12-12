import { computeOrderVat, isItemAgeRestricted } from "./cartAndVat.ts";
import type {
  FoodCartLine,
  FoodCuisineFilter,
  FoodMenuItem,
  FoodOrder,
  FoodTicketClaims,
  FoodVendor,
  PaymentRail,
  SafetyReportRequest,
  SafetyReportResponse,
} from "./contracts.ts";
import { hasMedicalIssueSelected, validatePhotoAttachment } from "./safetyFunnel.ts";
import { base45Encode, QR_HEADER_BYTES, QR_SIGNATURE_BYTES } from "./whiteIslandQr.ts";

export const CARD_HOLD_SECONDS = 180;
export const INITIAL_WRISTBAND_BALANCE_BANI = 24_550; // 245,50 RON

export class FoodApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message?: string) {
    super(message ?? code);
    this.status = status;
    this.code = code;
  }
}

interface RawSeedVendor {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly cuisine: FoodVendor["cuisine"];
  readonly accent_token: string;
  readonly rating: number;
  readonly prep_min: number;
  readonly prep_max: number;
  readonly zone_label: string;
  readonly wait_minutes: number;
  readonly has_offers: boolean;
}

interface RawSeedItem {
  readonly id: string;
  readonly vendor_id: string;
  readonly name_i18n: { readonly ro: string; readonly en: string };
  readonly price_bani: number;
  readonly list_price_bani: number | null;
  readonly discount_pct: number;
  readonly vat_rate: 11 | 21;
  readonly is_alcohol: boolean;
  readonly is_energy_drink: boolean;
  readonly is_available: boolean;
}

const SEED_VENDORS: readonly RawSeedVendor[] = [
  {
    id: "vendor-dragon-wok",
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
  },
  {
    id: "vendor-mici-de-costinesti",
    slug: "mici-de-costinesti",
    name: "Mici de Costinești",
    cuisine: "traditional",
    accent_token: "brand.navy",
    rating: 4.8,
    prep_min: 15,
    prep_max: 20,
    zone_label: "Zona B",
    wait_minutes: 40, // >= 35m triggers Load Shedding strip
    has_offers: true,
  },
  {
    id: "vendor-nibiru-tacos",
    slug: "nibiru-tacos",
    name: "Nibiru Tacos",
    cuisine: "general",
    accent_token: "brand.plum",
    rating: 4.7,
    prep_min: 4,
    prep_max: 7,
    zone_label: "Zona C",
    wait_minutes: 5,
    has_offers: true,
  },
  {
    id: "vendor-nibiru-green",
    slug: "nibiru-green-bowl",
    name: "Nibiru Green Bowl",
    cuisine: "vegan",
    accent_token: "brand.plum",
    rating: 4.7,
    prep_min: 5,
    prep_max: 8,
    zone_label: "Zona A",
    wait_minutes: 6,
    has_offers: true,
  },
  {
    id: "vendor-sea-gyros",
    slug: "sea-gyros",
    name: "Sea Gyros",
    cuisine: "traditional",
    accent_token: "brand.navy",
    rating: 4.5,
    prep_min: 5,
    prep_max: 7,
    zone_label: "Zona B",
    wait_minutes: 7,
    has_offers: false,
  },
];

const SEED_ITEMS: readonly RawSeedItem[] = [
  {
    id: "item-wok-noodles",
    vendor_id: "vendor-dragon-wok",
    name_i18n: { ro: "Tăiței wok cu legume", en: "Vegetable wok noodles" },
    price_bani: 3500,
    list_price_bani: 4100,
    discount_pct: 15,
    vat_rate: 11,
    is_alcohol: false,
    is_energy_drink: false,
    is_available: true,
  },
  {
    id: "item-wok-gyoza",
    vendor_id: "vendor-dragon-wok",
    name_i18n: { ro: "Gyoza pui crispy", en: "Crispy chicken gyoza" },
    price_bani: 3000,
    list_price_bani: 3500,
    discount_pct: 15,
    vat_rate: 11,
    is_alcohol: false,
    is_energy_drink: false,
    is_available: true,
  },
  {
    id: "item-wok-water",
    vendor_id: "vendor-dragon-wok",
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
    vendor_id: "vendor-dragon-wok",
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
    vendor_id: "vendor-mici-de-costinesti",
    name_i18n: { ro: "Platou 5 mici", en: "Plate of 5 mici" },
    price_bani: 3500,
    list_price_bani: 4100,
    discount_pct: 15,
    vat_rate: 11,
    is_alcohol: false,
    is_energy_drink: false,
    is_available: true,
  },
  {
    id: "item-mici-beer",
    vendor_id: "vendor-mici-de-costinesti",
    name_i18n: { ro: "Bere artizanală", en: "Craft beer" },
    price_bani: 1800,
    list_price_bani: null,
    discount_pct: 0,
    vat_rate: 21,
    is_alcohol: true,
    is_energy_drink: false,
    is_available: true,
  },
  {
    id: "item-tacos-duo",
    vendor_id: "vendor-nibiru-tacos",
    name_i18n: { ro: "Tacos al Pastor (2 buc)", en: "Tacos al Pastor (2 pcs)" },
    price_bani: 3200,
    list_price_bani: 3800,
    discount_pct: 15,
    vat_rate: 11,
    is_alcohol: false,
    is_energy_drink: false,
    is_available: true,
  },
  {
    id: "item-tacos-soda",
    vendor_id: "vendor-nibiru-tacos",
    name_i18n: { ro: "Cola artizanală", en: "Craft cola" },
    price_bani: 1100,
    list_price_bani: null,
    discount_pct: 0,
    vat_rate: 21,
    is_alcohol: false,
    is_energy_drink: false,
    is_available: true,
  },
  {
    id: "item-green-bowl",
    vendor_id: "vendor-nibiru-green",
    name_i18n: { ro: "Avocado Quinoa Bowl", en: "Avocado Quinoa Bowl" },
    price_bani: 3400,
    list_price_bani: 4000,
    discount_pct: 15,
    vat_rate: 11,
    is_alcohol: false,
    is_energy_drink: false,
    is_available: true,
  },
  {
    id: "item-green-energy",
    vendor_id: "vendor-nibiru-green",
    name_i18n: { ro: "Matcha Energy 250 ml", en: "Matcha Energy 250 ml" },
    price_bani: 1400,
    list_price_bani: null,
    discount_pct: 0,
    vat_rate: 21,
    is_alcohol: false,
    is_energy_drink: true,
    is_available: true,
  },
  {
    id: "item-gyros-pita",
    vendor_id: "vendor-sea-gyros",
    name_i18n: { ro: "Gyros Pita Classic", en: "Gyros Pita Classic" },
    price_bani: 3300,
    list_price_bani: null,
    discount_pct: 0,
    vat_rate: 11,
    is_alcohol: false,
    is_energy_drink: false,
    is_available: true,
  },
];

function simpleHashBytes(input: string, size: number): Uint8Array {
  const out = new Uint8Array(size);
  let state = 0x811c9dc5;
  for (let i = 0; i < size; i++) {
    for (let j = 0; j < input.length; j++) {
      state ^= (input.charCodeAt(j) + i * 31) & 0xff;
      state = Math.imul(state, 16777619) >>> 0;
    }
    out[i] = state & 0xff;
  }
  return out;
}

function buildCompact118ByteQrPayload(input: {
  orderId: string;
  vendorId: string;
  userId: string;
  itemsHash: string;
  nonce: string;
  laneId: number;
  ageCheckRequired: boolean;
  nowMs: number;
}): string {
  const header = new Uint8Array(QR_HEADER_BYTES);
  const view = new DataView(header.buffer);
  let verFlags = (7 & 0x0f) << 4;
  if (input.ageCheckRequired) {
    verFlags |= 0x01;
  }
  header[0] = verFlags;
  header[1] = input.laneId & 0xff;
  header[2] = 1; // kid = 1
  header.set(simpleHashBytes(input.orderId, 6), 3);
  header.set(simpleHashBytes(input.vendorId, 6), 9);
  header.set(simpleHashBytes(input.userId, 6), 15);
  header.set(simpleHashBytes(input.itemsHash, 16), 21);
  header.set(simpleHashBytes(input.nonce, 12), 37);
  view.setUint32(49, Math.floor(input.nowMs / 1000) + 900, false);

  const signature = simpleHashBytes(`${input.orderId}:${input.nonce}:${input.itemsHash}`, QR_SIGNATURE_BYTES);
  const combined = new Uint8Array(QR_HEADER_BYTES + QR_SIGNATURE_BYTES);
  combined.set(header, 0);
  combined.set(signature, QR_HEADER_BYTES);
  return base45Encode(combined);
}

export class FoodSandboxStore {
  private walletBalanceBani: number = INITIAL_WRISTBAND_BALANCE_BANI;
  private readonly orders = new Map<string, FoodOrder>();
  private readonly reportedOrderIds = new Set<string>();
  private orderSeq = 407;
  private reportSeq = 0;

  constructor(options: { readonly initialWalletBani?: number; readonly seedCompletedOrder?: boolean } = {}) {
    if (typeof options.initialWalletBani === "number") {
      this.walletBalanceBani = options.initialWalletBani;
    }
    if (options.seedCompletedOrder !== false) {
      const completedOrder = this.createSeededCompletedOrder();
      this.orders.set(completedOrder.order_id, completedOrder);
    }
  }

  private createSeededCompletedOrder(): FoodOrder {
    const item = SEED_ITEMS[0];
    const lines: FoodCartLine[] = [
      {
        item: { ...item, age_locked: false },
        quantity: 1,
      },
    ];
    const vat = computeOrderVat(lines);
    const createdMs = Date.now() - 65 * 60 * 1000;
    const itemsHash = "seeded-items-hash-407";
    const nonce = "nonce-00000407";
    return {
      order_id: "ord-00000407",
      order_number: 407,
      vendor_id: "vendor-dragon-wok",
      vendor_name: "Dragon Wok",
      zone_label: "Zona A",
      customer_first_name: "IOANA",
      status: "QR_SCANNED_COMPLETED",
      payment_rail: "wristband",
      lane_id: 1,
      items: lines,
      items_hash: itemsHash,
      nonce,
      qr_payload: buildCompact118ByteQrPayload({
        orderId: "ord-00000407",
        vendorId: "vendor-dragon-wok",
        userId: "usr_stagebuddy_guest",
        itemsHash,
        nonce,
        laneId: 1,
        ageCheckRequired: false,
        nowMs: createdMs,
      }),
      print_fiscal_receipt: false,
      age_check_required: false,
      vat,
      card_hold_expires_ms: null,
      wallet_balance_bani: this.walletBalanceBani,
      created_at_ms: createdMs,
      completed_at_ms: createdMs + 10 * 60 * 1000,
    };
  }

  getWalletBalanceBani(): number {
    return this.walletBalanceBani;
  }

  getMenu(
    claims: Pick<FoodTicketClaims, "is_adult_18_plus"> | null,
    cuisine?: FoodCuisineFilter | null,
  ): readonly FoodVendor[] {
    const viewerIsAdult = Boolean(claims?.is_adult_18_plus);
    return SEED_VENDORS.filter((vendor) => {
      if (!cuisine) return true;
      if (cuisine === "oferte") return vendor.has_offers;
      return vendor.cuisine === cuisine;
    }).map((vendor) => {
      const items: FoodMenuItem[] = SEED_ITEMS.filter((i) => i.vendor_id === vendor.id).map((i) => ({
        ...i,
        age_locked: isItemAgeRestricted(i) && !viewerIsAdult,
      }));
      return {
        ...vendor,
        load_shedding: vendor.wait_minutes >= 35,
        items,
      };
    });
  }

  placeOrder(params: {
    readonly userId: string;
    readonly customerFirstName: string;
    readonly claims: Pick<FoodTicketClaims, "is_adult_18_plus">;
    readonly vendorId: string;
    readonly lines: readonly FoodCartLine[];
    readonly paymentRail: PaymentRail;
    readonly printFiscalReceipt: boolean;
    readonly nowMs?: number;
  }): FoodOrder {
    const vendor = SEED_VENDORS.find((v) => v.id === params.vendorId);
    if (!vendor) {
      throw new FoodApiError(404, "VENDOR_NOT_FOUND");
    }
    if (params.lines.length === 0) {
      throw new FoodApiError(400, "EMPTY_ORDER");
    }

    let ageCheckRequired = false;
    for (const line of params.lines) {
      if (line.item.vendor_id !== params.vendorId) {
        throw new FoodApiError(409, "MULTI_VENDOR_ORDER", "1 order = 1 vendor");
      }
      const restricted = isItemAgeRestricted(line.item);
      if (restricted && !params.claims.is_adult_18_plus) {
        throw new FoodApiError(403, "AGE_18_REQUIRED", "Blocked for minors & unverified Guests");
      }
      if (restricted) {
        ageCheckRequired = true;
      }
    }

    const vat = computeOrderVat(params.lines);
    const nowMs = params.nowMs ?? Date.now();
    this.orderSeq += 1;
    const orderNumber = this.orderSeq;
    const orderId = `ord-${String(orderNumber).padStart(8, "0")}`;
    const nonce = `nonce-${String(orderNumber).padStart(8, "0")}`;
    const laneId = ((orderNumber - 1) % 8) + 1;
    const itemsHash = Array.from(
      simpleHashBytes(
        params.lines.map((l) => `${l.item.id}x${l.quantity}@${l.item.price_bani}`).join("|"),
        16,
      ),
    )
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    let cardHoldExpiresMs: number | null = null;
    let walletBalanceAfter: number | null = null;
    let status: FoodOrder["status"];

    if (params.paymentRail === "card") {
      cardHoldExpiresMs = nowMs + CARD_HOLD_SECONDS * 1000;
      status = "AUTHORIZED";
    } else {
      if (this.walletBalanceBani < vat.total_bani) {
        throw new FoodApiError(402, "INSUFFICIENT_WRISTBAND_BALANCE");
      }
      this.walletBalanceBani -= vat.total_bani;
      walletBalanceAfter = this.walletBalanceBani;
      status = "QR_ISSUED";
    }

    const qrPayload = buildCompact118ByteQrPayload({
      orderId,
      vendorId: vendor.id,
      userId: params.userId,
      itemsHash,
      nonce,
      laneId,
      ageCheckRequired,
      nowMs,
    });

    const order: FoodOrder = {
      order_id: orderId,
      order_number: orderNumber,
      vendor_id: vendor.id,
      vendor_name: vendor.name,
      zone_label: vendor.zone_label,
      customer_first_name: (params.customerFirstName || "IOANA").toUpperCase(),
      status,
      payment_rail: params.paymentRail,
      lane_id: laneId,
      items: params.lines,
      items_hash: itemsHash,
      nonce,
      qr_payload: qrPayload,
      print_fiscal_receipt: params.printFiscalReceipt,
      age_check_required: ageCheckRequired,
      vat,
      card_hold_expires_ms: cardHoldExpiresMs,
      wallet_balance_bani: walletBalanceAfter,
      created_at_ms: nowMs,
      completed_at_ms: null,
    };
    this.orders.set(orderId, order);
    return order;
  }

  confirmCardOrder(orderId: string): FoodOrder {
    const existing = this.orders.get(orderId);
    if (!existing) {
      throw new FoodApiError(404, "ORDER_NOT_FOUND");
    }
    const updated: FoodOrder = {
      ...existing,
      status: "QR_ISSUED",
    };
    this.orders.set(orderId, updated);
    return updated;
  }

  voidCardHold(orderId: string): FoodOrder {
    const existing = this.orders.get(orderId);
    if (!existing) {
      throw new FoodApiError(404, "ORDER_NOT_FOUND");
    }
    const updated: FoodOrder = {
      ...existing,
      status: "VOIDED",
      vat: {
        ...existing.vat,
        total_bani: 0,
      },
    };
    this.orders.set(orderId, updated);
    return updated;
  }

  completeOrderPickup(orderId: string, nowMs: number = Date.now()): FoodOrder {
    const existing = this.orders.get(orderId);
    if (!existing) {
      throw new FoodApiError(404, "ORDER_NOT_FOUND");
    }
    const updated: FoodOrder = {
      ...existing,
      status: "QR_SCANNED_COMPLETED",
      completed_at_ms: nowMs,
    };
    this.orders.set(orderId, updated);
    return updated;
  }

  submitSafetyReport(request: SafetyReportRequest): SafetyReportResponse {
    const order = this.orders.get(request.order_id);
    if (!order) {
      throw new FoodApiError(404, "ORDER_NOT_FOUND");
    }
    if (order.status !== "QR_SCANNED_COMPLETED") {
      throw new FoodApiError(409, "ORDER_NOT_COMPLETED");
    }
    if (this.reportedOrderIds.has(order.order_id)) {
      throw new FoodApiError(409, "REPORT_ALREADY_SUBMITTED");
    }
    if (request.issue_tags.length === 0) {
      throw new FoodApiError(400, "EMPTY_ISSUE_TAGS");
    }
    const medicalShown = hasMedicalIssueSelected(request.issue_tags);
    if (medicalShown && !request.medical_consent) {
      throw new FoodApiError(400, "ART9_CONSENT_REQUIRED");
    }
    if (request.photo) {
      const photoCheck = validatePhotoAttachment(request.photo);
      if (!photoCheck.ok) {
        throw new FoodApiError(400, photoCheck.reason);
      }
    }

    this.reportedOrderIds.add(order.order_id);
    this.reportSeq += 1;
    return {
      report_id: `rep-${String(this.reportSeq).padStart(6, "0")}`,
      order_id: order.order_id,
      vendor_id: order.vendor_id,
      medical_cta_shown: medicalShown,
      message_i18n: medicalShown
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

  getOrders(): readonly FoodOrder[] {
    return [...this.orders.values()];
  }

  hasReportedOrder(orderId: string): boolean {
    return this.reportedOrderIds.has(orderId);
  }
}
