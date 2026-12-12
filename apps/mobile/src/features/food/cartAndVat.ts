import type {
  FoodCart,
  FoodCartLine,
  FoodCuisineFilter,
  FoodMenuItem,
  FoodVendor,
  OrderVatBreakdown,
  PaymentRail,
} from "./contracts.ts";
import { FOOD_GEOMETRY } from "./tokensAdapter.ts";

/** Legea 61/1991 & Legea 42/2024: BOTH alcohol AND energy drinks require 18+. */
export function isItemAgeRestricted(
  item: Pick<FoodMenuItem, "is_alcohol" | "is_energy_drink">,
): boolean {
  return Boolean(item.is_alcohol || item.is_energy_drink);
}

/** Layer-1 menu-render & cart lock for minors and unverified Guests. */
export function isItemAgeLocked(
  item: Pick<FoodMenuItem, "is_alcohol" | "is_energy_drink" | "age_locked">,
  viewerIsAdult: boolean,
): boolean {
  if (!viewerIsAdult && isItemAgeRestricted(item)) {
    return true;
  }
  return Boolean(item.age_locked && !viewerIsAdult);
}

export function createEmptyCart(): FoodCart {
  return {
    vendor_id: null,
    vendor_name: null,
    zone_label: null,
    prep_min: null,
    prep_max: null,
    lines: [],
  };
}

export type AddToCartResult =
  | { readonly status: "added"; readonly cart: FoodCart }
  | { readonly status: "age_locked"; readonly reason: "AGE_18_REQUIRED" }
  | { readonly status: "unavailable" }
  | {
      readonly status: "vendor_conflict";
      readonly currentVendorId: string;
      readonly currentVendorName: string;
      readonly nextVendor: FoodVendor;
      readonly nextItem: FoodMenuItem;
    };

/**
 * Enforces 1-order = 1-vendor atomicity AND the 18+ lock on both alcohol and
 * energy drinks before mutating the cart.
 */
export function addToCart(
  cart: FoodCart,
  vendor: FoodVendor,
  item: FoodMenuItem,
  viewerIsAdult: boolean,
): AddToCartResult {
  if (!item.is_available) {
    return { status: "unavailable" };
  }
  if (isItemAgeLocked(item, viewerIsAdult)) {
    return { status: "age_locked", reason: "AGE_18_REQUIRED" };
  }
  if (cart.vendor_id && cart.vendor_id !== vendor.id && cart.lines.length > 0) {
    return {
      status: "vendor_conflict",
      currentVendorId: cart.vendor_id,
      currentVendorName: cart.vendor_name ?? cart.vendor_id,
      nextVendor: vendor,
      nextItem: item,
    };
  }
  return {
    status: "added",
    cart: upsertVendorItem(cart, vendor, item),
  };
}

export function confirmVendorSwitch(
  vendor: FoodVendor,
  item: FoodMenuItem,
  viewerIsAdult: boolean,
): AddToCartResult {
  return addToCart(createEmptyCart(), vendor, item, viewerIsAdult);
}

function upsertVendorItem(
  cart: FoodCart,
  vendor: FoodVendor,
  item: FoodMenuItem,
): FoodCart {
  const existing = cart.lines.find((line) => line.item.id === item.id);
  const nextLines: FoodCartLine[] = existing
    ? cart.lines.map((line) =>
        line.item.id === item.id
          ? { ...line, quantity: Math.min(50, line.quantity + 1) }
          : line,
      )
    : [...cart.lines, { item, quantity: 1 }];

  return {
    vendor_id: vendor.id,
    vendor_name: vendor.name,
    zone_label: vendor.zone_label,
    prep_min: vendor.prep_min,
    prep_max: vendor.prep_max,
    lines: nextLines,
  };
}

export function decrementCartItem(cart: FoodCart, itemId: string): FoodCart {
  const nextLines = cart.lines
    .map((line) =>
      line.item.id === itemId ? { ...line, quantity: line.quantity - 1 } : line,
    )
    .filter((line) => line.quantity > 0);

  if (nextLines.length === 0) {
    return createEmptyCart();
  }
  return { ...cart, lines: nextLines };
}

export function getCartTotalQuantity(cart: FoodCart): number {
  return cart.lines.reduce((sum, line) => sum + line.quantity, 0);
}

/**
 * Dual VAT (Legea 141/2025): 11% food/water vs 21% alcohol/energy/sodas.
 * Prices are VAT-inclusive integer bani; VAT is extracted per line and rounded
 * to the nearest ban so totals never drift.
 */
export function computeOrderVat(lines: readonly FoodCartLine[]): OrderVatBreakdown {
  let subtotalBani = 0;
  let vat11Bani = 0;
  let vat21Bani = 0;

  for (const line of lines) {
    const gross = line.item.price_bani * line.quantity;
    subtotalBani += gross;
    const rate = line.item.vat_rate;
    const vatComponent = Math.round((gross * rate) / (100 + rate));
    if (rate === 11) {
      vat11Bani += vatComponent;
    } else {
      vat21Bani += vatComponent;
    }
  }

  return {
    subtotal_bani: subtotalBani,
    vat_11_bani: vat11Bani,
    vat_21_bani: vat21Bani,
    total_bani: subtotalBani,
  };
}

/** Load shedding surfaces when a stall wait is >= 35 minutes. */
export function shouldShowLoadShedding(vendor: Pick<FoodVendor, "wait_minutes">): boolean {
  return vendor.wait_minutes >= FOOD_GEOMETRY.loadSheddingThresholdMin;
}

/** Returns up to 3 < 8m stalls sorted by shortest queue wait. */
export function getLoadSheddingStalls(
  vendors: readonly FoodVendor[],
  excludeVendorId?: string | null,
): FoodVendor[] {
  return vendors
    .filter(
      (vendor) =>
        vendor.id !== excludeVendorId &&
        vendor.wait_minutes < FOOD_GEOMETRY.loadSheddingMaxWaitMin,
    )
    .sort((a, b) => a.wait_minutes - b.wait_minutes)
    .slice(0, FOOD_GEOMETRY.loadSheddingMaxStalls);
}

function normalizeSearchText(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function filterVendors(
  vendors: readonly FoodVendor[],
  options: {
    readonly query: string;
    readonly cuisine: FoodCuisineFilter | null;
  },
): FoodVendor[] {
  const normalizedQuery = normalizeSearchText(options.query);
  return vendors.filter((vendor) => {
    if (options.cuisine === "oferte") {
      const hasDiscountedSku = vendor.items.some((item) => item.discount_pct > 0);
      if (!vendor.has_offers && !hasDiscountedSku) {
        return false;
      }
    } else if (options.cuisine !== null && vendor.cuisine !== options.cuisine) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    if (normalizeSearchText(vendor.name).includes(normalizedQuery)) {
      return true;
    }
    if (normalizeSearchText(vendor.zone_label).includes(normalizedQuery)) {
      return true;
    }
    return vendor.items.some(
      (item) =>
        normalizeSearchText(item.name_i18n.ro).includes(normalizedQuery) ||
        normalizeSearchText(item.name_i18n.en).includes(normalizedQuery),
    );
  });
}

export interface CheckoutDraftState {
  readonly paymentRail: PaymentRail;
  /** Legea 317/2024: paperless by default (MUST start false). */
  readonly printFiscalReceipt: boolean;
  readonly wristbandFeeBani: 0;
  readonly phase: "draft" | "awaiting_kitchen" | "hold_voided";
  readonly cardHoldRemainingSeconds: number;
  readonly activeHoldOrderId: string | null;
}

export function createDefaultCheckoutState(
  preferredRail: PaymentRail = "wristband",
): CheckoutDraftState {
  return {
    paymentRail: preferredRail,
    printFiscalReceipt: false,
    wristbandFeeBani: 0,
    phase: "draft",
    cardHoldRemainingSeconds: FOOD_GEOMETRY.cardHoldWindowSeconds,
    activeHoldOrderId: null,
  };
}

export function tickCardHoldCountdown(
  state: CheckoutDraftState,
  elapsedSeconds = 1,
): CheckoutDraftState {
  if (state.phase !== "awaiting_kitchen") {
    return state;
  }
  const nextRemaining = Math.max(0, state.cardHoldRemainingSeconds - elapsedSeconds);
  if (nextRemaining === 0) {
    return {
      ...state,
      phase: "hold_voided",
      cardHoldRemainingSeconds: 0,
    };
  }
  return {
    ...state,
    cardHoldRemainingSeconds: nextRemaining,
  };
}
