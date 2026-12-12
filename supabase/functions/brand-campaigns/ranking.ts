/**
 * 3-Tier Lexicographic Continuous Ranking Model & 4 Anti-Fake Baseline Gates
 * (docs/SPEC.md Section 11.1 & Architecture Doc 03 Section 3.B).
 */

import type {
  AgeTier,
  AntiFakeBaselineResult,
  BrandCampaignRow,
  CreatorMetricsSnapshot,
  RankedBrandCampaign,
  UnlockDelta,
} from "./types.ts";

export const MIN_BASELINE_FOLLOWERS = 1_000;
export const MIN_BASELINE_MEDIAN_VIEWS = 300;
export const MIN_BASELINE_ENGAGEMENT_RATE = 3.0;
export const MIN_BASELINE_POSTS_90D = 3;
export const MIN_VIEWS_TO_FOLLOWERS_RATIO = 0.05;
export const STRETCH_PROXIMITY_FLOOR = 0.6; // within 40%
export const CNA_116_2026_FOLLOWERS_THRESHOLD = 100_000;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function evaluateAntiFakeBaselines(metrics: {
  followers: number;
  median_views_10: number;
  engagement_rate: number;
  posts_last_90d: number;
}): AntiFakeBaselineResult {
  const followersOk = metrics.followers >= MIN_BASELINE_FOLLOWERS;
  const medianViewsOk = metrics.median_views_10 >= MIN_BASELINE_MEDIAN_VIEWS;
  const viewsToFollowersOk =
    metrics.followers > 0 && metrics.median_views_10 / metrics.followers >= MIN_VIEWS_TO_FOLLOWERS_RATIO;
  const engagementRateOk = metrics.engagement_rate >= MIN_BASELINE_ENGAGEMENT_RATE;
  const posts90dOk = metrics.posts_last_90d >= MIN_BASELINE_POSTS_90D;

  const failedGates: string[] = [];
  if (!followersOk) failedGates.push("followers_min_1000");
  if (!medianViewsOk) failedGates.push("median_views_min_300");
  if (!viewsToFollowersOk) failedGates.push("views_to_followers_min_0.05");
  if (!engagementRateOk) failedGates.push("engagement_rate_min_3.0");
  if (!posts90dOk) failedGates.push("posts_90d_min_3");

  return {
    passed: failedGates.length === 0,
    failed_gates: failedGates,
    followers_ok: followersOk,
    median_views_ok: medianViewsOk,
    views_to_followers_ok: viewsToFollowersOk,
    engagement_rate_ok: engagementRateOk,
    posts_90d_ok: posts90dOk,
  };
}

function computeNicheSimilarity(creatorTags: readonly string[], campaignTags: readonly string[]): number {
  if (creatorTags.length === 0 || campaignTags.length === 0) {
    return 0.5;
  }
  const creatorSet = new Set(creatorTags.map((t) => t.toLowerCase()));
  const campaignSet = new Set(campaignTags.map((t) => t.toLowerCase()));
  let intersection = 0;
  for (const tag of campaignSet) {
    if (creatorSet.has(tag)) intersection += 1;
  }
  const union = new Set([...creatorSet, ...campaignSet]).size;
  return union === 0 ? 0.5 : intersection / union;
}

function buildUnlockDeltas(
  metrics: CreatorMetricsSnapshot,
  reqFollowers: number,
  reqViews: number,
  reqEngagement: number,
  reqPosts: number,
): UnlockDelta[] {
  const deltas: UnlockDelta[] = [];
  if (metrics.followers < reqFollowers) {
    const delta = reqFollowers - metrics.followers;
    deltas.push({
      metric: "followers",
      current: metrics.followers,
      required: reqFollowers,
      delta,
      label_i18n: {
        ro: `+${delta} urmăritori pentru deblocare`,
        en: `+${delta} followers to unlock`,
      },
    });
  }
  if (metrics.median_views_10 < reqViews) {
    const delta = reqViews - metrics.median_views_10;
    deltas.push({
      metric: "median_views_10",
      current: metrics.median_views_10,
      required: reqViews,
      delta,
      label_i18n: {
        ro: `+${delta} vizualizări mediane pentru deblocare`,
        en: `+${delta} median views to unlock`,
      },
    });
  }
  if (metrics.engagement_rate < reqEngagement) {
    const delta = round2(reqEngagement - metrics.engagement_rate);
    deltas.push({
      metric: "engagement_rate",
      current: metrics.engagement_rate,
      required: reqEngagement,
      delta,
      label_i18n: {
        ro: `+${delta}% rată de interacțiune pentru deblocare`,
        en: `+${delta}% engagement rate to unlock`,
      },
    });
  }
  if (metrics.posts_last_90d < reqPosts) {
    const delta = reqPosts - metrics.posts_last_90d;
    deltas.push({
      metric: "posts_last_90d",
      current: metrics.posts_last_90d,
      required: reqPosts,
      delta,
      label_i18n: {
        ro: `+${delta} postări în ultimele 90 de zile`,
        en: `+${delta} posts in last 90 days`,
      },
    });
  }
  return deltas;
}

export function rankBrandCampaign(params: {
  campaign: BrandCampaignRow;
  ageTier: AgeTier;
  creator: CreatorMetricsSnapshot | null;
  saved: boolean;
}): RankedBrandCampaign {
  const { campaign, ageTier, creator, saved } = params;

  const disclosurePreview = {
    brand_handle: campaign.brand_handle,
    mandatory_hashtags: ["#publicitate", "#ad", campaign.required_hashtag],
    disclosure_locked: true as const,
    audio_options: ["TIER_A_BRAND_AD", "ORIGINAL_MIC_VOICE_ONLY"] as const,
  };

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
      disclosure_preview: disclosurePreview,
    };
  }

  if (campaign.requires_18_plus && ageTier !== "18_PLUS_VERIFIED") {
    return {
      ...campaign,
      tier: 3,
      tier_label: "TIER_3_LOCKED",
      rank_score: 2.0,
      match_pct: 0,
      saved,
      can_claim: false,
      locked_reason: "AGE_18_VERIFIED_REQUIRED",
      unlock_deltas: [],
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
      disclosure_preview: disclosurePreview,
    };
  }

  const reqFollowers = Math.max(MIN_BASELINE_FOLLOWERS, campaign.min_followers);
  const reqViews = Math.max(MIN_BASELINE_MEDIAN_VIEWS, campaign.min_median_views);
  const reqEngagement = Math.max(MIN_BASELINE_ENGAGEMENT_RATE, campaign.min_engagement_rate);
  const reqPosts = Math.max(MIN_BASELINE_POSTS_90D, campaign.min_posts_90d);

  const rFollowers = creator.followers / reqFollowers;
  const rViews = creator.median_views_10 / reqViews;
  const rEngagement = creator.engagement_rate / reqEngagement;
  const rPosts = creator.posts_last_90d / reqPosts;
  const antiFake = evaluateAntiFakeBaselines(creator);
  const platformVerified = creator.verified_platforms.includes(campaign.platform);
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
      disclosure_preview: disclosurePreview,
    };
  }

  if (
    platformVerified &&
    antiFake.passed &&
    rFollowers >= 1 &&
    rViews >= 1 &&
    rEngagement >= 1 &&
    rPosts >= 1
  ) {
    const minMargin = Math.min(rFollowers, rViews, rEngagement, rPosts) - 1;
    const marginScore = clamp(minMargin / 2, 0, 1) * 30;
    const ebScore = clamp(creator.completion_rate_eb, 0, 1) * 30;
    const nicheScore = computeNicheSimilarity(creator.niche_tags, campaign.niche_tags) * 20;
    const utilityScore = clamp(campaign.payout_rate_eur_cents / 2500, 0, 1) * 20;
    const score = round2(100 + marginScore + ebScore + nicheScore + utilityScore);
    return {
      ...campaign,
      tier: 1,
      tier_label: "TIER_1_QUALIFIED",
      rank_score: clamp(score, 100, 200),
      match_pct: 100,
      saved,
      can_claim: true,
      locked_reason: null,
      unlock_deltas: [],
      disclosure_preview: disclosurePreview,
    };
  }

  const allWithinStretch =
    platformVerified &&
    rFollowers >= STRETCH_PROXIMITY_FLOOR &&
    rViews >= STRETCH_PROXIMITY_FLOOR &&
    rEngagement >= STRETCH_PROXIMITY_FLOOR &&
    rPosts >= STRETCH_PROXIMITY_FLOOR &&
    antiFake.views_to_followers_ok;

  if (allWithinStretch) {
    const c1 = clamp(rFollowers, STRETCH_PROXIMITY_FLOOR, 1);
    const c2 = clamp(rViews, STRETCH_PROXIMITY_FLOOR, 1);
    const c3 = clamp(rEngagement, STRETCH_PROXIMITY_FLOOR, 1);
    const c4 = clamp(rPosts, STRETCH_PROXIMITY_FLOOR, 1);
    const geoMean = Math.pow(c1 * c2 * c3 * c4, 0.25);
    const normalized = clamp((geoMean - STRETCH_PROXIMITY_FLOOR) / (1 - STRETCH_PROXIMITY_FLOOR), 0, 0.999);
    const score = round2(10 + normalized * 89);
    return {
      ...campaign,
      tier: 2,
      tier_label: "TIER_2_STRETCH",
      rank_score: clamp(score, 10, 99),
      match_pct: Math.round(geoMean * 100),
      saved,
      can_claim: false,
      locked_reason: "THRESHOLD_STRETCH",
      unlock_deltas: unlockDeltas,
      disclosure_preview: disclosurePreview,
    };
  }

  const avgRatio = clamp((Math.min(rFollowers, 1) + Math.min(rViews, 1) + Math.min(rEngagement, 1) + Math.min(rPosts, 1)) / 4, 0, 1);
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
    disclosure_preview: disclosurePreview,
  };
}
