import {
  ANTI_FAKE_BASELINES,
  computePayoutTax,
  evaluateAgeGate,
  evaluateAntiFakeBaselines,
  evaluateCompetitorExclusion,
  evaluateDisclosureCompliance,
  rankCampaignForCreator,
  requiresCnaBroadcastNotice,
  type CreatorStats,
  type PayoutEntityType,
} from "../../../../../packages/shared/src/partners/index.ts";
import type {
  AgeTier,
  AudioChoice,
  CampaignPlatformFilter,
  CreatorMetricsSnapshot,
  Locale,
  PartnerCampaign,
  PartnerListRow,
  PartnerTicketClaims,
  RankedPartnerCampaign,
  UnlockDelta,
} from "./contracts.ts";

export const STRETCH_PROXIMITY_FLOOR = 0.6;
export const DSA_ARTICLE_28_URL = "https://eur-lex.europa.eu/eli/reg/2022/2065/oj";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function toSharedStats(creator: CreatorMetricsSnapshot): CreatorStats {
  return {
    followers: creator.followers,
    medianViews: creator.median_views_10,
    engagementRatePct: creator.engagement_rate,
    postsLast90Days: creator.posts_last_90d,
  };
}

function computeNicheSimilarity(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 || b.length === 0) return 0.5;
  const setA = new Set(a.map((tag) => tag.toLowerCase()));
  const setB = new Set(b.map((tag) => tag.toLowerCase()));
  let intersection = 0;
  for (const tag of setB) {
    if (setA.has(tag)) intersection += 1;
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0.5 : intersection / union;
}

function buildUnlockDeltas(
  creator: CreatorMetricsSnapshot,
  reqFollowers: number,
  reqViews: number,
  reqEngagement: number,
  reqPosts: number,
): UnlockDelta[] {
  const deltas: UnlockDelta[] = [];
  if (creator.followers < reqFollowers) {
    const delta = reqFollowers - creator.followers;
    deltas.push({
      metric: "followers",
      current: creator.followers,
      required: reqFollowers,
      delta,
      label_i18n: {
        ro: `+${delta} urmăritori pentru deblocare`,
        en: `+${delta} followers to unlock`,
      },
    });
  }
  if (creator.median_views_10 < reqViews) {
    const delta = reqViews - creator.median_views_10;
    deltas.push({
      metric: "median_views_10",
      current: creator.median_views_10,
      required: reqViews,
      delta,
      label_i18n: {
        ro: `+${delta} vizualizări mediane pentru deblocare`,
        en: `+${delta} median views to unlock`,
      },
    });
  }
  if (creator.engagement_rate < reqEngagement) {
    const delta = round2(reqEngagement - creator.engagement_rate);
    deltas.push({
      metric: "engagement_rate",
      current: creator.engagement_rate,
      required: reqEngagement,
      delta,
      label_i18n: {
        ro: `+${delta}% rată de interacțiune`,
        en: `+${delta}% engagement rate`,
      },
    });
  }
  if (creator.posts_last_90d < reqPosts) {
    const delta = reqPosts - creator.posts_last_90d;
    deltas.push({
      metric: "posts_last_90d",
      current: creator.posts_last_90d,
      required: reqPosts,
      delta,
      label_i18n: {
        ro: `+${delta} postări în 90 zile`,
        en: `+${delta} posts in 90 days`,
      },
    });
  }
  return deltas;
}

/**
 * Resolves the authoritative EU DSA Art. 28 age tier strictly from the
 * server-backed ticket claim. Never accepts client self-declared checkboxes.
 */
export function resolveAuthoritativeAgeTier(
  claims: PartnerTicketClaims | null | undefined,
): AgeTier {
  if (
    claims &&
    claims.ticket_id !== null &&
    claims.is_adult_18_plus === true &&
    claims.age_tier === "18_PLUS_VERIFIED"
  ) {
    return "18_PLUS_VERIFIED";
  }
  return "MINOR_OR_UNVERIFIED";
}

/**
 * Filters campaigns according to EU DSA Art. 28 & Legea 148/2000:
 * alcohol campaigns (Ursus) NEVER enter `< 18` or unverified payloads.
 */
export function filterVisibleCampaignsForAgeTier(
  campaigns: readonly PartnerCampaign[],
  ageTier: AgeTier,
): PartnerCampaign[] {
  return campaigns.filter((campaign) => {
    if (!campaign.is_active) return false;
    if (campaign.is_alcohol) {
      const gate = evaluateAgeGate({
        viewerAgeTier: ageTier,
        campaignRequiresAdult: true,
        campaignIsAlcohol: true,
      });
      return gate.allowed;
    }
    return true;
  });
}

export function rankPartnerCampaign(params: {
  readonly campaign: PartnerCampaign;
  readonly ageTier: AgeTier;
  readonly creator: CreatorMetricsSnapshot | null;
  readonly saved: boolean;
}): RankedPartnerCampaign {
  const { campaign, ageTier, creator, saved } = params;
  const disclosurePreview = {
    brand_handle: campaign.brand_handle,
    mandatory_hashtags: ["#publicitate", "#ad", campaign.required_hashtag] as const,
    disclosure_locked: true as const,
    audio_options: ["TIER_A_BRAND_AD", "ORIGINAL_MIC_VOICE_ONLY"] as const,
  };

  const cnaRequired = creator
    ? requiresCnaBroadcastNotice(Math.max(creator.followers, campaign.projected_reach))
    : requiresCnaBroadcastNotice(campaign.projected_reach);

  if (campaign.is_micro_perk) {
    const canClaim = campaign.slots_remaining > 0;
    return {
      ...campaign,
      tier: 3,
      tier_label: "MICRO_PERK",
      rank_score: canClaim ? 8.5 : 1.0,
      match_pct: 100,
      saved,
      can_claim: canClaim,
      locked_reason: canClaim ? null : "SLOTS_EXHAUSTED",
      unlock_deltas: [],
      anti_fake_passed: true,
      cna_notice_required: false,
      disclosure_preview: disclosurePreview,
    };
  }

  const ageGate = evaluateAgeGate({
    viewerAgeTier: ageTier,
    campaignRequiresAdult: campaign.requires_18_plus,
    campaignIsAlcohol: campaign.is_alcohol,
  });

  if (!ageGate.allowed) {
    return {
      ...campaign,
      tier: 3,
      tier_label: "TIER_3_LOCKED",
      rank_score: 2.0,
      match_pct: 0,
      saved,
      can_claim: false,
      locked_reason: ageGate.reasons[0] ?? "AGE_18_VERIFIED_REQUIRED",
      unlock_deltas: [],
      anti_fake_passed: false,
      cna_notice_required: cnaRequired,
      disclosure_preview: disclosurePreview,
    };
  }

  if (!creator) {
    return {
      ...campaign,
      tier: 3,
      tier_label: "TIER_3_LOCKED",
      rank_score: 3.0,
      match_pct: 0,
      saved,
      can_claim: false,
      locked_reason: "PLATFORM_NOT_VERIFIED",
      unlock_deltas: [],
      anti_fake_passed: false,
      cna_notice_required: cnaRequired,
      disclosure_preview: disclosurePreview,
    };
  }

  const sharedRank = rankCampaignForCreator({
    stats: toSharedStats(creator),
    requirements: {
      minFollowers: campaign.min_followers,
      requiresAdult18Plus: campaign.requires_18_plus,
    },
    viewerAgeTier: ageTier,
    isAlcohol: campaign.is_alcohol,
  });

  const antiFake = evaluateAntiFakeBaselines(toSharedStats(creator));
  const platformVerified = creator.verified_platforms.includes(campaign.platform);

  const reqFollowers = Math.max(ANTI_FAKE_BASELINES.minFollowers, campaign.min_followers);
  const reqViews = Math.max(ANTI_FAKE_BASELINES.minMedianViews, campaign.min_median_views);
  const reqEngagement = Math.max(
    ANTI_FAKE_BASELINES.minEngagementRatePct,
    campaign.min_engagement_rate,
  );
  const reqPosts = Math.max(ANTI_FAKE_BASELINES.minPostsPer90Days, campaign.min_posts_90d);

  const rFollowers = creator.followers / reqFollowers;
  const rViews = creator.median_views_10 / reqViews;
  const rEngagement = creator.engagement_rate / reqEngagement;
  const rPosts = creator.posts_last_90d / reqPosts;
  const unlockDeltas = buildUnlockDeltas(creator, reqFollowers, reqViews, reqEngagement, reqPosts);

  if (campaign.slots_remaining <= 0) {
    return {
      ...campaign,
      tier: 3,
      tier_label: "TIER_3_LOCKED",
      rank_score: 1.5,
      match_pct: Math.round(clamp(Math.min(rFollowers, rViews, rEngagement, rPosts), 0, 1) * 100),
      saved,
      can_claim: false,
      locked_reason: "SLOTS_EXHAUSTED",
      unlock_deltas: unlockDeltas,
      anti_fake_passed: antiFake.passed,
      cna_notice_required: cnaRequired,
      disclosure_preview: disclosurePreview,
    };
  }

  if (
    sharedRank.tier === "TIER_1_QUALIFIED" &&
    platformVerified &&
    antiFake.passed &&
    rViews >= 1 &&
    rEngagement >= 1 &&
    rPosts >= 1
  ) {
    const minMargin = Math.min(rFollowers, rViews, rEngagement, rPosts) - 1;
    const marginScore = clamp(minMargin / 2, 0, 1) * 30;
    const ebScore = clamp(creator.completion_rate_eb, 0, 1) * 30;
    const nicheScore = computeNicheSimilarity(creator.niche_tags, campaign.niche_tags) * 20;
    const utilityScore = clamp(campaign.payout_rate_eur_cents / 2500, 0, 1) * 20;
    const score = round2(clamp(100 + marginScore + ebScore + nicheScore + utilityScore, 100, 200));
    return {
      ...campaign,
      tier: 1,
      tier_label: "TIER_1_QUALIFIED",
      rank_score: score,
      match_pct: 100,
      saved,
      can_claim: true,
      locked_reason: null,
      unlock_deltas: [],
      anti_fake_passed: true,
      cna_notice_required: cnaRequired,
      disclosure_preview: disclosurePreview,
    };
  }

  const allWithinStretch =
    platformVerified &&
    antiFake.passed &&
    rFollowers >= STRETCH_PROXIMITY_FLOOR &&
    rViews >= STRETCH_PROXIMITY_FLOOR &&
    rEngagement >= STRETCH_PROXIMITY_FLOOR &&
    rPosts >= STRETCH_PROXIMITY_FLOOR;

  if (allWithinStretch) {
    const c1 = clamp(rFollowers, STRETCH_PROXIMITY_FLOOR, 1);
    const c2 = clamp(rViews, STRETCH_PROXIMITY_FLOOR, 1);
    const c3 = clamp(rEngagement, STRETCH_PROXIMITY_FLOOR, 1);
    const c4 = clamp(rPosts, STRETCH_PROXIMITY_FLOOR, 1);
    const geoMean = Math.pow(c1 * c2 * c3 * c4, 0.25);
    const normalized = clamp((geoMean - STRETCH_PROXIMITY_FLOOR) / (1 - STRETCH_PROXIMITY_FLOOR), 0, 0.999);
    const score = round2(clamp(10 + normalized * 89, 10, 99));
    return {
      ...campaign,
      tier: 2,
      tier_label: "TIER_2_STRETCH",
      rank_score: score,
      match_pct: Math.round(geoMean * 100),
      saved,
      can_claim: false,
      locked_reason: "THRESHOLD_STRETCH",
      unlock_deltas: unlockDeltas,
      anti_fake_passed: true,
      cna_notice_required: cnaRequired,
      disclosure_preview: disclosurePreview,
    };
  }

  const avgRatio = clamp(
    (Math.min(rFollowers, 1) + Math.min(rViews, 1) + Math.min(rEngagement, 1) + Math.min(rPosts, 1)) / 4,
    0,
    1,
  );
  const lockedReason = !platformVerified
    ? "PLATFORM_NOT_VERIFIED"
    : !antiFake.passed
      ? "ANTI_FAKE_BASELINE_FAILED"
      : "THRESHOLD_NOT_MET";

  return {
    ...campaign,
    tier: 3,
    tier_label: "TIER_3_LOCKED",
    rank_score: round2(clamp(avgRatio * 9.5, 0, 9.99)),
    match_pct: Math.round(avgRatio * 100),
    saved,
    can_claim: false,
    locked_reason: lockedReason,
    unlock_deltas: unlockDeltas,
    anti_fake_passed: antiFake.passed,
    cna_notice_required: cnaRequired,
    disclosure_preview: disclosurePreview,
  };
}

export function buildPartnersFlashListRows(params: {
  readonly campaigns: readonly RankedPartnerCampaign[];
  readonly platformFilter: CampaignPlatformFilter;
  readonly savedOnly: boolean;
  readonly ageTier: AgeTier;
}): PartnerListRow[] {
  const filtered = params.campaigns.filter((campaign) => {
    if (params.platformFilter !== "all" && campaign.platform !== params.platformFilter) {
      return false;
    }
    if (params.savedOnly && !campaign.saved) {
      return false;
    }
    return true;
  });

  const rows: PartnerListRow[] = [];
  if (params.ageTier !== "18_PLUS_VERIFIED") {
    rows.push({ kind: "dsa_notice", key: "dsa-age-gate-notice" });
  }

  const tier1 = filtered.filter((c) => c.tier === 1);
  const tier2 = filtered.filter((c) => c.tier === 2);
  const tier3 = filtered.filter((c) => c.tier === 3);

  for (const item of tier1) {
    rows.push({ kind: "campaign_card", key: item.id, campaign: item });
  }

  if (tier2.length > 0) {
    rows.push({
      kind: "section_header",
      key: "section-tier2-stretch",
      section: "tier2_stretch",
      count: tier2.length,
    });
    for (const item of tier2) {
      rows.push({ kind: "campaign_card", key: item.id, campaign: item });
    }
  }

  if (tier3.length > 0) {
    rows.push({
      kind: "section_header",
      key: "section-tier3-micro",
      section: "tier3_micro",
      count: tier3.length,
    });
    for (const item of tier3) {
      rows.push({ kind: "campaign_card", key: item.id, campaign: item });
    }
  }

  if (filtered.length === 0) {
    rows.push({
      kind: "empty_state",
      key: "partners-empty",
      filteredBySaved: params.savedOnly,
    });
  }

  return rows;
}

export interface ClaimDeepLinkPayload {
  readonly deepLink: string;
  readonly pathname: "/";
  readonly params: {
    readonly segment: "create";
    readonly campaign_id: string;
    readonly brand_handle: string;
    readonly hashtags: string;
    readonly audio_tier: "TIER_A_BRAND_AD" | "TIER_B_ORGANIC";
    readonly audio_choice: AudioChoice;
  };
}

export function buildClaimCreateDeepLink(
  campaign: Pick<PartnerCampaign, "id" | "brand_handle" | "required_hashtag">,
  audioChoice: AudioChoice,
): ClaimDeepLinkPayload {
  const audioTier = audioChoice === "ORIGINAL_MIC_VOICE_ONLY" ? "TIER_B_ORGANIC" : "TIER_A_BRAND_AD";
  const hashtags = ["#publicitate", "#ad", campaign.required_hashtag].join(" ");
  return {
    deepLink: `stagebuddy://create?campaign_id=${encodeURIComponent(campaign.id)}`,
    pathname: "/",
    params: {
      segment: "create",
      campaign_id: campaign.id,
      brand_handle: campaign.brand_handle,
      hashtags,
      audio_tier: audioTier,
      audio_choice: audioChoice,
    },
  };
}

export function computeNetPayoutPreview(params: {
  readonly grossEurCents: number;
  readonly entityType: PayoutEntityType;
}) {
  return computePayoutTax(params);
}

export function validateDeliverableSubmission(params: {
  readonly campaign: PartnerCampaign;
  readonly caption: string;
  readonly hashtags: readonly string[];
  readonly detectedBrands: readonly string[];
}) {
  const disclosure = evaluateDisclosureCompliance({
    caption: params.caption,
    hashtags: params.hashtags,
    isPaid: !params.campaign.is_micro_perk,
    hasSubstantiatedGreenProof: params.campaign.has_substantiated_green_proof,
  });
  const vision = evaluateCompetitorExclusion({
    campaignBrand: params.campaign.brand_name,
    excludedBrands: params.campaign.competitor_exclusions,
    detectedBrands: params.detectedBrands,
  });
  return {
    disclosure,
    vision,
    readyForEscrow: disclosure.compliant && vision.passed,
  };
}

export function formatPlatformDisplayName(platform: PartnerCampaign["platform"], locale: Locale): string {
  if (platform === "tiktok") return "TikTok";
  if (platform === "instagram") return "Instagram";
  return locale === "ro" ? "YouTube" : "YouTube";
}
