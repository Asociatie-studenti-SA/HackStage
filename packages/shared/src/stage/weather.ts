/**
 * SET ANULAT / DELAYED Fan Relief state and offline Costinești weather cache
 * (docs/SPEC.md Section 8.2).
 *
 * A canceled set, or a delay over 90 minutes, surfaces the #FDF2F4 / #DF2349
 * Fan Relief banner ("Revendică ramburs / Mergi la apă pe Hartă") and opens a
 * refund request against ticket_refund_requests. Weather comes from a small
 * cached weather_costinesti.json (ALARO-4 / Open-Meteo, ~23 KB) mapped onto the
 * artist hero chip, so the chip renders with no network.
 */

import {
  DELAY_REFUND_THRESHOLD_MIN,
  type ArtistStatus,
  type RefundReason,
} from "./catalog.ts";

/** Romanian copy for the Fan Relief banner (comma-below diacritics, no cedilla). */
export const FAN_RELIEF_CLAIM_REFUND = "Revendică ramburs";
export const FAN_RELIEF_GO_TO_WATER = "Mergi la apă pe Hartă";

/** Banner surfaces for a canceled set or a > 90 minute delay. */
export function needsFanRelief(status: ArtistStatus, delayMinutes = 0): boolean {
  return status === "CANCELED" || (status === "DELAYED" && delayMinutes > DELAY_REFUND_THRESHOLD_MIN);
}

/** Refund reason implied by the set state, or null when no banner is due. */
export function refundReason(status: ArtistStatus, delayMinutes = 0): RefundReason | null {
  if (status === "CANCELED") return "CANCELED";
  if (status === "DELAYED" && delayMinutes > DELAY_REFUND_THRESHOLD_MIN) return "DELAYED_OVER_90M";
  return null;
}

export interface FanReliefBanner {
  readonly visible: boolean;
  readonly reason: RefundReason | null;
  readonly claimRefundLabel: string;
  readonly goToWaterLabel: string;
}

/** Fully resolved banner model the hero renders without extra branching. */
export function fanReliefBanner(status: ArtistStatus, delayMinutes = 0): FanReliefBanner {
  const reason = refundReason(status, delayMinutes);
  return {
    visible: reason !== null,
    reason,
    claimRefundLabel: FAN_RELIEF_CLAIM_REFUND,
    goToWaterLabel: FAN_RELIEF_GO_TO_WATER,
  };
}

/** One row of the offline weather cache, keyed by hour. */
export interface WeatherSample {
  /** ISO-8601 UTC hour, e.g. "2026-07-18T21:00:00Z". */
  readonly time: string;
  readonly temperature_c: number;
  /** Open-Meteo WMO weather code. */
  readonly weather_code: number;
  readonly summary: string;
}

export interface WeatherCache {
  readonly source: "ALARO-4" | "OPEN_METEO";
  readonly fetched_at: string;
  readonly samples: readonly WeatherSample[];
}

/**
 * Picks the cached sample whose hour is at or just before the target time, so
 * an artist card renders the right condition fully offline. Returns null when
 * the cache has nothing at or before the target.
 */
export function weatherAt(cache: WeatherCache, atIso: string): WeatherSample | null {
  const target = Date.parse(atIso);
  if (Number.isNaN(target)) return null;
  let best: WeatherSample | null = null;
  let bestTime = Number.NEGATIVE_INFINITY;
  for (const sample of cache.samples) {
    const sampleTime = Date.parse(sample.time);
    if (Number.isNaN(sampleTime) || sampleTime > target) continue;
    if (sampleTime > bestTime) {
      best = sample;
      bestTime = sampleTime;
    }
  }
  return best;
}

/** Hero weather chip label, e.g. "Clear 20°C". Empty string when unavailable. */
export function weatherChipLabel(cache: WeatherCache, atIso: string): string {
  const sample = weatherAt(cache, atIso);
  if (sample === null) return "";
  return `${sample.summary} ${Math.round(sample.temperature_c)}°C`;
}
