/**
 * Strict request-body validators for the Tier 5 "Mâncare" Edge Functions.
 */

import { EdgeHttpError } from "./http.ts";
import type { OrderLineInput } from "./contract.ts";
import type { PaymentRail } from "./types.ts";

const ID_LIKE = /^[a-z0-9][a-z0-9_-]{1,63}$/i;

/** The 5 structured +1h issue pills; zero free-text is accepted (docs: 10.2). */
export const SAFETY_ISSUE_TAGS: readonly string[] = Object.freeze([
  "stomach_pain",
  "nausea",
  "cold_food",
  "long_wait",
  "wrong_order",
]);

/** Issue tags that reveal the Zero-Consent Medical CTA + Art. 9 checkbox. */
export const MEDICAL_ISSUE_TAGS: ReadonlySet<string> = new Set(["stomach_pain", "nausea"]);

function assertNoUnknownKeys(obj: Record<string, unknown>, allowed: ReadonlySet<string>): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      throw new EdgeHttpError(400, "UNKNOWN_FIELD", `Unknown key: ${key}`, { field: key });
    }
  }
}

function requireId(value: unknown, code: string): string {
  if (typeof value !== "string" || !ID_LIKE.test(value)) {
    throw new EdgeHttpError(400, code);
  }
  return value;
}

const ORDER_KEYS = new Set([
  "vendor_id",
  "items",
  "payment_rail",
  "print_fiscal_receipt",
]);

export function validateOrderBody(body: Record<string, unknown>): {
  vendorId: string;
  lines: OrderLineInput[];
  paymentRail: PaymentRail;
  printFiscalReceipt: boolean;
} {
  assertNoUnknownKeys(body, ORDER_KEYS);
  const vendorId = requireId(body.vendor_id, "INVALID_VENDOR_ID");

  if (!Array.isArray(body.items) || body.items.length === 0) {
    throw new EdgeHttpError(400, "EMPTY_ORDER", "At least one line item is required");
  }
  const lines = body.items.map((raw, index) => parseLine(raw, index));

  if (body.payment_rail !== "card" && body.payment_rail !== "wristband") {
    throw new EdgeHttpError(400, "INVALID_PAYMENT_RAIL", "payment_rail must be 'card' or 'wristband'");
  }

  // Paperless receipt default OFF (Legea 317/2024).
  let printFiscalReceipt = false;
  if (body.print_fiscal_receipt !== undefined) {
    if (typeof body.print_fiscal_receipt !== "boolean") {
      throw new EdgeHttpError(400, "INVALID_PRINT_FLAG");
    }
    printFiscalReceipt = body.print_fiscal_receipt;
  }

  return { vendorId, lines, paymentRail: body.payment_rail, printFiscalReceipt };
}

function parseLine(raw: unknown, index: number): OrderLineInput {
  if (typeof raw !== "object" || raw === null) {
    throw new EdgeHttpError(400, "INVALID_LINE", `Line ${index} must be an object`);
  }
  const line = raw as Record<string, unknown>;
  const menuItemId = requireId(line.menu_item_id, "INVALID_MENU_ITEM_ID");
  const quantity = line.quantity;
  if (
    typeof quantity !== "number" ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 50
  ) {
    throw new EdgeHttpError(400, "INVALID_QUANTITY", `Line ${index} quantity must be 1..50`);
  }
  return { menu_item_id: menuItemId, quantity };
}

const REDEEM_KEYS = new Set(["qr_payload", "lane_id", "wristband_verified_18_plus"]);

export function validateRedeemBody(body: Record<string, unknown>): {
  qrPayload: string;
  laneId: number;
  wristbandVerified18Plus: boolean;
} {
  assertNoUnknownKeys(body, REDEEM_KEYS);
  if (typeof body.qr_payload !== "string" || body.qr_payload.trim().length === 0) {
    throw new EdgeHttpError(400, "INVALID_QR_PAYLOAD");
  }
  if (
    typeof body.lane_id !== "number" ||
    !Number.isInteger(body.lane_id) ||
    body.lane_id < 0 ||
    body.lane_id > 255
  ) {
    throw new EdgeHttpError(400, "INVALID_LANE_ID", "lane_id must be an integer 0..255");
  }
  let wristbandVerified = false;
  if (body.wristband_verified_18_plus !== undefined) {
    if (typeof body.wristband_verified_18_plus !== "boolean") {
      throw new EdgeHttpError(400, "INVALID_WRISTBAND_FLAG");
    }
    wristbandVerified = body.wristband_verified_18_plus;
  }
  return {
    qrPayload: body.qr_payload.trim(),
    laneId: body.lane_id,
    wristbandVerified18Plus: wristbandVerified,
  };
}

const SAFETY_KEYS = new Set(["order_id", "issue_tags", "medical_consent", "has_photo"]);

export function validateSafetyBody(body: Record<string, unknown>): {
  orderId: string;
  issueTags: string[];
  medicalConsent: boolean;
  hasPhoto: boolean;
} {
  assertNoUnknownKeys(body, SAFETY_KEYS);
  const orderId = requireId(body.order_id, "INVALID_ORDER_ID");

  if (!Array.isArray(body.issue_tags) || body.issue_tags.length === 0) {
    throw new EdgeHttpError(400, "EMPTY_ISSUE_TAGS", "Select at least one structured issue pill");
  }
  const issueTags: string[] = [];
  for (const tag of body.issue_tags) {
    if (typeof tag !== "string" || !SAFETY_ISSUE_TAGS.includes(tag)) {
      throw new EdgeHttpError(400, "INVALID_ISSUE_TAG", "Only the 5 structured pills are allowed", {
        tag,
      });
    }
    if (!issueTags.includes(tag)) {
      issueTags.push(tag);
    }
  }

  // GDPR Art. 9 checkbox is unchecked by default.
  let medicalConsent = false;
  if (body.medical_consent !== undefined) {
    if (typeof body.medical_consent !== "boolean") {
      throw new EdgeHttpError(400, "INVALID_MEDICAL_CONSENT");
    }
    medicalConsent = body.medical_consent;
  }

  let hasPhoto = false;
  if (body.has_photo !== undefined) {
    if (typeof body.has_photo !== "boolean") {
      throw new EdgeHttpError(400, "INVALID_PHOTO_FLAG");
    }
    hasPhoto = body.has_photo;
  }

  return { orderId, issueTags, medicalConsent, hasPhoto };
}
