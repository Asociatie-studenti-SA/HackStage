import type { LightshowCue } from "./contracts.ts";

/**
 * Epilepsy-safe lightshow engine (docs/SPEC.md Section 8.2, ITU-R BT.1702-3).
 *
 * Every frequency is hard-clamped and every colour comes from the safe mosaic
 * palette. Saturated reds are structurally impossible to emit full-screen from
 * this module: they are not in the palette.
 */

/** Hard flash ceiling for the standard lightshow. */
export const MAX_FLASH_HZ = 2.5;

/** Gentle Glow ("Lumină blândă") caps far lower for sensitive attendees. */
export const GENTLE_GLOW_MAX_HZ = 0.5;

/** Server handshake offset so every phone starts the same cue within skew budget. */
export const CUE_START_OFFSET_MS = 2000;

/** Maximum tolerated clock skew after the 3-ping min-RTT handshake. */
export const MAX_CLOCK_SKEW_MS = 50;

/** Named safe mosaic hues (SPEC Section 8.2); zero saturated red. */
export type MosaicSwatch = "coral" | "amber" | "cyan" | "violet" | "emerald";

export const SAFE_MOSAIC_ORDER: readonly MosaicSwatch[] = Object.freeze([
  "coral",
  "amber",
  "cyan",
  "violet",
  "emerald"
]);

export type LightshowMode = "TORCH" | "SAFE_MOSAIC";

/** Clamp any requested frequency into the safe band for the active mode. */
export function clampFlashHz(requestedHz: number, gentleGlow: boolean): number {
  const ceiling = gentleGlow ? GENTLE_GLOW_MAX_HZ : MAX_FLASH_HZ;
  if (!Number.isFinite(requestedHz) || requestedHz <= 0) return 0;
  return Math.min(requestedHz, ceiling);
}

export interface TorchAvailability {
  /** True while Tab Acasă is actively filming and owns the torch mutex. */
  readonly cameraBusy: boolean;
  readonly torchSupported: boolean;
  readonly thermalThrottled: boolean;
  readonly gentleGlow: boolean;
}

/**
 * Pick the output mode. The torch yields to active recording and to thermal or
 * Gentle Glow pressure, degrading to the full-screen safe mosaic instead of
 * failing silently.
 */
export function resolveLightshowMode(availability: TorchAvailability): LightshowMode {
  if (!availability.torchSupported) return "SAFE_MOSAIC";
  if (availability.cameraBusy) return "SAFE_MOSAIC";
  if (availability.thermalThrottled) return "SAFE_MOSAIC";
  if (availability.gentleGlow) return "SAFE_MOSAIC";
  return "TORCH";
}

export interface ClockSample {
  readonly rttMs: number;
  readonly offsetMs: number;
}

/** 3-ping min-RTT handshake: trust the offset carried by the lowest-RTT sample. */
export function resolveClockOffset(samples: readonly ClockSample[]): number {
  if (samples.length === 0) return 0;
  return samples.reduce((best, sample) => (sample.rttMs < best.rttMs ? sample : best)).offsetMs;
}

export interface PreparedCue {
  readonly scriptId: string;
  readonly mode: LightshowMode;
  readonly effectiveHz: number;
  readonly localStartAtMs: number;
  readonly withinSkewBudget: boolean;
  readonly swatches: readonly MosaicSwatch[];
}

/**
 * Prepare a cue for playback: clamp frequency, pick a safe mode, and translate
 * the server start time into local time using the handshake offset.
 */
export function prepareLightshowCue(
  cue: LightshowCue,
  availability: TorchAvailability,
  clockOffsetMs: number
): PreparedCue {
  const mode = resolveLightshowMode({ ...availability, gentleGlow: cue.gentleGlow });
  const effectiveHz = clampFlashHz(cue.requestedHz, cue.gentleGlow);
  return {
    scriptId: cue.scriptId,
    mode,
    effectiveHz,
    localStartAtMs: cue.startAtUtcMs - clockOffsetMs,
    withinSkewBudget: Math.abs(clockOffsetMs) <= MAX_CLOCK_SKEW_MS,
    swatches: SAFE_MOSAIC_ORDER
  };
}

/**
 * Cached float brightness restore (SPEC Section 8.2, DO NOT rely solely on
 * Android restoreSystemBrightnessAsync). The lightshow caches the user's exact
 * brightness on entry and writes it back explicitly on exit.
 */
export interface BrightnessController {
  getBrightness(): Promise<number>;
  setBrightness(value: number): Promise<void>;
}

export class BrightnessGuard {
  private cached: number | null = null;
  private readonly controller: BrightnessController;

  constructor(controller: BrightnessController) {
    this.controller = controller;
  }

  /** Cache the current float brightness, then raise it for the lightshow. */
  async enter(lightshowBrightness = 1): Promise<void> {
    this.cached = await this.controller.getBrightness();
    await this.controller.setBrightness(clampBrightness(lightshowBrightness));
  }

  /** Restore the exact cached float brightness; a no-op if nothing was cached. */
  async exit(): Promise<void> {
    if (this.cached === null) return;
    await this.controller.setBrightness(clampBrightness(this.cached));
    this.cached = null;
  }

  get cachedBrightness(): number | null {
    return this.cached;
  }
}

function clampBrightness(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}
