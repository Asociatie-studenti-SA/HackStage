/**
 * Shared Tier 6 "Colaborări" (Brand Partners) domain types
 * matching docs/SPEC.md Section 11 and Skill 06.
 */

export type AgeTier = "18_PLUS_VERIFIED" | "MINOR_OR_UNVERIFIED";
export type CampaignPlatform = "tiktok" | "instagram" | "youtube";
export type CampaignPlatformFilter = "all" | CampaignPlatform;
export type BookmarkAction = "save" | "unsave" | "toggle";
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
export type VerificationStatus = "PENDING" | "VERIFIED" | "FAILED";
export type EscrowCheckpoint = "T24" | "T48" | "T72";

export interface I18nText {
  ro: string;
  en: string;
}

export interface PartnerAuthContext {
  userId: string;
  ticketId: string | null;
  isAdult18Plus: boolean;
  ageTier: AgeTier;
  ticketLinked: boolean;
}

export interface BrandCampaignRow {
  id: string;
  slug: string;
  brand_name: string;
  brand_handle: string;
  platform: CampaignPlatform;
  logo_plate_bg: string;
  logo_url: string;
  payout_rate_eur_cents: number;
  payout_label_i18n: I18nText;
  total_budget_bani: number;
  budget_remaining_bani: number;
  payout_reserve_bani: number;
  slots_total: number;
  slots_remaining: number;
  min_followers: number;
  min_median_views: number;
  min_engagement_rate: number;
  min_posts_90d: number;
  target_age_range: string;
  is_alcohol: boolean;
  requires_18_plus: boolean;
  is_micro_perk: boolean;
  required_hashtag: string;
  licensed_track_label: string;
  competitor_exclusions: string[];
  cerinte_summary_i18n: I18nText;
  alcohol_warning_i18n: I18nText | null;
  sponsor_cui_vat: string;
  niche_tags: string[];
  is_active: boolean;
}

export interface CreatorMetricsSnapshot {
  user_id: string;
  verified_platforms: CampaignPlatform[];
  youtube_handle: string | null;
  followers: number;
  median_views_10: number;
  engagement_rate: number;
  posts_last_90d: number;
  completion_rate_eb: number;
  niche_tags: string[];
}

export interface UnlockDelta {
  metric: "followers" | "median_views_10" | "engagement_rate" | "posts_last_90d";
  current: number;
  required: number;
  delta: number;
  label_i18n: I18nText;
}

export interface RankedBrandCampaign extends BrandCampaignRow {
  tier: 1 | 2 | 3;
  tier_label: "TIER_1_QUALIFIED" | "TIER_2_STRETCH" | "TIER_3_LOCKED" | "MICRO_PERK";
  rank_score: number;
  match_pct: number;
  saved: boolean;
  can_claim: boolean;
  locked_reason: string | null;
  unlock_deltas: UnlockDelta[];
  disclosure_preview: {
    brand_handle: string;
    mandatory_hashtags: string[];
    disclosure_locked: true;
    audio_options: readonly AudioChoice[];
  };
}

export interface BrandCampaignsResponse {
  mode: "sandbox" | "supabase";
  age_tier: AgeTier;
  platform_filter: CampaignPlatformFilter;
  campaigns: RankedBrandCampaign[];
  tiers: {
    tier1_qualified: RankedBrandCampaign[];
    tier2_stretch: RankedBrandCampaign[];
    tier3_locked: RankedBrandCampaign[];
    micro_perks: RankedBrandCampaign[];
  };
  saved_campaign_ids: string[];
  alcohol_excluded: boolean;
  creator_profile: CreatorMetricsSnapshot | null;
}

export interface BookmarkToggleResponse {
  campaign_id: string;
  saved: boolean;
  saved_campaign_ids: string[];
}

export interface CreatorVerificationRow {
  id: string;
  user_id: string;
  platform: "youtube";
  handle: string;
  bio_code: string;
  status: VerificationStatus;
  external_channel_id: string | null;
  followers_count: number;
  median_views_10: number;
  engagement_rate: number;
  posts_last_90d: number;
  issued_at: string;
  expires_at: string;
  verified_at: string | null;
}

export interface AntiFakeBaselineResult {
  passed: boolean;
  failed_gates: string[];
  followers_ok: boolean;
  median_views_ok: boolean;
  views_to_followers_ok: boolean;
  engagement_rate_ok: boolean;
  posts_90d_ok: boolean;
}

export interface YouTubeChallengeResponse {
  action: "challenge";
  challenge_id: string;
  platform: "youtube";
  handle: string;
  bio_code: string;
  status: VerificationStatus;
  expires_at: string;
  latency_ms: number;
}

export interface YouTubeVerifyResponse {
  action: "verify";
  verified: true;
  challenge_id: string;
  platform: "youtube";
  handle: string;
  channel_id: string;
  bio_code: string;
  followers_count: number;
  anti_fake: AntiFakeBaselineResult;
  source: "sandbox" | "youtube_api";
  latency_ms: number;
}

export interface CampaignClaimRow {
  id: string;
  campaign_id: string;
  user_id: string;
  status: ClaimStatus;
  audio_choice: AudioChoice;
  audio_tier: "TIER_A_BRAND_AD" | "TIER_B_ORGANIC";
  audio_label: string;
  disclosure_locked: true;
  mandatory_hashtags: string[];
  brand_handle: string;
  video_id: string | null;
  claimed_at: string;
  expires_at: string;
  completed_at: string | null;
}

export interface CampaignClaimResponse {
  claim: CampaignClaimRow;
  campaign_slots_remaining: number;
  budget_remaining_bani: number;
  ttl_hours: 24;
  deep_link: string;
  handoff_lock: {
    campaign_id: string;
    brand_handle: string;
    mandatory_hashtags: string[];
    disclosure_locked: true;
    burn_into_video: false;
    audio_choice: AudioChoice;
    audio_tier: "TIER_A_BRAND_AD" | "TIER_B_ORGANIC";
    audio_label: string;
    cna_116_2026_notice_required: boolean;
  };
}

export interface CampaignEscrowEntryRow {
  id: string;
  claim_id: string;
  campaign_id: string;
  user_id: string;
  status: EscrowStatus;
  caption: string;
  hashtags: string[];
  brand_content_toggle: boolean;
  tag_snapshot_sha256: string;
  vision_competitor_clear: boolean;
  detected_competitors: string[];
  t0_locked_at: string;
  t24_checked_at: string | null;
  t48_checked_at: string | null;
  t72_verified_at: string | null;
  settled_at: string | null;
  payout_rail: PayoutRail | null;
  tax_regime: TaxRegime | null;
  gross_amount_bani: number;
  platform_fee_bani: number;
  tax_withheld_bani: number;
  net_payout_bani: number;
  invoice_required: boolean;
  sponsor_cui_vat: string;
}

export interface EscrowLedgerResponse {
  mode: "sandbox" | "supabase";
  entries: CampaignEscrowEntryRow[];
}

export interface EscrowSettlementBreakdown {
  payout_rail: PayoutRail;
  tax_regime: TaxRegime;
  gross_amount_bani: number;
  platform_fee_bani: number;
  tax_withheld_bani: number;
  tax_rate_bps: number;
  net_payout_bani: number;
  invoice_required: boolean;
  legal_basis: string;
}
