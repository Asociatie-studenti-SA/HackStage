/**
 * Shared Tier 3 "Pe scenă" domain types (docs/SPEC.md Section 8).
 *
 * Tables mirrored in the deterministic sandbox store:
 *   stages, artists, artist_top_tracks, stage_livestreams, stage_votes,
 *   ticket_refund_requests, lightshow_scripts.
 */

/** A live set's lifecycle. Voting is open only while LIVE (+5s grace). */
export type StageSetStatus = "SCHEDULED" | "LIVE" | "ENDED" | "CANCELED" | "DELAYED";

/** Numberless split-bar exposure mode (docs/SPEC.md Section 8.2). */
export type VotingVisibility = "PUBLIC_BAR" | "PRIVATE_FOH_PULSE";

/** Sentiment direction for a single linked-ticket vote. */
export type VoteDirection = "up" | "down";

export interface I18nText {
  ro: string;
  en: string;
}

export interface StageRow {
  id: string;
  name: string;
  /** Deep plum / navy editorial accent token key (never a raw hex). */
  accent_token: string;
  is_main: boolean;
}

export interface ArtistRow {
  id: string;
  stage_id: string;
  display_name: string;
  genre_i18n: I18nText;
  /** ISO-8601 UTC start/end of the artist's set. */
  start_at_utc: string;
  end_at_utc: string;
  status: StageSetStatus;
  voting_visibility: VotingVisibility;
  /** 2x2 hero pill chips, e.g. ["Trap", "Română", "✦ Light show", "Clear 20°C"]. */
  hero_pills: string[];
  cutout_image_url: string;
  /** Minimum verified votes before the split bar is revealed (docs: >= 25). */
  quorum_min: number;
}

export interface TopTrackRow {
  id: string;
  artist_id: string;
  title: string;
  preview_url: string;
  /** Outbound streaming link (Spotify / YouTube Music, etc.). */
  music_link: string;
  rank: number;
}

export interface LivestreamRow {
  id: string;
  stage_id: string;
  /** "stage" = Camera scenă (#4A2552), "crowd" = Camera public (#252A4A). */
  camera: "stage" | "crowd";
  label_i18n: I18nText;
  viewer_count: number;
  is_live: boolean;
  hls_url: string;
}

export interface StageVoteRow {
  artist_id: string;
  user_id: string;
  direction: VoteDirection;
  /** true when cast by a linked, age-verified ticket holder (seed quorum). */
  verified: boolean;
  created_at_ms: number;
  updated_at_ms: number;
}

export interface RefundRequestRow {
  id: string;
  artist_id: string;
  user_id: string;
  reason: StageSetStatus;
  created_at_ms: number;
}

export interface LightshowScriptRow {
  artist_id: string;
  /** Hz, hard-clamped <= 2.5 (<= 0.5 for Gentle Glow). */
  frequency_hz: number;
  gentle_glow: boolean;
  /** Safe mosaic palette tokens; saturated red is banned. */
  palette: string[];
}

/** Linked-ticket gate context resolved from the request. */
export interface StageAuthContext {
  userId: string;
  /** true when the caller holds a valid linked festival ticket. */
  ticketLinked: boolean;
  /** true when the ticket holder is age-verified (counts toward quorum). */
  ticketVerified: boolean;
}

/** One lightshow handshake probe for min-RTT clock-offset estimation. */
export interface ClockPing {
  /** Client send timestamp (epoch ms). */
  client_sent_ms: number;
  /** Server receive timestamp echoed from a prior round (epoch ms). */
  server_recv_ms: number;
  /** Client receive timestamp of the server echo (epoch ms). */
  client_recv_ms: number;
}
