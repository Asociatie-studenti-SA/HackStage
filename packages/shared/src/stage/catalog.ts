/**
 * Tier 3 Pe scenă shared types and constants (docs/SPEC.md Section 8).
 *
 * These mirror the Supabase schema in
 * supabase/migrations/20261212300000_tier3_stage_and_lightshow.sql and are the
 * single source of truth the mobile hero, the numberless split bar, the safe
 * lightshow and the SET ANULAT banner all read from. Pure data only: no React,
 * no raw UI hex beyond the Safe Mosaic palette this tier owns.
 */

/** Live set lifecycle. Drives the LIVE ACUM hero, voting grace and Fan Relief. */
export type ArtistStatus = "SCHEDULED" | "LIVE" | "ENDED" | "CANCELED" | "DELAYED";

/** PUBLIC_BAR shows the split bar; PRIVATE_FOH_PULSE keeps it front-of-house only. */
export type VotingVisibility = "PUBLIC_BAR" | "PRIVATE_FOH_PULSE";

export type Sentiment = "UP" | "DOWN";

export type LightshowMode = "SAFE_MOSAIC" | "GENTLE_GLOW" | "TORCH";

export type RefundReason = "CANCELED" | "DELAYED_OVER_90M";

export type LivestreamCamera = "CAMERA_STAGE" | "CAMERA_CROWD";

export interface Stage {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
}

export interface Artist {
  readonly id: string;
  readonly stage_id: string;
  readonly slug: string;
  readonly display_name: string;
  readonly genre: string;
  readonly language: string;
  readonly set_starts_at: string | null;
  readonly set_ends_at: string | null;
  readonly delay_minutes: number;
  readonly status: ArtistStatus;
  readonly voting_visibility: VotingVisibility;
}

export interface ArtistTopTrack {
  readonly id: string;
  readonly artist_id: string;
  readonly rank: number;
  readonly title: string;
}

export interface StageLivestream {
  readonly id: string;
  readonly stage_id: string;
  readonly camera: LivestreamCamera;
  readonly is_live: boolean;
  readonly viewer_count: number;
}

/**
 * Hard PSE ceiling for the whole tier (ITU-R BT.1702-3). Every lightshow clamp
 * and schema CHECK agrees on this number.
 */
export const MAX_PEAK_HZ = 2.5;

/** Stricter Gentle Glow regime for thermal / accessibility fallbacks. */
export const GENTLE_GLOW_MAX_HZ = 0.5;

/** 3-ping handshake fires the cue at server_now + this many ms. */
export const CUE_LEAD_TIME_MS = 2000;

/** Clock-offset handshake tolerance; a larger skew aborts the cue. */
export const MAX_CLOCK_SKEW_MS = 50;

/** Minimum pings in the min-RTT clock-offset handshake. */
export const CLOCK_SYNC_PINGS = 3;

/**
 * Full-Screen Safe Mosaic palette (docs/SPEC.md Section 8.2). No saturated red.
 * Reused by the schema default on lightshow_scripts.mosaic_colors.
 */
export const SAFE_MOSAIC_COLORS = Object.freeze([
  "#FF6B6B",
  "#F59E0B",
  "#38BDF8",
  "#A855F7",
  "#22C55E",
] as const);

/**
 * Full-screen saturated red is a STRICT BAN: it is the classic PSE trigger.
 * Matched case-insensitively so no spelling slips through.
 */
export const BANNED_SATURATED_RED = Object.freeze(["#FF0000", "#DC2626", "#EF4444"] as const);

/** Minimum votes before the numberless split bar leaves its warm pulse. */
export const VOTE_QUORUM = 25;

/** Per-holder toggle cooldown in ms (one vote per artist). */
export const VOTE_COOLDOWN_MS = 5000;

/** Grace window after a set ends during which votes still count. */
export const VOTE_GRACE_MS = 5000;

/** Numberless split bar notch is clamped into this range so neither side vanishes. */
export const SPLIT_MIN_RATIO = 0.08;
export const SPLIT_MAX_RATIO = 0.92;

/** A delay over this many minutes opens the Fan Relief refund path. */
export const DELAY_REFUND_THRESHOLD_MIN = 90;

/** True for lowercase or uppercase spellings of any banned saturated red. */
export function isBannedSaturatedRed(color: string): boolean {
  const upper = color.trim().toUpperCase();
  return BANNED_SATURATED_RED.includes(upper as (typeof BANNED_SATURATED_RED)[number]);
}
