/**
 * Surge-Proof Kitchen Queue & Cross-Stall Load Shedding (docs/SPEC.md Section 10.1 & Architecture 03 Section 2.C).
 *
 * Rules:
 *   - When a vendor's wait hits `>= 35` minutes, surface a `< 8` minute 3-stall Load Shedding strip.
 *   - Weighted Prep Points across 10-minute micro-staggered slots, reserving 15%–20% walk-up capacity.
 *   - JIT KDS ticket firing at `ready_at - tau_cook - 2m`.
 */

import type { I18nCopy } from "./vatAndLegal.ts";

/** Wait-time threshold (minutes) that triggers the 3-stall Load Shedding strip. */
export const LOAD_SHEDDING_TRIGGER_WAIT_MIN = 35;
/** Strict upper bound (< 8 min) for alternative booths surfaced in the strip. */
export const LOAD_SHEDDING_ALTERNATIVE_MAX_WAIT_MIN = 8;
/** Maximum number of nearby fast stalls rendered in the strip. */
export const LOAD_SHEDDING_MAX_STALLS = 3;

/** Walk-up capacity reservation bounds (15%–20%). */
export const WALK_UP_RESERVE_MIN_RATIO = 0.15;
export const WALK_UP_RESERVE_MAX_RATIO = 0.2;
export const MICRO_STAGGER_SLOT_MINUTES = 10;
export const KDS_JIT_FIRE_LEAD_MS = 120_000;

export interface LoadSheddingVendorCandidate {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly cuisine: string;
  readonly zoneLabel: string;
  readonly waitMinutes: number;
  readonly rating: number;
  readonly isActive?: boolean;
  readonly isHalted?: boolean;
  readonly distanceMeters?: number;
}

export interface LoadSheddingResult {
  readonly triggered: boolean;
  readonly targetWaitMinutes: number;
  readonly alternatives: readonly LoadSheddingVendorCandidate[];
  readonly bannerI18n: I18nCopy | null;
}

/**
 * Evaluates whether `targetVendor` is surging (`>= 35m` wait) and returns up to
 * 3 active, non-halted nearby booths with `< 8m` wait times.
 */
export function selectLoadSheddingStalls(
  targetVendor: LoadSheddingVendorCandidate,
  allVendors: readonly LoadSheddingVendorCandidate[],
): LoadSheddingResult {
  const triggered = targetVendor.waitMinutes >= LOAD_SHEDDING_TRIGGER_WAIT_MIN;
  if (!triggered) {
    return {
      triggered: false,
      targetWaitMinutes: targetVendor.waitMinutes,
      alternatives: [],
      bannerI18n: null,
    };
  }

  const eligible = allVendors
    .filter(
      (v) =>
        v.id !== targetVendor.id &&
        v.isActive !== false &&
        v.isHalted !== true &&
        v.waitMinutes >= 0 &&
        v.waitMinutes < LOAD_SHEDDING_ALTERNATIVE_MAX_WAIT_MIN,
    )
    .sort((a, b) => {
      if (a.distanceMeters !== undefined && b.distanceMeters !== undefined && a.distanceMeters !== b.distanceMeters) {
        return a.distanceMeters - b.distanceMeters;
      }
      if (a.waitMinutes !== b.waitMinutes) {
        return a.waitMinutes - b.waitMinutes;
      }
      if (a.rating !== b.rating) {
        return b.rating - a.rating;
      }
      return a.id.localeCompare(b.id);
    })
    .slice(0, LOAD_SHEDDING_MAX_STALLS);

  return {
    triggered: true,
    targetWaitMinutes: targetVendor.waitMinutes,
    alternatives: eligible,
    bannerI18n: {
      ro: `Așteptare ${targetVendor.waitMinutes} min · ${eligible.length} standuri < 8 min aproape`,
      en: `${targetVendor.waitMinutes} min wait · ${eligible.length} booths < 8 min nearby`,
    },
  };
}

export interface WeightedSlotCheckInput {
  readonly totalSlotPoints: number;
  readonly walkUpReserveRatio?: number;
  readonly bookedPoints: number;
  readonly requestedOrderPoints: number;
}

export interface WeightedSlotCheckResult {
  readonly accepted: boolean;
  readonly preOrderCapPoints: number;
  readonly remainingPreOrderPoints: number;
}

/**
 * Checks whether a 10-minute micro-staggered slot can accept `requestedOrderPoints`
 * while preserving the mandatory 15%–20% walk-up capacity reserve.
 */
export function evaluateWeightedPrepSlot(input: WeightedSlotCheckInput): WeightedSlotCheckResult {
  const reserve = input.walkUpReserveRatio ?? WALK_UP_RESERVE_MAX_RATIO;
  if (reserve < WALK_UP_RESERVE_MIN_RATIO || reserve > WALK_UP_RESERVE_MAX_RATIO) {
    throw new RangeError("walkUpReserveRatio must be within [0.15, 0.20]");
  }
  const preOrderCapPoints = Math.floor(input.totalSlotPoints * (1 - reserve));
  const remainingPreOrderPoints = Math.max(0, preOrderCapPoints - input.bookedPoints);
  return {
    accepted: input.requestedOrderPoints > 0 && input.bookedPoints + input.requestedOrderPoints <= preOrderCapPoints,
    preOrderCapPoints,
    remainingPreOrderPoints,
  };
}

/** Computes JIT KDS ticket fire timestamp: `ready_at - tau_cook - 2m`. */
export function computeKdsFireAtMs(params: {
  readonly readyAtMs: number;
  readonly tauCookSec: number;
  readonly leadMs?: number;
}): number {
  if (params.tauCookSec < 0) {
    throw new RangeError("tauCookSec must be non-negative");
  }
  return params.readyAtMs - params.tauCookSec * 1000 - (params.leadMs ?? KDS_JIT_FIRE_LEAD_MS);
}
