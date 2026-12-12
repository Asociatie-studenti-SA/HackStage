/**
 * Tier 5 "Mâncare" domain contracts (docs/SPEC.md Section 10, Skill 02, Skill 05).
 * Mirrors the S26 Supabase Edge Functions (`food-menu`, `food-order`,
 * `food-qr-redeem`, `food-safety-report`) with zero raw hex or banned imports.
 */

export type Locale = "ro" | "en";
export type ThemeMode = "light_plum" | "night_oled" | "sunlight_hbm";

export interface I18nText {
  readonly ro: string;
  readonly en: string;
}

/** Cuisine filter pills on Page 1 (`% Oferte | Chinezesc | Tradițional | Vegan`). */
export type FoodCuisineFilter = "oferte" | "chinezesc" | "traditional" | "vegan";

export type VendorCuisine = "chinezesc" | "traditional" | "vegan" | "general";

/** Dual VAT rail (Legea 141/2025): 11% food/water vs 21% alcohol/energy/sodas. */
export type VatRate = 11 | 21;

export type PaymentRail = "card" | "wristband";

export type FoodOrderStatus =
  | "PENDING_PAYMENT"
  | "AUTHORIZED"
  | "PAID"
  | "QR_ISSUED"
  | "QR_SCANNED_COMPLETED"
  | "VOIDED"
  | "CANCELED";

export type AgeTier = "18_PLUS_VERIFIED" | "MINOR_OR_UNVERIFIED";

export interface FoodTicketClaims {
  readonly ticket_id: string | null;
  readonly is_adult_18_plus: boolean;
  readonly age_tier: AgeTier;
}

export interface FoodVendor {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly cuisine: VendorCuisine;
  readonly accent_token: string;
  readonly rating: number;
  readonly prep_min: number;
  readonly prep_max: number;
  readonly zone_label: string;
  readonly wait_minutes: number;
  readonly has_offers: boolean;
  readonly load_shedding: boolean;
  readonly items: readonly FoodMenuItem[];
}

export interface FoodMenuItem {
  readonly id: string;
  readonly vendor_id: string;
  readonly name_i18n: I18nText;
  /** Integer bani (1 RON = 100 bani). */
  readonly price_bani: number;
  readonly list_price_bani: number | null;
  readonly discount_pct: number;
  readonly vat_rate: VatRate;
  readonly is_alcohol: boolean;
  readonly is_energy_drink: boolean;
  readonly is_available: boolean;
  /** True for minors & unverified Guests on BOTH alcohol AND energy drinks. */
  readonly age_locked: boolean;
}

export interface FoodCartLine {
  readonly item: FoodMenuItem;
  readonly quantity: number;
}

export interface FoodCart {
  readonly vendor_id: string | null;
  readonly vendor_name: string | null;
  readonly zone_label: string | null;
  readonly prep_min: number | null;
  readonly prep_max: number | null;
  readonly lines: readonly FoodCartLine[];
}

export interface OrderVatBreakdown {
  readonly subtotal_bani: number;
  readonly vat_11_bani: number;
  readonly vat_21_bani: number;
  readonly total_bani: number;
}

export interface FoodOrder {
  readonly order_id: string;
  readonly order_number: number;
  readonly vendor_id: string;
  readonly vendor_name: string;
  readonly zone_label: string;
  readonly customer_first_name: string;
  readonly status: FoodOrderStatus;
  readonly payment_rail: PaymentRail;
  readonly lane_id: number;
  readonly items: readonly FoodCartLine[];
  readonly items_hash: string;
  readonly nonce: string;
  readonly qr_payload: string;
  readonly print_fiscal_receipt: boolean;
  readonly age_check_required: boolean;
  readonly vat: OrderVatBreakdown;
  readonly card_hold_expires_ms: number | null;
  readonly wallet_balance_bani: number | null;
  readonly created_at_ms: number;
  readonly completed_at_ms: number | null;
}

/** Strictly the 5 structured +1h issue pills; zero free-text accepted. */
export type SafetyIssueTag =
  | "stomach_pain"
  | "nausea"
  | "cold_food"
  | "long_wait"
  | "wrong_order";

export interface SafetyPhotoAttachment {
  readonly uri: string;
  readonly byteSize: number;
  readonly exifStripped: boolean;
}

export interface SafetyReportRequest {
  readonly order_id: string;
  readonly issue_tags: readonly SafetyIssueTag[];
  /** GDPR Art. 9 explicit consent; MUST default to false (unchecked). */
  readonly medical_consent: boolean;
  readonly has_photo: boolean;
  readonly photo?: SafetyPhotoAttachment | null;
}

export interface SafetyReportResponse {
  readonly report_id: string;
  readonly order_id: string;
  readonly vendor_id: string;
  readonly medical_cta_shown: boolean;
  readonly message_i18n: I18nText;
}

export interface WellnessCardModel {
  readonly visible: boolean;
  readonly order_id: string;
  readonly vendor_name: string;
  /** Invariant: +6h silent in-app card ALWAYS uses 0 OS push slots. */
  readonly push_slots_used: 0;
}
