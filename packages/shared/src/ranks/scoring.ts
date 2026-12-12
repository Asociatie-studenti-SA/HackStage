/**
 * Tier 4 Clasament scoring & 3-tier adaptive polling (docs/SPEC.md Section 9.2).
 *
 * IEEE-754 binary64 has 53 bits of significand precision (2^53 = 9,007,199,254,740,992).
 * Encoding `score = metric + (1 - (created_epoch_sec % 1e7) / 1e7)` preserves exact
 * integer metrics up to 10^8 while breaking ties deterministically in favor of
 * earlier timestamps.
 */

export const TIE_BREAKER_EPOCH_MOD = 10_000_000;
export const MAX_EXACT_IEEE754_METRIC = 100_000_000;

export const POLLING_TIERS = ["hot", "warm", "cold"] as const;
export type PollingTier = (typeof POLLING_TIERS)[number];

export const POLLING_INTERVAL_MS: Readonly<Record<PollingTier, number>> = Object.freeze({
  hot: 10 * 60 * 1000,
  warm: 30 * 60 * 1000,
  cold: 4 * 60 * 60 * 1000,
});

export const POLLING_INTERVAL_MINUTES: Readonly<Record<PollingTier, number>> = Object.freeze({
  hot: 10,
  warm: 30,
  cold: 240,
});

export const POLLING_THRESHOLDS = Object.freeze({
  hotMaxRank: 500,
  hotMaxAgeHours: 6,
  warmMaxRank: 2000,
  warmMaxAgeHours: 48,
  coldMaxTrackedRank: 5000,
} as const);

export interface ScoreableEntry {
  readonly id: string;
  readonly metric: number;
  readonly createdEpochSec: number;
}

export interface ScoredEntry<T extends ScoreableEntry = ScoreableEntry> {
  readonly entry: T;
  readonly score: number;
  readonly rank: number;
}

export interface PollingScheduleInput {
  readonly rank: number | null;
  readonly clipAgeHours: number;
  readonly isDormantZeroImpressions?: boolean;
  readonly lastSyncedAtMs?: number | null;
}

export interface PollingScheduleResult {
  readonly tier: PollingTier;
  readonly intervalMs: number;
  readonly intervalMinutes: number;
  readonly paused: boolean;
  readonly pauseReason: "dormant_zero_impressions" | null;
  readonly nextPollAtMs: number | null;
}

export interface PollingBudgetInput {
  readonly hotClips: number;
  readonly warmClips: number;
  readonly coldClips: number;
  readonly batchSize?: number;
}

function assertNonNegativeInteger(value: number, label: string): void {
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative integer`);
  }
}

/** Returns true when `metric` stays inside the 10^8 IEEE-754 53-bit exact range. */
export function preservesExactTieBreakerPrecision(metric: number): boolean {
  return (
    Number.isFinite(metric) &&
    Number.isInteger(metric) &&
    metric >= 0 &&
    metric <= MAX_EXACT_IEEE754_METRIC
  );
}

/**
 * Computes the deterministic Redis ZSET score:
 * `metric + (1 - (created_epoch_sec % 10000000) / 1e7)`.
 *
 * Earlier timestamps (`created_epoch_sec` smaller within the 10^7-second cycle)
 * produce a larger fractional tie-breaker so they rank ahead on exact metric ties.
 */
export function computeLeaderboardScore(metric: number, createdEpochSec: number): number {
  assertNonNegativeInteger(metric, "metric");
  assertNonNegativeInteger(createdEpochSec, "createdEpochSec");
  const cycleOffset = (createdEpochSec % TIE_BREAKER_EPOCH_MOD) / TIE_BREAKER_EPOCH_MOD;
  return metric + (1 - cycleOffset);
}

/** Convenience wrapper that derives `createdEpochSec` from an ISO-8601 timestamp. */
export function computeLeaderboardScoreFromIso(metric: number, createdAtIso: string): number {
  const parsedMs = Date.parse(createdAtIso);
  if (Number.isNaN(parsedMs) || parsedMs < 0) {
    throw new RangeError(`Invalid createdAtIso timestamp: ${createdAtIso}`);
  }
  return computeLeaderboardScore(metric, Math.floor(parsedMs / 1000));
}

/**
 * Recovers the integer metric from an IEEE-754 leaderboard score.
 * Passing `createdEpochSec` resolves the boundary where `createdEpochSec % 1e7 === 0`.
 */
export function extractMetricFromScore(score: number, createdEpochSec?: number): number {
  if (!Number.isFinite(score) || score < 0) {
    throw new RangeError("score must be a finite non-negative number");
  }
  if (createdEpochSec !== undefined) {
    assertNonNegativeInteger(createdEpochSec, "createdEpochSec");
    const cycleOffset = (createdEpochSec % TIE_BREAKER_EPOCH_MOD) / TIE_BREAKER_EPOCH_MOD;
    return Math.round(score - (1 - cycleOffset));
  }
  return Math.floor(score);
}

/** Descending comparator for leaderboard entries; deterministic by `id` on exact ties. */
export function compareScoredEntries(a: ScoreableEntry, b: ScoreableEntry): number {
  const scoreDiff =
    computeLeaderboardScore(b.metric, b.createdEpochSec) -
    computeLeaderboardScore(a.metric, a.createdEpochSec);
  if (scoreDiff !== 0) return scoreDiff;
  return a.id.localeCompare(b.id);
}

/** Sorts entries descending by IEEE-754 score and assigns 1-based ranks. */
export function rankScoredEntries<T extends ScoreableEntry>(entries: readonly T[]): ScoredEntry<T>[] {
  const sorted = [...entries].sort(compareScoredEntries);
  return sorted.map((entry, index) => ({
    entry,
    score: computeLeaderboardScore(entry.metric, entry.createdEpochSec),
    rank: index + 1,
  }));
}

/**
 * Classifies an account or clip into Hot (10 min), Warm (30 min), or Cold (4 h) polling.
 * Dormant 0-impression Instagram accounts are paused cleanly to conserve Graph API budget.
 */
export function classifyPollingSchedule(input: PollingScheduleInput): PollingScheduleResult {
  if (!Number.isFinite(input.clipAgeHours) || input.clipAgeHours < 0) {
    throw new RangeError("clipAgeHours must be a finite non-negative number");
  }
  if (input.rank !== null && (!Number.isInteger(input.rank) || input.rank < 1)) {
    throw new RangeError("rank must be null or a positive integer");
  }

  let tier: PollingTier = "cold";
  const inHotRank = input.rank !== null && input.rank <= POLLING_THRESHOLDS.hotMaxRank;
  const inHotAge = input.clipAgeHours < POLLING_THRESHOLDS.hotMaxAgeHours;

  if (inHotRank || inHotAge) {
    tier = "hot";
  } else {
    const inWarmRank = input.rank !== null && input.rank <= POLLING_THRESHOLDS.warmMaxRank;
    const inWarmAge = input.clipAgeHours <= POLLING_THRESHOLDS.warmMaxAgeHours;
    if (inWarmRank || inWarmAge) {
      tier = "warm";
    }
  }

  const paused = input.isDormantZeroImpressions === true;
  const intervalMs = POLLING_INTERVAL_MS[tier];
  const intervalMinutes = POLLING_INTERVAL_MINUTES[tier];
  const nextPollAtMs =
    paused || input.lastSyncedAtMs === undefined || input.lastSyncedAtMs === null
      ? null
      : input.lastSyncedAtMs + intervalMs;

  return {
    tier,
    intervalMs,
    intervalMinutes,
    paused,
    pauseReason: paused ? "dormant_zero_impressions" : null,
    nextPollAtMs,
  };
}

/** Returns true when an unpaused entry should be polled at `nowMs`. */
export function isDueForPoll(schedule: PollingScheduleResult, nowMs: number): boolean {
  if (schedule.paused) return false;
  if (schedule.nextPollAtMs === null) return true;
  return nowMs >= schedule.nextPollAtMs;
}

/** Estimates aggregate API requests/min for batched Hot/Warm/Cold polling. */
export function estimatePollingReqPerMin(input: PollingBudgetInput): number {
  const batchSize = input.batchSize ?? 20;
  assertNonNegativeInteger(input.hotClips, "hotClips");
  assertNonNegativeInteger(input.warmClips, "warmClips");
  assertNonNegativeInteger(input.coldClips, "coldClips");
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new RangeError("batchSize must be a positive integer");
  }
  const hotBatches = Math.ceil(input.hotClips / batchSize);
  const warmBatches = Math.ceil(input.warmClips / batchSize);
  const coldBatches = Math.ceil(input.coldClips / batchSize);
  return (
    hotBatches / POLLING_INTERVAL_MINUTES.hot +
    warmBatches / POLLING_INTERVAL_MINUTES.warm +
    coldBatches / POLLING_INTERVAL_MINUTES.cold
  );
}
