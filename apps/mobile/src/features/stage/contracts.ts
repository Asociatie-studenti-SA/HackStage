import type { Locale, RequiredTier } from "../../../../../packages/shared/src/index.ts";

export type { Locale };

/** Lifecycle of a scheduled stage set (docs/SPEC.md Section 8.2). */
export type StageStatus = "SCHEDULED" | "LIVE" | "ENDED" | "CANCELED" | "DELAYED";

/** Whether the live crowd pulse is broadcast publicly or kept to a private FOH hype meter. */
export type VotingVisibility = "PUBLIC_BAR" | "PRIVATE_FOH_PULSE";

/** A single 2x2 info chip on the LIVE hero card. */
export type StageChipKind = "genre" | "language" | "lightshow" | "weather";

export interface StageChip {
  readonly kind: StageChipKind;
  readonly glyph: string;
  readonly labelRo: string;
  readonly labelEn: string;
}

/** Live weather snapshot mapped from the cached Costinești forecast. */
export interface StageWeather {
  readonly conditionRo: string;
  readonly conditionEn: string;
  readonly temperatureC: number;
  /** True when the forecast is read from the offline cache rather than live. */
  readonly fromCache: boolean;
}

export interface TopTrack {
  readonly id: string;
  readonly title: string;
  readonly rank: number;
  /** Outbound music-service deep link; null when only in-app preview exists. */
  readonly outboundUrl: string | null;
  readonly previewUrl: string | null;
}

export interface LiveCamera {
  readonly id: string;
  readonly kind: "stage" | "public";
  readonly titleRo: string;
  readonly titleEn: string;
  /** Raw presence viewer count; rendered via tabular-nums, never on the sentiment bar. */
  readonly viewers: number;
  readonly isLive: boolean;
  readonly streamUrl: string | null;
}

export interface LineupEntry {
  readonly id: string;
  readonly artistName: string;
  readonly startLabel: string;
  readonly endLabel: string;
  readonly bellArmed: boolean;
}

export interface ArtistBio {
  readonly bioRo: string;
  readonly bioEn: string;
}

export interface StageArtist {
  readonly id: string;
  readonly name: string;
  readonly cutoutUrl: string | null;
  readonly bio: ArtistBio;
}

export interface StageSet {
  readonly id: string;
  readonly artist: StageArtist;
  readonly stageNameRo: string;
  readonly stageNameEn: string;
  readonly startLabel: string;
  readonly endLabel: string;
  /** Progress through the set window, clamped 0..1. */
  readonly progress: number;
  readonly status: StageStatus;
  readonly votingVisibility: VotingVisibility;
  readonly chips: readonly StageChip[];
  readonly weather: StageWeather;
  readonly requiredTier: RequiredTier;
}

/** Snapshot of the numberless sentiment bar; counts stay internal and are never rendered. */
export interface SentimentSnapshot {
  readonly upvotes: number;
  readonly downvotes: number;
  readonly viewerVote: "up" | "down" | null;
  readonly status: StageStatus;
  readonly visibility: VotingVisibility;
  readonly ticketLinked: boolean;
}

export interface LightshowCue {
  readonly scriptId: string;
  readonly startAtUtcMs: number;
  /** Requested flash frequency in Hz before the epilepsy-safe clamp. */
  readonly requestedHz: number;
  readonly gentleGlow: boolean;
}
