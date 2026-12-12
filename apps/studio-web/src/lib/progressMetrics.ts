/**
 * Pure, deterministic progress-bar math for the Studio (/studio) WBT review
 * queue and the Demo (/demo) Tier 1 flow. No DOM, no React, no side effects, so
 * every function is trivially unit-testable and reused by both dashboards.
 *
 * Conventions:
 *   - All percentages are integers in the inclusive range 0..100.
 *   - Empty inputs (0 of 0) resolve to 0% and are always NaN- and Infinity-free.
 */

/** Clamp a number into [min, max]; non-finite input collapses to `min`. */
export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Integer percentage of `done` out of `total`, clamped to 0..100.
 * The empty-queue edge case (`total <= 0`) is defined as 0% so the bar never
 * renders NaN or Infinity width.
 */
export function toPercent(done: number, total: number): number {
  if (!Number.isFinite(done) || !Number.isFinite(total) || total <= 0) return 0;
  const ratio = clamp(done, 0, total) / total;
  return Math.round(ratio * 100);
}

/** Segment counts for the WBT review queue dashboard. */
export interface ReviewSegmentCounts {
  readonly approved: number;
  readonly recut: number;
  readonly archived: number;
  readonly pending: number;
}

/** One labelled slice of the stacked segment bar, carrying both count and width. */
export interface ReviewSegment {
  readonly key: "approved" | "recut" | "archived" | "pending";
  readonly count: number;
  readonly percent: number;
}

export interface ReviewProgressMetrics {
  /** Clips that have received a decision (approved + recut + archived). */
  readonly reviewed: number;
  /** Every eligible clip in scope (reviewed + still pending). */
  readonly totalEligible: number;
  /** Integer completion percentage, 0..100. */
  readonly percent: number;
  readonly counts: ReviewSegmentCounts;
  /** Ordered segments whose percentages sum to exactly 100 when non-empty. */
  readonly segments: readonly ReviewSegment[];
  /** True when there are no eligible clips to review at all. */
  readonly isEmpty: boolean;
}

function sanitizeCount(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.floor(value);
}

/**
 * Distribute `total` across the given raw counts as integer percentages that
 * sum to exactly 100 (largest-remainder method). Returns all-zero widths when
 * `total <= 0`, keeping the stacked bar clean on an empty queue.
 */
function splitPercentages(rawCounts: readonly number[], total: number): number[] {
  if (total <= 0) return rawCounts.map(() => 0);
  const exact = rawCounts.map((count) => (count / total) * 100);
  const floored = exact.map((value) => Math.floor(value));
  let remainder = 100 - floored.reduce((sum, value) => sum + value, 0);
  const order = exact
    .map((value, index) => ({ index, frac: value - Math.floor(value) }))
    .sort((a, b) => b.frac - a.frac);
  const result = [...floored];
  for (let i = 0; i < order.length && remainder > 0; i += 1) {
    const entry = order[i];
    if (!entry) break;
    result[entry.index] = (result[entry.index] ?? 0) + 1;
    remainder -= 1;
  }
  return result;
}

/**
 * Build review-queue progress from the four queue sizes. `reviewed` counts
 * approved + recut + archived; `totalEligible` adds pending on top. Segment
 * percentages always sum to exactly 100 when the queue is non-empty, and to 0
 * when it is empty.
 */
export function computeReviewProgress(input: {
  readonly approved: number;
  readonly recut: number;
  readonly archived: number;
  readonly pending: number;
}): ReviewProgressMetrics {
  const approved = sanitizeCount(input.approved);
  const recut = sanitizeCount(input.recut);
  const archived = sanitizeCount(input.archived);
  const pending = sanitizeCount(input.pending);

  const reviewed = approved + recut + archived;
  const totalEligible = reviewed + pending;
  const counts: ReviewSegmentCounts = { approved, recut, archived, pending };

  const order: ReviewSegment["key"][] = ["approved", "recut", "archived", "pending"];
  const widths = splitPercentages(
    order.map((key) => counts[key]),
    totalEligible,
  );
  const segments: ReviewSegment[] = order.map((key, index) => ({
    key,
    count: counts[key],
    percent: widths[index] ?? 0,
  }));

  return {
    reviewed,
    totalEligible,
    percent: toPercent(reviewed, totalEligible),
    counts,
    segments,
    isEmpty: totalEligible === 0,
  };
}

export interface DemoFlowProgressMetrics {
  /** 1-based position of the active step (0 when there are no steps). */
  readonly currentStep: number;
  readonly totalSteps: number;
  /** Integer percentage through the flow, 0..100. */
  readonly percent: number;
  /** Ready-or-approved clips counted toward the demo. */
  readonly readyClips: number;
  readonly totalClips: number;
  /** Integer percentage of clips that are demo-ready, 0..100. */
  readonly readyPercent: number;
  readonly isEmpty: boolean;
}

/**
 * Demo-flow progress for the interactive Tier 1 stepper. Completion is
 * `(activeStepIndex + 1) / totalSteps`; a secondary ready/approved clip ratio
 * rides alongside it. Out-of-range indices are clamped so judges switching
 * steps never push the bar past its bounds.
 */
export function computeDemoFlowProgress(input: {
  readonly activeStepIndex: number;
  readonly totalSteps: number;
  readonly readyClips: number;
  readonly totalClips: number;
}): DemoFlowProgressMetrics {
  const totalSteps = sanitizeCount(input.totalSteps);
  const totalClips = sanitizeCount(input.totalClips);
  const readyClips = Math.min(sanitizeCount(input.readyClips), totalClips);

  if (totalSteps === 0) {
    return {
      currentStep: 0,
      totalSteps: 0,
      percent: 0,
      readyClips,
      totalClips,
      readyPercent: toPercent(readyClips, totalClips),
      isEmpty: true,
    };
  }

  const index = clamp(Math.floor(input.activeStepIndex), 0, totalSteps - 1);
  const currentStep = index + 1;

  return {
    currentStep,
    totalSteps,
    percent: toPercent(currentStep, totalSteps),
    readyClips,
    totalClips,
    readyPercent: toPercent(readyClips, totalClips),
    isEmpty: false,
  };
}
