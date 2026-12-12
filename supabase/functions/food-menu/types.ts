/**
 * Shared Tier 5 "Mâncare" domain types (docs/SPEC.md Section 10).
 *
 * Tables mirrored in the deterministic sandbox store:
 *   food_vendors, food_menu_items, wristband_wallets, wallet_ledger_entries,
 *   food_orders, food_order_items, food_safety_reports, stall_outbreak_alerts.
 */

export interface I18nText {
  ro: string;
  en: string;
}

/** Dual VAT rail (Legea 141/2025): 11% food/water vs 21% alcohol/energy/sodas. */
export type VatRate = 11 | 21;

/** Payment rail (docs/SPEC.md Section 10.1). */
export type PaymentRail = "card" | "wristband";

/** Food order lifecycle across pay, QR issue, and vendor pickup. */
export type FoodOrderStatus =
  | "PENDING_PAYMENT"
  | "AUTHORIZED"
  | "PAID"
  | "QR_ISSUED"
  | "QR_SCANNED_COMPLETED"
  | "VOIDED"
  | "CANCELED";

/** Age gate resolved from the linked ticket / JWT claims. */
export type AgeTier = "18_PLUS_VERIFIED" | "MINOR_OR_UNVERIFIED";

export interface FoodVendorRow {
  id: string;
  slug: string;
  name: string;
  cuisine: "chinezesc" | "traditional" | "vegan" | "general";
  /** Editorial accent token key (never a raw hex). */
  accent_token: string;
  rating: number;
  prep_min: number;
  prep_max: number;
  zone_label: string;
  /** Minutes of current queue wait; > 35 triggers the Load Shedding strip. */
  wait_minutes: number;
  has_offers: boolean;
}

export interface FoodMenuItemRow {
  id: string;
  vendor_id: string;
  name_i18n: I18nText;
  /** Integer bani (1 RON = 100 bani) to keep fiscal math exact. */
  price_bani: number;
  /** Original pre-discount price in bani; null when no strikethrough. */
  list_price_bani: number | null;
  discount_pct: number;
  vat_rate: VatRate;
  is_alcohol: boolean;
  is_energy_drink: boolean;
  is_available: boolean;
}

export interface WristbandWalletRow {
  wristband_qr_uid: string;
  user_id: string;
  /** Cleared balance in integer bani (double-entry ledger invariant). */
  balance_bani: number;
}

export interface WalletLedgerEntryRow {
  id: string;
  wristband_qr_uid: string;
  order_id: string | null;
  /** "debit" removes from the wallet; "credit" returns on void. */
  direction: "debit" | "credit";
  amount_bani: number;
  balance_after_bani: number;
  memo: string;
  created_at_ms: number;
}

export interface FoodOrderItemRow {
  menu_item_id: string;
  vendor_id: string;
  quantity: number;
  unit_price_bani: number;
  vat_rate: VatRate;
  is_alcohol: boolean;
  is_energy_drink: boolean;
}

export interface FoodOrderRow {
  id: string;
  user_id: string;
  vendor_id: string;
  status: FoodOrderStatus;
  payment_rail: PaymentRail;
  /** Pickup lane; a single lane_id may be scanned-to-complete only once. */
  lane_id: string;
  items: FoodOrderItemRow[];
  subtotal_bani: number;
  vat_11_bani: number;
  vat_21_bani: number;
  total_bani: number;
  print_fiscal_receipt: boolean;
  /** SHA-256 hex of the canonical item list, echoed into the QR payload. */
  items_hash: string;
  /** Single-use anti-replay nonce burned at redemption. */
  nonce: string;
  /** Base45 Ed25519 White Island QR payload once issued. */
  qr_payload: string | null;
  /** Card auth hold expiry (epoch ms); auto-voids at +180s if uncaptured. */
  card_hold_expires_ms: number | null;
  age_check_required: boolean;
  created_at_ms: number;
  updated_at_ms: number;
}

export interface FoodSafetyReportRow {
  id: string;
  order_id: string;
  vendor_id: string;
  user_id: string;
  issue_tags: string[];
  /** GDPR Art. 9 explicit consent; defaults false (unchecked). */
  medical_consent: boolean;
  has_photo: boolean;
  created_at_ms: number;
}

/** 3-signal outbreak engine state for one stall (docs/SPEC.md Section 10.2). */
export interface StallOutbreakAlertRow {
  vendor_id: string;
  /** Distinct users who reported a stomach/nausea issue on completed orders. */
  distinct_reporters: number;
  /** Completed orders at the stall; the denominator for the signals. */
  completed_orders: number;
  signal_a_binomial: boolean;
  signal_b_cusum: boolean;
  signal_c_fisher: boolean;
  /** Number of the three signals currently firing. */
  signals_firing: number;
  /** True only once Ops taps to confirm the halt. */
  stall_halted: boolean;
  /** True once the <= 4°C fridge probe clearance is recorded. */
  fridge_cleared: boolean;
}
