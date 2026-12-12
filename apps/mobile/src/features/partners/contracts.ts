/**
 * Tier 6 "Colaborări" domain contracts (docs/SPEC.md Section 11 & Skill 06).
 *
 * Mirrors `packages/shared/src/partners/*` and S30 Edge Functions
 * (`brand-campaigns`, `youtube-verify`, `campaign-claim`, `campaign-escrow`)
 * with zero raw hex literals, zero client-bundled secrets, and EU DSA Art. 28
 * double-blind `age_tier` enforcement.
 */

export type Locale = "ro" | "en";
export type ThemeMode = "light_plum" | "night_oled" | "sunlight_hbm";

/** Server-resolved age tier from the signed JWT ticket claim (never a self-declared checkbox). */
export type AgeTier = "18_PLUS_VERIFIED" | "MINOR_OR_UNVERIFIED";

export type CampaignPlatform = "tiktok" | "instagram" | "youtube";
export type CampaignPlatformFilter = "all" | CampaignPlatform;

export type AudioChoice = "TIER_A_BRAND_AD" | "ORIGINAL_MIC_VOICE_ONLY";

export type ClaimStatus = "ACTIVE" | "EXPIRED" | "COMPLETED" | "CANCELLED";

export type EscrowStatus =
  | "BLOCAT"
  | "T24_OK"
  | "T48_OK"
  | "T72_VERIFIED"
  | "ELIBERAT"
  | "DISPUTED_TAG_REMOVED"
  | "BLOCKED_COMPETITOR";

export type PayoutRail = "wristband" | "stripe" | "iban";
export type TaxRegime = "individual" | "pfa_srl";
export type EscrowCheckpoint = "T24" | "T48" | "T72";

export type BrandLogoPlateVariant = "white" | "soft" | "ursus_cream" | "lidl_blue";

export type PartnerBrandId =
  | "coca-cola"
  | "fanta"
  | "bt"
  | "emag"
  | "lidl"
  | "ursus"
  | "stagebuddy";

export interface I18nText {
  readonly ro: string;
  readonly en: string;
}

export interface PartnerTicketClaims {
  readonly ticket_id: string | null;
  readonly is_adult_18_plus: boolean;
  readonly age_tier: AgeTier;
}

export interface PartnerCampaign {
  readonly id: string;
  readonly slug: string;
  readonly brand_id: PartnerBrandId;
  readonly brand_name: string;
  readonly brand_handle: string;
  readonly brand_monogram: string;
  readonly platform: CampaignPlatform;
  readonly logo_plate_variant: BrandLogoPlateVariant;
  readonly logo_url: string;
  readonly payout_rate_eur_cents: number;
  readonly payout_label_i18n: I18nText;
  readonly payout_reserve_bani: number;
  readonly slots_total: number;
  readonly slots_remaining: number;
  readonly claim_ttl_hours: number;
  readonly min_followers: number;
  readonly min_median_views: number;
  readonly min_engagement_rate: number;
  readonly min_posts_90d: number;
  readonly target_age_range: string;
  readonly is_alcohol: boolean;
  readonly requires_18_plus: boolean;
  readonly is_micro_perk: boolean;
  readonly required_hashtag: string;
  readonly licensed_track_label: string;
  readonly competitor_exclusions: readonly string[];
  readonly cerinte_summary_i18n: I18nText;
  readonly deliverable_brief_i18n: I18nText;
  readonly alcohol_warning_i18n: I18nText | null;
  readonly sponsor_cui_vat: string;
  readonly niche_tags: readonly string[];
  readonly projected_reach: number;
  readonly has_substantiated_green_proof: boolean;
  readonly is_active: boolean;
}

export interface CreatorMetricsSnapshot {
  readonly user_id: string;
  readonly verified_platforms: readonly CampaignPlatform[];
  readonly youtube_handle: string | null;
  readonly followers: number;
  readonly median_views_10: number;
  readonly engagement_rate: number;
  readonly posts_last_90d: number;
  readonly completion_rate_eb: number;
  readonly niche_tags: readonly string[];
}

export interface UnlockDelta {
  readonly metric: "followers" | "median_views_10" | "engagement_rate" | "posts_last_90d";
  readonly current: number;
  readonly required: number;
  readonly delta: number;
  readonly label_i18n: I18nText;
}

export interface DisclosurePreview {
  readonly brand_handle: string;
  readonly mandatory_hashtags: readonly string[];
  readonly disclosure_locked: true;
  readonly audio_options: readonly AudioChoice[];
}

export interface RankedPartnerCampaign extends PartnerCampaign {
  readonly tier: 1 | 2 | 3;
  readonly tier_label: "TIER_1_QUALIFIED" | "TIER_2_STRETCH" | "TIER_3_LOCKED" | "MICRO_PERK";
  readonly rank_score: number;
  readonly match_pct: number;
  readonly saved: boolean;
  readonly can_claim: boolean;
  readonly locked_reason: string | null;
  readonly unlock_deltas: readonly UnlockDelta[];
  readonly anti_fake_passed: boolean;
  readonly cna_notice_required: boolean;
  readonly disclosure_preview: DisclosurePreview;
}

export interface PartnerCampaignFeedPayload {
  readonly mode: "sandbox" | "remote";
  readonly age_tier: AgeTier;
  readonly platform_filter: CampaignPlatformFilter;
  readonly campaigns: readonly RankedPartnerCampaign[];
  readonly tiers: {
    readonly tier1_qualified: readonly RankedPartnerCampaign[];
    readonly tier2_stretch: readonly RankedPartnerCampaign[];
    readonly tier3_locked: readonly RankedPartnerCampaign[];
    readonly micro_perks: readonly RankedPartnerCampaign[];
  };
  readonly saved_campaign_ids: readonly string[];
  readonly alcohol_excluded: boolean;
  readonly creator_profile: CreatorMetricsSnapshot | null;
}

export interface YouTubeChallengeResult {
  readonly action: "challenge";
  readonly challenge_id: string;
  readonly handle: string;
  readonly bio_code: string;
  readonly expires_at: string;
  readonly latency_ms: number;
}

export interface YouTubeVerifyResult {
  readonly action: "verify";
  readonly verified: boolean;
  readonly challenge_id: string;
  readonly handle: string;
  readonly channel_id: string;
  readonly bio_code: string;
  readonly followers_count: number;
  readonly median_views_10: number;
  readonly engagement_rate: number;
  readonly posts_last_90d: number;
  readonly anti_fake_passed: boolean;
  readonly anti_fake_reasons: readonly string[];
  readonly within_soft_target: boolean;
  readonly latency_ms: number;
  readonly source: "sandbox" | "edge_function";
}

export interface CampaignClaimResult {
  readonly claim_id: string;
  readonly campaign_id: string;
  readonly status: ClaimStatus;
  readonly audio_choice: AudioChoice;
  readonly audio_tier: "TIER_A_BRAND_AD" | "TIER_B_ORGANIC";
  readonly audio_label: string;
  readonly brand_handle: string;
  readonly mandatory_hashtags: readonly string[];
  readonly disclosure_locked: true;
  readonly burn_into_video: false;
  readonly ttl_hours: 24;
  readonly claimed_at: string;
  readonly expires_at: string;
  readonly campaign_slots_remaining: number;
  readonly deep_link: string;
  readonly cna_116_2026_notice_required: boolean;
}

export interface EscrowLedgerEntry {
  readonly id: string;
  readonly claim_id: string;
  readonly campaign_id: string;
  readonly status: EscrowStatus;
  readonly caption: string;
  readonly hashtags: readonly string[];
  readonly brand_content_toggle: boolean;
  readonly tag_snapshot_sha256: string;
  readonly vision_competitor_clear: boolean;
  readonly detected_competitors: readonly string[];
  readonly t0_locked_at: string;
  readonly t24_checked_at: string | null;
  readonly t48_checked_at: string | null;
  readonly t72_verified_at: string | null;
  readonly settled_at: string | null;
  readonly payout_rail: PayoutRail | null;
  readonly tax_regime: TaxRegime | null;
  readonly gross_amount_bani: number;
  readonly tax_withheld_bani: number;
  readonly net_payout_bani: number;
  readonly invoice_required: boolean;
  readonly sponsor_cui_vat: string;
}

export type PartnerListRow =
  | {
      readonly kind: "dsa_notice";
      readonly key: string;
    }
  | {
      readonly kind: "section_header";
      readonly key: string;
      readonly section: "tier1" | "tier2_stretch" | "tier3_micro";
      readonly count: number;
    }
  | {
      readonly kind: "campaign_card";
      readonly key: string;
      readonly campaign: RankedPartnerCampaign;
    }
  | {
      readonly kind: "empty_state";
      readonly key: string;
      readonly filteredBySaved: boolean;
    };
