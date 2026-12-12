/**
 * Epilepsy-safe lightshow clamp and 3-ping clock-offset handshake
 * (docs/SPEC.md Section 8.2).
 *
 * Two safety rules are enforced here and never left to the caller:
 *   1. Hard clamp peak flash rate to <= 2.5 Hz (<= 0.5 Hz in Gentle Glow),
 *      the ITU-R BT.1702-3 PSE ceiling.
 *   2. The Safe Mosaic palette never contains full-screen saturated red
 *      (#FF0000 / #DC2626 / #EF4444).
 *
 * The cue clock is aligned with a minimum-RTT handshake: pick the ping with the
 * smallest round trip, derive the server offset from it, then schedule the cue
 * at server_now + 2000 ms. A skew over 50 ms aborts the cue rather than firing
 * out of sync across phones.
 */

import {
  CLOCK_SYNC_PINGS,
  CUE_LEAD_TIME_MS,
  GENTLE_GLOW_MAX_HZ,
  MAX_CLOCK_SKEW_MS,
  MAX_PEAK_HZ,
  SAFE_MOSAIC_COLORS,
  isBannedSaturatedRed,
  type LightshowMode,
} from "./catalog.ts";

/** Ceiling for a mode: Gentle Glow is the stricter 0.5 Hz regime. */
export function maxHzForMode(mode: LightshowMode): number {
  return mode === "GENTLE_GLOW" ? GENTLE_GLOW_MAX_HZ : MAX_PEAK_HZ;
}

/**
 * Hard-clamp a requested flash rate to the safe ceiling for its mode.
 * A non-finite or non-positive request falls back to the mode ceiling so a cue
 * is never silently disabled; the result is always within (0, maxHzForMode].
 */
export function clampPeakHz(requestedHz: number, mode: LightshowMode = "SAFE_MOSAIC"): number {
  const ceiling = maxHzForMode(mode);
  if (!Number.isFinite(requestedHz) || requestedHz <= 0) return ceiling;
  return Math.min(requestedHz, ceiling);
}

/** True only when the rate is strictly within the safe band for its mode. */
export function isPeakHzSafe(hz: number, mode: LightshowMode = "SAFE_MOSAIC"): boolean {
  return Number.isFinite(hz) && hz > 0 && hz <= maxHzForMode(mode);
}

/**
 * Safe Mosaic palette for degraded playback (camera busy / thermal / Gentle
 * Glow). Drops any accidental saturated red and never returns an empty palette.
 */
export function safeMosaicPalette(candidate?: readonly string[]): string[] {
  const source = candidate && candidate.length > 0 ? candidate : SAFE_MOSAIC_COLORS;
  const filtered = source.filter((color) => !isBannedSaturatedRed(color));
  return filtered.length > 0 ? filtered : [...SAFE_MOSAIC_COLORS];
}

/** A palette is safe when it is non-empty and holds no banned saturated red. */
export function isMosaicPaletteSafe(colors: readonly string[]): boolean {
  return colors.length > 0 && !colors.some(isBannedSaturatedRed);
}

export interface ClockPing {
  /** Monotonic client time just before the request left the phone. */
  readonly clientSentMs: number;
  /** Server clock sampled while handling the request. */
  readonly serverTimeMs: number;
  /** Monotonic client time when the reply arrived. */
  readonly clientReceivedMs: number;
}

export interface ClockSync {
  /** serverClock - clientClock, from the lowest-RTT ping. */
  readonly offsetMs: number;
  /** Half the round-trip of the chosen ping; the handshake skew. */
  readonly skewMs: number;
  /** Lowest observed round-trip time across the pings. */
  readonly roundTripMs: number;
}

/**
 * Minimum-RTT clock-offset handshake. Needs at least CLOCK_SYNC_PINGS samples
 * (3). Picks the lowest round trip and derives the offset at its midpoint, the
 * standard NTP estimator. skewMs is roundTrip / 2.
 */
export function resolveClockSync(pings: readonly ClockPing[]): ClockSync {
  if (pings.length < CLOCK_SYNC_PINGS) {
    throw new RangeError(`clock sync needs >= ${CLOCK_SYNC_PINGS} pings, got ${pings.length}`);
  }
  let best: ClockSync | null = null;
  for (const ping of pings) {
    const roundTripMs = ping.clientReceivedMs - ping.clientSentMs;
    if (!Number.isFinite(roundTripMs) || roundTripMs < 0) continue;
    const clientMidpoint = ping.clientSentMs + roundTripMs / 2;
    const candidate: ClockSync = {
      offsetMs: ping.serverTimeMs - clientMidpoint,
      skewMs: roundTripMs / 2,
      roundTripMs,
    };
    if (best === null || candidate.roundTripMs < best.roundTripMs) best = candidate;
  }
  if (best === null) throw new RangeError("clock sync received no valid ping round trips");
  return best;
}

export interface CuePlan {
  readonly mode: LightshowMode;
  readonly peakHz: number;
  readonly palette: string[];
  /** UTC epoch ms when every phone fires the cue (server clock). */
  readonly startAtUtcMs: number;
  readonly clockSkewMs: number;
}

export interface CueRequest {
  readonly mode: LightshowMode;
  readonly peakHz: number;
  readonly palette?: readonly string[];
  readonly serverNowMs: number;
  readonly pings: readonly ClockPing[];
}

/**
 * Builds a ready-to-fire cue: resolves the clock, clamps the rate, cleans the
 * palette and sets start_at_utc = server_now + 2000 ms. Throws when the
 * handshake skew exceeds 50 ms so phones never fire out of sync.
 */
export function planLightshowCue(request: CueRequest): CuePlan {
  const sync = resolveClockSync(request.pings);
  if (sync.skewMs > MAX_CLOCK_SKEW_MS) {
    throw new RangeError(`clock skew ${sync.skewMs}ms exceeds ${MAX_CLOCK_SKEW_MS}ms; cue aborted`);
  }
  return {
    mode: request.mode,
    peakHz: clampPeakHz(request.peakHz, request.mode),
    palette: safeMosaicPalette(request.palette),
    startAtUtcMs: request.serverNowMs + CUE_LEAD_TIME_MS,
    clockSkewMs: Math.round(sync.skewMs),
  };
}
