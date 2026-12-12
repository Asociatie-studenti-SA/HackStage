/**
 * Tier 6 3-Tier Lexicographic Continuous Ranker (docs/SPEC.md Section 11.1, Skill 06).
 *
 * Every creator/campaign pairing resolves to one continuous score band so the Page 4 list
 * is strictly ordered without overlaps:
 *   - Tier 1 "100% Qualified"  -> `[100, 200]`     immediately claimable.
 *   - Tier 2 "Stretch"         -> `[10, 99.999…]`  "Aproape deblocat" with an exact unlock delta.
 *   - Tier 3 "Locked / Micro"  -> `[0, 9.999…]`    locked or `< 1k` / `< 18` micro-perks only.
 *
 * The score is lexicographic: the integer part is the tier band and the fractional part is a
 * fit/progress tie-breaker, so a worse Tier 1 pairing always outranks the best Tier 2 one.
 */

export const RANKER_TIERS = ["TIER_1_QUALIFIED", "TIER_2_STRETCH", "TIER_3_LOCKED"] as const;
export type RankerTier = (typeof RANKER_TIERS)[number];

/** Lexicographic band edges. Tier 1 occupies `[100, 200]`, Tier 2 `[10, 100)`, Tier 3 `[0, 10)`. */
export const TIER_BANDS = Object.freeze({
  TIER_1_QUALIFIED: Object.freeze({ min: 100, max: 200 } as const),
  TIER_2_STRETCH: Object.freeze({ min: 10, max: 99.999_999 } as const),
  TIER_3_LOCKED: Object.freeze({ min: 0, max: 9.999_999 } as const),
} as const);

/** 4 anti-fake baselines (docs/SPEC.md Section 11.1). All four must hold for Tier 1/Tier 2 eligibility. */
export const ANTI_FAKE_BASELINES = Object.freeze({
  minFollowers: 1_000,
  minMedianViews: 300,
  minEngagementRatePct: 3.0,
  minPostsPer90Days: 3,
} as const);

export const ANTI_FAKE_REASONS = [
  "followers_below_1000",
  "median_views_below_300",
  "engagement_rate_below_3pct",
  "posts_below_3_per_90d",
] as const;
export type AntiFakeReason = (typeof ANTI_FAKE_REASONS)[number];

export interface CreatorStats {
  readonly followers: number;
  /** Median views across the creator's last 10 videos. */
  readonly medianViews: number;
  /** Engagement rate as a percentage, e.g. `3.2` for 3.2%. */
  readonly engagementRatePct: number;
  readonly postsLast90Days: number;
}

export interface AntiFakeResult {
  readonly passed: boolean;
  readonly reasons: readonly AntiFakeReason[];
}

function assertNonNegativeFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} must be a finite non-negative number`);
  }
}

/** Evaluates the 4 anti-fake baselines; a creator must clear all of them to be commercially eligible. */
export function evaluateAntiFakeBaselines(stats: CreatorStats): AntiFakeResult {
  assertNonNegativeFinite(stats.followers, "followers");
  assertNonNegativeFinite(stats.medianViews, "medianViews");
  assertNonNegativeFinite(stats.engagementRatePct, "engagementRatePct");
  assertNonNegativeFinite(stats.postsLast90Days, "postsLast90Days");

  const reasons: AntiFakeReason[] = [];
  if (stats.followers < ANTI_FAKE_BASELINES.minFollowers) reasons.push("followers_below_1000");
  if (stats.medianViews < ANTI_FAKE_BASELINES.minMedianViews) reasons.push("median_views_below_300");
  if (stats.engagementRatePct < ANTI_FAKE_BASELINES.minEngagementRatePct) {
    reasons.push("engagement_rate_below_3pct");
  }
  if (stats.postsLast90Days < ANTI_FAKE_BASELINES.minPostsPer90Days) {
    reasons.push("posts_below_3_per_90d");
  }
  return { passed: reasons.length === 0, reasons };
}

export interface CampaignRequirements {
  readonly minFollowers: number;
  /** Required age gate. `18_PLUS_VERIFIED` campaigns never reach `< 18` viewers (DSA Art. 28). */
  readonly requiresAdult18Plus: boolean;
}

export interface RankInput {
  readonly stats: CreatorStats;
  readonly requirements: CampaignRequirements;
  /**
   * Server-resolved age tier from the signed JWT ticket claim. There is no self-declared
   * checkbox here; `undefined`/`MINOR_OR_UNVERIFIED` is treated as under-age.
   */
  readonly viewerAgeTier: "18_PLUS_VERIFIED" | "MINOR_OR_UNVERIFIED";
  /** True when the campaign promotes alcohol (hidden from `< 18` by server RLS, Legea 148/2000). */
  readonly isAlcohol?: boolean;
}

export interface RankResult {
  readonly tier: RankerTier;
  /** Continuous lexicographic score inside the tier band. Higher is better. */
  readonly score: number;
  /** Fit/progress fraction in `[0, 1)` driving in-band ordering. */
  readonly fitFraction: number;
  /** Followers still needed to reach the campaign minimum, or `0` when already met. */
  readonly unlockDeltaFollowers: number;
  readonly antiFake: AntiFakeResult;
  /** True when the pairing is immediately claimable (Tier 1). */
  readonly claimable: boolean;
  /** True when only non-commercial festival micro-perks apply (`< 1k` or `< 18`). */
  readonly microPerksOnly: boolean;
}

const FOLLOWER_SOFT_FLOOR = ANTI_FAKE_BASELINES.minFollowers;

/** Maps a `[0, 1]` ratio into a band's fractional span, clamped to stay strictly inside the band. */
function fractionWithinBand(band: { readonly min: number; readonly max: number }, ratio: number): number {
  const clamped = Math.min(Math.max(ratio, 0), 1);
  const span = band.max - band.min;
  return band.min + clamped * span;
}

/**
 * Classifies and scores one creator/campaign pairing into the lexicographic 3-Tier band.
 *
 * Decision order:
 *   1. Under-age or alcohol-to-minor -> Tier 3 micro-perks only (zero commercial exposure).
 *   2. Any anti-fake baseline fails, or `< 1k` followers -> Tier 3 locked.
 *   3. Meets the campaign follower minimum -> Tier 1 (fit by headroom + engagement).
 *   4. Otherwise -> Tier 2 stretch (progress toward the follower minimum).
 */
export function rankCampaignForCreator(input: RankInput): RankResult {
  const antiFake = evaluateAntiFakeBaselines(input.stats);
  const isAdult = input.viewerAgeTier === "18_PLUS_VERIFIED";
  const unlockDeltaFollowers = Math.max(0, input.requirements.minFollowers - input.stats.followers);

  // 1. Age gate: minors (or any alcohol campaign reaching a minor) get only Tier 3 micro-perks.
  if (!isAdult || (input.isAlcohol === true && !isAdult)) {
    return buildMicroPerks(antiFake, unlockDeltaFollowers);
  }

  // 2. Anti-fake failure or sub-1k audience -> Tier 3 locked.
  if (!antiFake.passed || input.stats.followers < FOLLOWER_SOFT_FLOOR) {
    const ratio = FOLLOWER_SOFT_FLOOR === 0 ? 0 : input.stats.followers / FOLLOWER_SOFT_FLOOR;
    const fitFraction = Math.min(Math.max(ratio, 0), 0.999_999);
    return {
      tier: "TIER_3_LOCKED",
      score: fractionWithinBand(TIER_BANDS.TIER_3_LOCKED, fitFraction),
      fitFraction,
      unlockDeltaFollowers,
      antiFake,
      claimable: false,
      microPerksOnly: input.stats.followers < FOLLOWER_SOFT_FLOOR,
    };
  }

  // 3. Fully qualified -> Tier 1.
  if (input.stats.followers >= input.requirements.minFollowers) {
    const headroom = input.requirements.minFollowers === 0
      ? 1
      : (input.stats.followers - input.requirements.minFollowers) / input.requirements.minFollowers;
    const engagementBonus = input.stats.engagementRatePct / 100;
    const fitFraction = Math.min(Math.max(headroom * 0.5 + engagementBonus, 0), 0.999_999);
    return {
      tier: "TIER_1_QUALIFIED",
      score: fractionWithinBand(TIER_BANDS.TIER_1_QUALIFIED, fitFraction),
      fitFraction,
      unlockDeltaFollowers: 0,
      antiFake,
      claimable: true,
      microPerksOnly: false,
    };
  }

  // 4. Stretch -> Tier 2, scored by progress toward the follower minimum.
  const progress = input.requirements.minFollowers === 0
    ? 1
    : input.stats.followers / input.requirements.minFollowers;
  const fitFraction = Math.min(Math.max(progress, 0), 0.999_999);
  return {
    tier: "TIER_2_STRETCH",
    score: fractionWithinBand(TIER_BANDS.TIER_2_STRETCH, fitFraction),
    fitFraction,
    unlockDeltaFollowers,
    antiFake,
    claimable: false,
    microPerksOnly: false,
  };
}

function buildMicroPerks(antiFake: AntiFakeResult, unlockDeltaFollowers: number): RankResult {
  return {
    tier: "TIER_3_LOCKED",
    score: TIER_BANDS.TIER_3_LOCKED.min,
    fitFraction: 0,
    unlockDeltaFollowers,
    antiFake,
    claimable: false,
    microPerksOnly: true,
  };
}

export interface RankedCampaign<T> {
  readonly campaign: T;
  readonly rank: RankResult;
}

/**
 * Sorts ranked campaigns strictly descending by continuous score (Tier 1 first, then Tier 2,
 * then Tier 3). Ties break by smaller `unlockDeltaFollowers`, keeping the order deterministic.
 * Returns a new array; the input is not mutated.
 */
export function sortRankedCampaigns<T>(ranked: readonly RankedCampaign<T>[]): RankedCampaign<T>[] {
  return [...ranked].sort((a, b) => {
    if (b.rank.score !== a.rank.score) return b.rank.score - a.rank.score;
    return a.rank.unlockDeltaFollowers - b.rank.unlockDeltaFollowers;
  });
}
