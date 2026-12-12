/**
 * Tier 6 Colaborări legal & commercial guardrails (docs/SPEC.md Section 11.1, Skill 06 Block 4).
 *
 * Covers:
 *   - EU DSA Art. 28 double-blind `age_tier` gate (zero self-declared "Am 18 ani" checkboxes).
 *   - Server-side alcohol exclusion from `< 18` (Legea 148/2000 & 504/2002) age companion check.
 *   - Competitor-exclusion Vision guard (no rival brand logos in a claimed clip).
 *   - Legea 363/2007 mandatory `#publicitate` / `#ad` disclosure on paid deals.
 *   - OUG 18/2026 anti-greenwashing (no unproven green claims).
 *   - CNA 116/2026 broadcast notice trigger for `>= 100k` reach.
 *   - Art. 114 Cod Fiscal 10% withholding vs PFA/SRL B2B net calculator.
 */

/** Age tiers resolved server-side from the signed JWT ticket claim. No client self-declaration exists. */
export const AGE_TIERS = ["18_PLUS_VERIFIED", "MINOR_OR_UNVERIFIED"] as const;
export type AgeTier = (typeof AGE_TIERS)[number];

/** CNA 116/2026 broadcast-notice reach threshold. */
export const CNA_NOTICE_REACH_THRESHOLD = 100_000;

/** Art. 114 Cod Fiscal withholding rate on "venituri din alte surse" (10%). */
export const ART_114_WITHHOLDING_RATE = 0.1;

/** Mandatory Legea 363/2007 disclosure tags for any paid/commercial deal. */
export const REQUIRED_DISCLOSURE_TAGS = Object.freeze(["#publicitate", "#ad"] as const);

/** Known festival brand partners and whether each promotes alcohol (Skill 06 Block 1). */
export const BRAND_PARTNERS = Object.freeze({
  "coca-cola": Object.freeze({ displayName: "Coca-Cola", isAlcohol: false } as const),
  fanta: Object.freeze({ displayName: "Fanta", isAlcohol: false } as const),
  bt: Object.freeze({ displayName: "Banca Transilvania", isAlcohol: false } as const),
  emag: Object.freeze({ displayName: "eMAG", isAlcohol: false } as const),
  lidl: Object.freeze({ displayName: "Lidl", isAlcohol: false } as const),
  ursus: Object.freeze({ displayName: "Ursus", isAlcohol: true } as const),
} as const);
export type BrandPartnerId = keyof typeof BRAND_PARTNERS;

// ---------------------------------------------------------------------------
// EU DSA Art. 28 double-blind age gate
// ---------------------------------------------------------------------------

export interface AgeGateInput {
  /** Server-resolved tier from the JWT ticket claim; never a client checkbox. */
  readonly viewerAgeTier: AgeTier;
  /** True when the campaign requires a verified adult (paid commercial OR alcohol). */
  readonly campaignRequiresAdult: boolean;
  /** True when the campaign promotes alcohol (Ursus). */
  readonly campaignIsAlcohol: boolean;
}

export type AgeGateReason = "age_verification_required" | "alcohol_hidden_from_minor";

export interface AgeGateResult {
  readonly allowed: boolean;
  readonly reasons: readonly AgeGateReason[];
}

/**
 * EU DSA Art. 28 double-blind check. A campaign is visible only when the server-verified
 * `age_tier` clears the campaign's requirement. Alcohol campaigns are blocked for any
 * non-`18_PLUS_VERIFIED` viewer regardless of the generic adult flag.
 */
export function evaluateAgeGate(input: AgeGateInput): AgeGateResult {
  const isAdult = input.viewerAgeTier === "18_PLUS_VERIFIED";
  const reasons: AgeGateReason[] = [];
  if (input.campaignIsAlcohol && !isAdult) {
    reasons.push("alcohol_hidden_from_minor");
  }
  if (input.campaignRequiresAdult && !isAdult) {
    reasons.push("age_verification_required");
  }
  return { allowed: reasons.length === 0, reasons };
}

// ---------------------------------------------------------------------------
// Competitor-exclusion Vision guard
// ---------------------------------------------------------------------------

function normalizeBrandToken(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, "-");
}

export interface CompetitorExclusionInput {
  /** The brand running the claimed campaign. */
  readonly campaignBrand: string;
  /** Brands the campaign explicitly forbids from appearing in the clip. */
  readonly excludedBrands: readonly string[];
  /** Brand logos/mentions the Vision model detected in the submitted clip. */
  readonly detectedBrands: readonly string[];
}

export interface CompetitorExclusionResult {
  readonly passed: boolean;
  /** Detected brands that violate the exclusion list (excluding the campaign's own brand). */
  readonly violations: readonly string[];
}

/**
 * Competitor-exclusion Vision guard ("Fără logo-uri rivale!"). Fails when a detected brand is on
 * the exclusion list. The campaign's own brand is always allowed. Matching is case/space-insensitive.
 */
export function evaluateCompetitorExclusion(input: CompetitorExclusionInput): CompetitorExclusionResult {
  const ownBrand = normalizeBrandToken(input.campaignBrand);
  const excluded = new Set(input.excludedBrands.map(normalizeBrandToken));
  const violations: string[] = [];
  for (const detected of input.detectedBrands) {
    const token = normalizeBrandToken(detected);
    if (token === ownBrand) continue;
    if (excluded.has(token)) violations.push(detected);
  }
  return { passed: violations.length === 0, violations };
}

// ---------------------------------------------------------------------------
// Legea 363/2007 #publicitate disclosure + OUG 18/2026 anti-greenwashing
// ---------------------------------------------------------------------------

const GREENWASHING_CLAIM_PATTERNS: readonly RegExp[] = Object.freeze([
  /\beco[\s-]?friendly\b/i,
  /\b100\s*%\s*(?:natural|verde|green|reciclabil|recyclable|sustenabil|sustainable)\b/i,
  /\bzero\s+emisii\b/i,
  /\bcarbon[\s-]?neutr/i,
  /\bprietenos\s+cu\s+mediul\b/i,
]);

export interface DisclosureInput {
  /** Caption text of the paid clip. */
  readonly caption: string;
  /** Hashtags attached out of band (in addition to any inside the caption). */
  readonly hashtags?: readonly string[];
  /** True when the deal is paid/commercial and therefore must disclose (Legea 363/2007). */
  readonly isPaid: boolean;
  /** True when the brief carries a substantiated environmental certification. */
  readonly hasSubstantiatedGreenProof?: boolean;
}

export type DisclosureReason =
  | "missing_publicitate_disclosure"
  | "unsubstantiated_green_claim";

export interface DisclosureResult {
  readonly compliant: boolean;
  readonly reasons: readonly DisclosureReason[];
  /** Disclosure tags that are still missing from the caption/hashtags. */
  readonly missingTags: readonly string[];
}

function collectTags(caption: string, hashtags: readonly string[] = []): Set<string> {
  const tags = new Set<string>();
  for (const tag of hashtags) {
    const trimmed = tag.trim().toLowerCase();
    if (trimmed.length > 0) tags.add(trimmed.startsWith("#") ? trimmed : `#${trimmed}`);
  }
  for (const match of caption.matchAll(/#[\p{L}\p{N}_]+/gu)) {
    tags.add(match[0].toLowerCase());
  }
  return tags;
}

/**
 * Validates Legea 363/2007 `#publicitate` disclosure and OUG 18/2026 anti-greenwashing on a
 * paid caption. Unpaid posts skip the disclosure requirement but green claims are still checked.
 */
export function evaluateDisclosureCompliance(input: DisclosureInput): DisclosureResult {
  const tags = collectTags(input.caption, input.hashtags);
  const reasons: DisclosureReason[] = [];
  const missingTags: string[] = [];

  if (input.isPaid) {
    for (const required of REQUIRED_DISCLOSURE_TAGS) {
      if (!tags.has(required)) missingTags.push(required);
    }
    if (missingTags.length > 0) reasons.push("missing_publicitate_disclosure");
  }

  if (input.hasSubstantiatedGreenProof !== true) {
    const hasGreenClaim = GREENWASHING_CLAIM_PATTERNS.some((pattern) => pattern.test(input.caption));
    if (hasGreenClaim) reasons.push("unsubstantiated_green_claim");
  }

  return { compliant: reasons.length === 0, reasons, missingTags };
}

// ---------------------------------------------------------------------------
// CNA 116/2026 broadcast notice trigger
// ---------------------------------------------------------------------------

/** True when a campaign's projected reach crosses the CNA 116/2026 `>= 100k` notice threshold. */
export function requiresCnaBroadcastNotice(projectedReach: number): boolean {
  if (!Number.isFinite(projectedReach) || projectedReach < 0) {
    throw new RangeError("projectedReach must be a finite non-negative number");
  }
  return projectedReach >= CNA_NOTICE_REACH_THRESHOLD;
}

// ---------------------------------------------------------------------------
// Art. 114 10% withholding vs PFA / SRL B2B net calculator
// ---------------------------------------------------------------------------

export const PAYOUT_ENTITY_TYPES = ["INDIVIDUAL", "PFA", "SRL"] as const;
export type PayoutEntityType = (typeof PAYOUT_ENTITY_TYPES)[number];

export interface PayoutTaxInput {
  /** Gross payout in euro cents (matches `payout_rate_eur_cents` in the schema). */
  readonly grossEurCents: number;
  readonly entityType: PayoutEntityType;
}

export interface PayoutTaxResult {
  readonly entityType: PayoutEntityType;
  readonly grossEurCents: number;
  /** 10% Art. 114 withholding applied by StageBuddy for individuals; 0 for PFA/SRL B2B invoices. */
  readonly withheldEurCents: number;
  /** Net paid to the creator after any platform withholding. */
  readonly netEurCents: number;
  /** True when the creator self-invoices (PFA/SRL) so no platform withholding applies. */
  readonly isB2bSelfInvoiced: boolean;
}

/**
 * Computes the net payout. For an `INDIVIDUAL` ("venituri din alte surse"), StageBuddy withholds
 * 10% at source per Art. 114 Cod Fiscal. A `PFA`/`SRL` invoices B2B, so no platform withholding
 * applies and they settle their own tax/VAT. Rounding uses banker-safe half-up on cents.
 */
export function computePayoutTax(input: PayoutTaxInput): PayoutTaxResult {
  if (!Number.isInteger(input.grossEurCents) || input.grossEurCents < 0) {
    throw new RangeError("grossEurCents must be a non-negative integer (euro cents)");
  }
  const isB2bSelfInvoiced = input.entityType === "PFA" || input.entityType === "SRL";
  const withheldEurCents = isB2bSelfInvoiced
    ? 0
    : Math.round(input.grossEurCents * ART_114_WITHHOLDING_RATE);
  return {
    entityType: input.entityType,
    grossEurCents: input.grossEurCents,
    withheldEurCents,
    netEurCents: input.grossEurCents - withheldEurCents,
    isB2bSelfInvoiced,
  };
}
