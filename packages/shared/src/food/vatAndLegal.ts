/**
 * Tier 5 Mâncare fiscal, legal, and double-entry wallet rules (docs/SPEC.md Section 10.1).
 *
 * Covers:
 *   - Legea 141/2025 dual VAT: 11% food/water vs 21% alcohol, energy drinks & CN 2202 sodas.
 *   - Legea 61/1991 & 42/2024 3-layer 18+ lock: blocks BOTH alcohol AND energy drinks
 *     for <18 minors and unverified Guests (at render, order RPC, and vendor KDS scan).
 *   - Legea 317/2024 & RO e-Factura: paperless receipt default OFF (`false`), omitted CNP -> 0000000000000.
 *   - 1 order = 1 vendor atomic validation.
 *   - Dual Payment Rail: 180s manual card auth/void (0 RON cancellation) + 0.00 RON fee
 *     integer-bani double-entry wristband ledger.
 */

import type { AgeTier } from "../contracts/model.ts";

export const VAT_RATES = [11, 21] as const;
export type VatRate = (typeof VAT_RATES)[number];

export const VAT_RATE_FOOD_WATER: VatRate = 11;
export const VAT_RATE_ALCOHOL_ENERGY_SODA: VatRate = 21;

export type { AgeTier };
export type PaymentRail = "card" | "wristband";

/** Legea 317/2024: paperless fiscal receipt default OFF. */
export const DEFAULT_PRINT_FISCAL_RECEIPT = false;
/** RO e-Factura optional invoice fallback CNP for simplified receipts <= EUR 100. */
export const DEFAULT_EFACTURA_ANONYMOUS_CNP = "0000000000000";

/** 2-phase manual card auth hold window before 0 RON auto-void (180s). */
export const CARD_HOLD_TIMEOUT_MS = 180_000;
/** Cloud Pre-Order Wristband Pocket platform/top-up fee (0.00 RON). */
export const WRISTBAND_PLATFORM_FEE_BANI = 0;

export interface I18nCopy {
  readonly ro: string;
  readonly en: string;
}

export interface FoodViewerContext {
  readonly userId: string | null;
  readonly isAuthenticated: boolean;
  readonly ageTier: AgeTier;
}

export interface FoodLegalItemInput {
  readonly id: string;
  readonly vendorId: string;
  readonly priceBani: number;
  readonly vatRate: VatRate;
  readonly isAlcohol: boolean;
  readonly isEnergyDrink: boolean;
  readonly isSugarySodaCn2202?: boolean;
  readonly containsAlcoholCombo?: boolean;
  readonly containsEnergyDrinkCombo?: boolean;
  readonly isAvailable?: boolean;
}

export interface OrderLineWithItem {
  readonly item: FoodLegalItemInput;
  readonly quantity: number;
}

export interface VatBreakdown {
  readonly subtotalBani: number;
  readonly net11Bani: number;
  readonly vat11Bani: number;
  readonly net21Bani: number;
  readonly vat21Bani: number;
  readonly totalBani: number;
}

export interface ItemAccessDecision {
  readonly allowed: boolean;
  readonly isAgeRestricted: boolean;
  readonly lockedAtRender: boolean;
  readonly reason: "OK" | "AGE_18_REQUIRED";
  readonly badgeCopy: I18nCopy | null;
}

export type OrderValidationError =
  | "EMPTY_ORDER"
  | "INVALID_QUANTITY"
  | "ITEM_UNAVAILABLE"
  | "MULTI_VENDOR_ORDER"
  | "AGE_18_REQUIRED"
  | "INVALID_VAT_RATE_FOR_ITEM";

export type OrderValidationResult =
  | {
      readonly ok: true;
      readonly ageCheckRequired: boolean;
      readonly vat: VatBreakdown;
      readonly printFiscalReceipt: boolean;
    }
  | {
      readonly ok: false;
      readonly error: OrderValidationError;
      readonly messageI18n: I18nCopy;
    };

export interface DoubleEntryLedgerPair {
  readonly txGroupId: string;
  readonly amountBani: number;
  readonly feeBani: 0;
  readonly balanceBeforeBani: number;
  readonly balanceAfterBani: number;
  readonly entries: readonly [
    {
      readonly direction: "debit";
      readonly accountSide: "USER_POCKET" | "MERCHANT_CLEARING";
      readonly amountBani: number;
      readonly feeBani: 0;
      readonly balanceAfterBani: number;
      readonly memo: string;
    },
    {
      readonly direction: "credit";
      readonly accountSide: "USER_POCKET" | "MERCHANT_CLEARING";
      readonly amountBani: number;
      readonly feeBani: 0;
      readonly balanceAfterBani: number;
      readonly memo: string;
    },
  ];
}

/** Legea 141/2025: 11% food/water vs 21% alcohol, energy drinks & CN 2202 sugary sodas. */
export function classifyVatRate(flags: {
  readonly isAlcohol: boolean;
  readonly isEnergyDrink: boolean;
  readonly isSugarySodaCn2202?: boolean;
}): VatRate {
  if (flags.isAlcohol || flags.isEnergyDrink || flags.isSugarySodaCn2202) {
    return VAT_RATE_ALCOHOL_ENERGY_SODA;
  }
  return VAT_RATE_FOOD_WATER;
}

/** True whenever an item or combo triggers Legea 61/1991 & 42/2024 18+ minor lock. */
export function isAgeRestrictedItem(flags: {
  readonly isAlcohol: boolean;
  readonly isEnergyDrink: boolean;
  readonly containsAlcoholCombo?: boolean;
  readonly containsEnergyDrinkCombo?: boolean;
}): boolean {
  return Boolean(
    flags.isAlcohol ||
      flags.isEnergyDrink ||
      flags.containsAlcoholCombo ||
      flags.containsEnergyDrinkCombo,
  );
}

/** True only for authenticated ticket holders with verified 18+ claim. */
export function isVerifiedAdult18Plus(viewer: FoodViewerContext | null | undefined): boolean {
  return Boolean(
    viewer &&
      viewer.isAuthenticated &&
      viewer.userId &&
      viewer.ageTier === "18_PLUS_VERIFIED",
  );
}

/**
 * Layer 1 (menu render) & Layer 2 (order gate) 18+ lock:
 * blocks BOTH alcohol AND energy drinks for <18 minors & unverified Guests.
 */
export function evaluateFoodItemAccess(
  item: Pick<
    FoodLegalItemInput,
    "isAlcohol" | "isEnergyDrink" | "containsAlcoholCombo" | "containsEnergyDrinkCombo"
  >,
  viewer: FoodViewerContext | null | undefined,
): ItemAccessDecision {
  const restricted = isAgeRestrictedItem(item);
  if (!restricted) {
    return {
      allowed: true,
      isAgeRestricted: false,
      lockedAtRender: false,
      reason: "OK",
      badgeCopy: null,
    };
  }
  if (isVerifiedAdult18Plus(viewer)) {
    return {
      allowed: true,
      isAgeRestricted: true,
      lockedAtRender: false,
      reason: "OK",
      badgeCopy: null,
    };
  }
  return {
    allowed: false,
    isAgeRestricted: true,
    lockedAtRender: true,
    reason: "AGE_18_REQUIRED",
    badgeCopy: {
      ro: "🔒 18+ · Alcool și energizante interzise minorilor",
      en: "🔒 18+ · Alcohol & energy drinks restricted",
    },
  };
}

/**
 * Extracts 11% and 21% VAT from VAT-inclusive integer bani prices (Legea 141/2025).
 * Matches `supabase/functions/food-menu/store.ts` byte-for-byte.
 */
export function computeOrderVat(lines: readonly OrderLineWithItem[]): VatBreakdown {
  let subtotalBani = 0;
  let gross11 = 0;
  let gross21 = 0;
  let vat11Bani = 0;
  let vat21Bani = 0;

  for (const line of lines) {
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      throw new RangeError(`Invalid line quantity: ${line.quantity}`);
    }
    if (!Number.isInteger(line.item.priceBani) || line.item.priceBani < 0) {
      throw new RangeError(`Invalid priceBani: ${line.item.priceBani}`);
    }
    const gross = line.item.priceBani * line.quantity;
    subtotalBani += gross;
    const lineVat = Math.round((gross * line.item.vatRate) / (100 + line.item.vatRate));
    if (line.item.vatRate === 11) {
      gross11 += gross;
      vat11Bani += lineVat;
    } else {
      gross21 += gross;
      vat21Bani += lineVat;
    }
  }

  return {
    subtotalBani,
    net11Bani: gross11 - vat11Bani,
    vat11Bani,
    net21Bani: gross21 - vat21Bani,
    vat21Bani,
    totalBani: subtotalBani,
  };
}

/**
 * Validates `1 order = 1 vendor`, Legea 61/1991 & 42/2024 18+ lock on BOTH
 * alcohol AND energy drinks, Legea 141/2025 dual VAT consistency, and
 * Legea 317/2024 paperless receipt default OFF.
 */
export function validateOrderLegalAndVendor(params: {
  readonly targetVendorId: string;
  readonly lines: readonly OrderLineWithItem[];
  readonly viewer: FoodViewerContext | null | undefined;
  readonly printFiscalReceipt?: boolean;
}): OrderValidationResult {
  if (params.lines.length === 0) {
    return {
      ok: false,
      error: "EMPTY_ORDER",
      messageI18n: { ro: "Adaugă cel puțin un preparat în coș", en: "Add at least one item to your order" },
    };
  }

  let ageCheckRequired = false;
  for (const line of params.lines) {
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 50) {
      return {
        ok: false,
        error: "INVALID_QUANTITY",
        messageI18n: { ro: "Cantitatea trebuie să fie între 1 și 50", en: "Quantity must be between 1 and 50" },
      };
    }
    if (line.item.vendorId !== params.targetVendorId) {
      return {
        ok: false,
        error: "MULTI_VENDOR_ORDER",
        messageI18n: {
          ro: "O comandă poate conține preparate de la un singur stand",
          en: "1 order = 1 vendor; start a separate order for another stall",
        },
      };
    }
    if (line.item.isAvailable === false) {
      return {
        ok: false,
        error: "ITEM_UNAVAILABLE",
        messageI18n: { ro: "Produsul nu este disponibil momentan", en: "This item is currently unavailable" },
      };
    }

    const expectedMinVat = classifyVatRate(line.item);
    if (expectedMinVat === 21 && line.item.vatRate !== 21) {
      return {
        ok: false,
        error: "INVALID_VAT_RATE_FOR_ITEM",
        messageI18n: {
          ro: "Alcoolul și energizantele necesită TVA 21% (Legea 141/2025)",
          en: "Alcohol and energy drinks require 21% VAT (Law 141/2025)",
        },
      };
    }

    const access = evaluateFoodItemAccess(line.item, params.viewer);
    if (!access.allowed) {
      return {
        ok: false,
        error: "AGE_18_REQUIRED",
        messageI18n: {
          ro: "Produsele cu alcool sau energizante necesită verificare 18+ (Legea 61/1991 & 42/2024)",
          en: "Alcohol and energy drinks require 18+ verification (Laws 61/1991 & 42/2024)",
        },
      };
    }
    if (access.isAgeRestricted) {
      ageCheckRequired = true;
    }
  }

  return {
    ok: true,
    ageCheckRequired,
    vat: computeOrderVat(params.lines),
    printFiscalReceipt: params.printFiscalReceipt ?? DEFAULT_PRINT_FISCAL_RECEIPT,
  };
}

/**
 * Pure double-entry integer-bani debit for Cloud Pre-Order Wristband Pocket (0.00 RON fee).
 */
export function applyWristbandOrderDebit(params: {
  readonly walletBalanceBani: number;
  readonly orderTotalBani: number;
  readonly txGroupId: string;
  readonly memo?: string;
}): DoubleEntryLedgerPair {
  if (!Number.isInteger(params.walletBalanceBani) || params.walletBalanceBani < 0) {
    throw new RangeError("walletBalanceBani must be a non-negative integer");
  }
  if (!Number.isInteger(params.orderTotalBani) || params.orderTotalBani <= 0) {
    throw new RangeError("orderTotalBani must be a positive integer");
  }
  if (params.walletBalanceBani < params.orderTotalBani) {
    throw new Error("INSUFFICIENT_WRISTBAND_BALANCE");
  }

  const balanceAfterBani = params.walletBalanceBani - params.orderTotalBani;
  const memo = params.memo ?? "food order";
  return {
    txGroupId: params.txGroupId,
    amountBani: params.orderTotalBani,
    feeBani: WRISTBAND_PLATFORM_FEE_BANI,
    balanceBeforeBani: params.walletBalanceBani,
    balanceAfterBani,
    entries: [
      {
        direction: "debit",
        accountSide: "USER_POCKET",
        amountBani: params.orderTotalBani,
        feeBani: 0,
        balanceAfterBani,
        memo,
      },
      {
        direction: "credit",
        accountSide: "MERCHANT_CLEARING",
        amountBani: params.orderTotalBani,
        feeBani: 0,
        balanceAfterBani,
        memo,
      },
    ],
  };
}

/**
 * Instant 0.00 RON void/rollback back into the user's Cloud Pre-Order Wristband Pocket.
 */
export function applyWristbandOrderVoid(params: {
  readonly walletBalanceBani: number;
  readonly refundTotalBani: number;
  readonly txGroupId: string;
  readonly memo?: string;
}): DoubleEntryLedgerPair {
  if (!Number.isInteger(params.walletBalanceBani) || params.walletBalanceBani < 0) {
    throw new RangeError("walletBalanceBani must be a non-negative integer");
  }
  if (!Number.isInteger(params.refundTotalBani) || params.refundTotalBani <= 0) {
    throw new RangeError("refundTotalBani must be a positive integer");
  }

  const balanceAfterBani = params.walletBalanceBani + params.refundTotalBani;
  const memo = params.memo ?? "food order auto-void";
  return {
    txGroupId: params.txGroupId,
    amountBani: params.refundTotalBani,
    feeBani: WRISTBAND_PLATFORM_FEE_BANI,
    balanceBeforeBani: params.walletBalanceBani,
    balanceAfterBani,
    entries: [
      {
        direction: "debit",
        accountSide: "MERCHANT_CLEARING",
        amountBani: params.refundTotalBani,
        feeBani: 0,
        balanceAfterBani,
        memo,
      },
      {
        direction: "credit",
        accountSide: "USER_POCKET",
        amountBani: params.refundTotalBani,
        feeBani: 0,
        balanceAfterBani,
        memo,
      },
    ],
  };
}

/** 2-phase manual card auth hold auto-voids at 0 RON after 180s without kitchen acceptance. */
export function shouldAutoVoidCardHold(params: {
  readonly authorizedAtMs: number;
  readonly nowMs: number;
  readonly kitchenAccepted: boolean;
}): boolean {
  if (params.kitchenAccepted) return false;
  return params.nowMs - params.authorizedAtMs >= CARD_HOLD_TIMEOUT_MS;
}

/**
 * Checks if adding `nextItem` to a cart holding `currentVendorId` triggers the
 * `1 order = 1 vendor` separate-order prompt.
 */
export function checkSingleVendorCartSwitch(params: {
  readonly currentVendorId: string | null;
  readonly nextItemVendorId: string;
  readonly nextVendorName: string;
}): { readonly requiresNewOrderPrompt: boolean; readonly promptI18n: I18nCopy | null } {
  if (!params.currentVendorId || params.currentVendorId === params.nextItemVendorId) {
    return { requiresNewOrderPrompt: false, promptI18n: null };
  }
  return {
    requiresNewOrderPrompt: true,
    promptI18n: {
      ro: `Începi comandă nouă la ${params.nextVendorName}?`,
      en: `Start new order at ${params.nextVendorName}?`,
    },
  };
}
