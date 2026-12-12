/**
 * Shared Tier 5 backend contract implemented by both the offline sandbox
 * store and the Supabase REST adapter (docs/SPEC.md Section 10.3).
 */

import type {
  FoodMenuResponse,
  FoodOrderResponse,
  QrRedeemResult,
  SafetyReportResult,
} from "./store.ts";
import type { PaymentRail } from "./types.ts";

/** One requested line in a food order. */
export interface OrderLineInput {
  menu_item_id: string;
  quantity: number;
}

/** Caller identity + age gate resolved from the request. */
export interface FoodAuthContext {
  userId: string;
  isAdult18Plus: boolean;
}

export interface FoodBackend {
  readonly mode: "sandbox" | "supabase";
  resolveAuth(request: Request, options: { required: boolean }): FoodAuthContext | null;
  getMenu(params: {
    auth: FoodAuthContext | null;
    vendorSlug: string | null;
    cuisine: string | null;
  }): FoodMenuResponse | Promise<FoodMenuResponse>;
  placeOrder(params: {
    auth: FoodAuthContext;
    vendorId: string;
    lines: OrderLineInput[];
    paymentRail: PaymentRail;
    printFiscalReceipt: boolean;
  }): FoodOrderResponse | Promise<FoodOrderResponse>;
  redeemQr(params: {
    auth: FoodAuthContext;
    qrPayload: string;
    laneId: number;
    wristbandVerified18Plus: boolean;
  }): QrRedeemResult | Promise<QrRedeemResult>;
  submitSafetyReport(params: {
    auth: FoodAuthContext;
    orderId: string;
    issueTags: string[];
    medicalConsent: boolean;
    hasPhoto: boolean;
  }): SafetyReportResult | Promise<SafetyReportResult>;
}

export interface FoodDependencies {
  backend?: FoodBackend;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}
