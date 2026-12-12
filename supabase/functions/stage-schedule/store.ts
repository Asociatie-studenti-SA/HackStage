/**
 * Deterministic in-memory Tier 3 sandbox store (docs/SPEC.md Section 8).
 *
 * Active when SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are unset so every
 * "Pe scenă" Edge Function works 100% offline for cross-OS CI. The seed
 * pre-loads the showcase MAIN STAGE LIVE artist (ALBERT NBN) with >= 25
 * verified votes so the numberless split bar is past quorum immediately.
 */

import { EdgeHttpError } from "./http.ts";
import type { StageBackend } from "./contract.ts";
import {
  buildCostinestiWeather,
  type StageWeatherResponse,
} from "./weather-data.ts";
import type {
  ArtistRow,
  ClockPing,
  LightshowScriptRow,
  LivestreamRow,
  RefundRequestRow,
  StageAuthContext,
  StageRow,
  StageSetStatus,
  StageVoteRow,
  TopTrackRow,
  VoteDirection,
  VotingVisibility,
} from "./types.ts";

/** Grace window after a set flips to ENDED where votes still 409 (docs: +5s). */
export const VOTE_END_GRACE_MS = 5_000;
/** One toggle every 5 seconds per artist per user (docs: 5s cooldown). */
export const VOTE_COOLDOWN_MS = 5_000;
/** Split-bar notch stays clamped to [8%, 92%] (docs: Section 8.2). */
export const SPLIT_MIN = 0.08;
export const SPLIT_MAX = 0.92;
/** Minimum quorum before the bar is revealed (docs: >= 25 verified votes). */
export const QUORUM_MIN = 25;
/** Hard epilepsy-safe clamp and Gentle Glow ceiling (docs: Section 8.2). */
export const MAX_LIGHTSHOW_HZ = 2.5;
export const GENTLE_GLOW_HZ = 0.5;
/** Server schedules the cue this far in the future (docs: server_now + 2000ms). */
export const CUE_LEAD_MS = 2_000;

/** Epilepsy-safe mosaic palette; saturated red is banned (docs: Section 8.2). */
export const SAFE_MOSAIC_PALETTE: readonly string[] = Object.freeze([
  "#FF6B6B",
  "#F59E0B",
  "#38BDF8",
  "#A855F7",
  "#22C55E",
]);
const BANNED_LIGHTSHOW_COLORS = new Set(["#FF0000", "#DC2626", "#EF4444"]);

export const SHOWCASE_ARTIST_ID = "ar100000-0000-4000-8000-000000000001";
const SHOWCASE_STAGE_ID = "st100000-0000-4000-8000-000000000001";
const SECOND_STAGE_ID = "st100000-0000-4000-8000-000000000002";

export interface StageStoreOptions {
  now?: () => Date;
}

export interface SplitBar {
  up_fraction: number;
  down_fraction: number;
  /** Clamped left-width fraction used to position the 2px center notch. */
  notch_fraction: number;
  /** Total verified + unverified votes; drives the quorum gate (never shown). */
  total_votes: number;
  quorum_reached: boolean;
}

export interface VoteResult {
  artist_id: string;
  direction: VoteDirection;
  voting_visibility: VotingVisibility;
  /** Hidden behind a warm pulse until quorum_reached is true. */
  revealed: boolean;
  split: SplitBar;
}

export interface LightshowCueResult {
  artist_id: string;
  /** Estimated server-minus-client clock offset (ms) from min-RTT ping. */
  clock_offset_ms: number;
  /** Lowest observed round-trip time across the probes (ms). */
  min_rtt_ms: number;
  /** server_now + 2000ms, the synchronized flash start (ISO-8601 UTC). */
  start_at_utc: string;
  frequency_hz: number;
  gentle_glow: boolean;
  /** Full-Screen Safe Mosaic fallback colors (no saturated red). */
  palette: string[];
  /** True when the clock skew after offset correction is < 50ms. */
  skew_ok: boolean;
}

export interface StageScheduleResponse {
  mode: "sandbox" | "supabase";
  stages: StageRow[];
  live_artist: (ArtistRow & { split: SplitBar; revealed: boolean }) | null;
  lineup: ArtistRow[];
  top_tracks: TopTrackRow[];
  livestreams: LivestreamRow[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Fixed reference instant keeps the showcase set deterministically LIVE. */
const DEFAULT_NOW = () => new Date("2026-12-12T21:45:00.000Z");

export class StageSandboxStore implements StageBackend {
  readonly mode = "sandbox" as const;

  private readonly now: () => Date;
  private readonly stages: StageRow[];
  private readonly artists: Map<string, ArtistRow>;
  private readonly topTracks: TopTrackRow[];
  private readonly livestreams: LivestreamRow[];
  private readonly lightshowScripts: Map<string, LightshowScriptRow>;
  private readonly votes: Map<string, StageVoteRow>;
  private readonly refunds: RefundRequestRow[] = [];
  private readonly linkedTickets: Map<string, { verified: boolean }>;

  constructor(options: StageStoreOptions = {}) {
    this.now = options.now ?? DEFAULT_NOW;
    this.stages = seedStages();
    this.artists = new Map(seedArtists().map((artist) => [artist.id, artist]));
    this.topTracks = seedTopTracks();
    this.livestreams = seedLivestreams();
    this.lightshowScripts = new Map(seedLightshowScripts().map((s) => [s.artist_id, s]));
    this.linkedTickets = seedLinkedTickets();
    this.votes = new Map();
    seedShowcaseVotes(this.votes, this.now().getTime());
  }

  private voteKey(artistId: string, userId: string): string {
    return `${artistId}::${userId}`;
  }

  private requireArtist(artistId: string): ArtistRow {
    const artist = this.artists.get(artistId);
    if (!artist) {
      throw new EdgeHttpError(404, "ARTIST_NOT_FOUND");
    }
    return artist;
  }

  /**
   * Resolve the linked-ticket gate. x-user-id or Bearer user:<id> identifies
   * the caller; only pre-seeded linked tickets may vote.
   */
  resolveAuth(request: Request, options: { required: boolean }): StageAuthContext | null {
    const userId = extractUserId(request);
    if (!userId) {
      if (options.required) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      return null;
    }
    const ticket = this.linkedTickets.get(userId);
    return {
      userId,
      ticketLinked: Boolean(ticket),
      ticketVerified: Boolean(ticket?.verified),
    };
  }

  getSchedule(): StageScheduleResponse {
    const all = [...this.artists.values()].sort((a, b) =>
      a.start_at_utc.localeCompare(b.start_at_utc),
    );
    const liveArtist = all.find((artist) => artist.status === "LIVE") ?? null;
    const lineup = all.filter((artist) => artist.status === "SCHEDULED");
    let liveWithSplit: StageScheduleResponse["live_artist"] = null;
    if (liveArtist) {
      const split = this.splitFor(liveArtist);
      liveWithSplit = { ...liveArtist, split, revealed: split.quorum_reached };
    }
    return {
      mode: this.mode,
      stages: [...this.stages],
      live_artist: liveWithSplit,
      lineup,
      top_tracks: [...this.topTracks].sort((a, b) => a.rank - b.rank),
      livestreams: [...this.livestreams],
    };
  }

  /**
   * Cast or toggle one vote. Enforces the linked-ticket gate, 5s toggle
   * cooldown, and the 409 ENDED close window (+5s grace).
   */
  castVote(params: {
    auth: StageAuthContext | null;
    artistId: string;
    direction: VoteDirection;
  }): VoteResult {
    const { auth, artistId, direction } = params;
    if (!auth) {
      throw new EdgeHttpError(401, "UNAUTHORIZED");
    }
    if (!auth.ticketLinked) {
      throw new EdgeHttpError(403, "TICKET_NOT_LINKED", "Voting is limited to linked ticket holders");
    }

    const artist = this.requireArtist(artistId);
    this.assertVotingOpen(artist);

    const nowMs = this.now().getTime();
    const key = this.voteKey(artistId, auth.userId);
    const existing = this.votes.get(key);

    if (existing) {
      if (nowMs - existing.updated_at_ms < VOTE_COOLDOWN_MS) {
        throw new EdgeHttpError(429, "VOTE_COOLDOWN", "One vote change allowed every 5 seconds");
      }
      existing.direction = direction;
      existing.updated_at_ms = nowMs;
      existing.verified = existing.verified || auth.ticketVerified;
    } else {
      this.votes.set(key, {
        artist_id: artistId,
        user_id: auth.userId,
        direction,
        verified: auth.ticketVerified,
        created_at_ms: nowMs,
        updated_at_ms: nowMs,
      });
    }

    const split = this.splitFor(artist);
    return {
      artist_id: artistId,
      direction,
      voting_visibility: artist.voting_visibility,
      revealed: split.quorum_reached,
      split,
    };
  }

  private assertVotingOpen(artist: ArtistRow): void {
    if (artist.status === "LIVE") {
      return;
    }
    if (artist.status === "ENDED") {
      const endedAt = Date.parse(artist.end_at_utc);
      const withinGrace =
        Number.isFinite(endedAt) && this.now().getTime() - endedAt <= VOTE_END_GRACE_MS;
      if (withinGrace) {
        return;
      }
      throw new EdgeHttpError(409, "LIVE_SET_ENDED", "Live set ended — voting closed");
    }
    throw new EdgeHttpError(409, "VOTING_NOT_OPEN", "Live set ended — voting closed");
  }

  /** Compute the numberless split bar (fractions only, never raw counts on UI). */
  private splitFor(artist: ArtistRow): SplitBar {
    let up = 0;
    let down = 0;
    for (const vote of this.votes.values()) {
      if (vote.artist_id !== artist.id) {
        continue;
      }
      if (vote.direction === "up") {
        up += 1;
      } else {
        down += 1;
      }
    }
    const total = up + down;
    const rawUp = total === 0 ? 0.5 : up / total;
    const notch = clamp(rawUp, SPLIT_MIN, SPLIT_MAX);
    return {
      up_fraction: rawUp,
      down_fraction: 1 - rawUp,
      notch_fraction: notch,
      total_votes: total,
      quorum_reached: total >= artist.quorum_min,
    };
  }

  /**
   * 3-ping min-RTT clock-offset handshake producing a synchronized cue.
   * The cue is scheduled at server_now + 2000ms with a hard <= 2.5 Hz clamp.
   */
  buildLightshowCue(params: { artistId: string; pings: ClockPing[] }): LightshowCueResult {
    const artist = this.requireArtist(params.artistId);
    if (!Array.isArray(params.pings) || params.pings.length < 3) {
      throw new EdgeHttpError(400, "INSUFFICIENT_PINGS", "At least 3 clock pings are required");
    }

    const { offsetMs, minRtt } = estimateClockOffset(params.pings);
    const nowMs = this.now().getTime();
    const startAt = new Date(nowMs + CUE_LEAD_MS);

    const script = this.lightshowScripts.get(artist.id);
    const requestedHz = script?.frequency_hz ?? GENTLE_GLOW_HZ;
    const gentleGlow = script?.gentle_glow ?? false;
    const ceiling = gentleGlow ? GENTLE_GLOW_HZ : MAX_LIGHTSHOW_HZ;
    const frequencyHz = clamp(requestedHz, 0, ceiling);
    const palette = sanitizePalette(script?.palette ?? SAFE_MOSAIC_PALETTE);

    return {
      artist_id: artist.id,
      clock_offset_ms: offsetMs,
      min_rtt_ms: minRtt,
      start_at_utc: startAt.toISOString(),
      frequency_hz: frequencyHz,
      gentle_glow: gentleGlow,
      palette,
      skew_ok: Math.abs(minRtt / 2) < 50,
    };
  }

  /** Record a Fan Relief refund request for a CANCELED / DELAYED set. */
  requestRefund(params: { auth: StageAuthContext | null; artistId: string }): RefundRequestRow {
    if (!params.auth) {
      throw new EdgeHttpError(401, "UNAUTHORIZED");
    }
    const artist = this.requireArtist(params.artistId);
    if (artist.status !== "CANCELED" && artist.status !== "DELAYED") {
      throw new EdgeHttpError(409, "SET_NOT_REFUNDABLE", "Refunds open only on canceled or delayed sets");
    }
    const row: RefundRequestRow = {
      id: `rf-${artist.id}-${params.auth.userId}`,
      artist_id: artist.id,
      user_id: params.auth.userId,
      reason: artist.status,
      created_at_ms: this.now().getTime(),
    };
    this.refunds.push(row);
    return row;
  }

  getWeather(): StageWeatherResponse {
    return buildCostinestiWeather(this.now());
  }
}

/** Min-RTT clock-offset estimation: pick the probe with the smallest RTT. */
function estimateClockOffset(pings: ClockPing[]): { offsetMs: number; minRtt: number } {
  let best = pings[0];
  let bestRtt = Number.POSITIVE_INFINITY;
  for (const ping of pings) {
    const rtt = ping.client_recv_ms - ping.client_sent_ms;
    if (Number.isFinite(rtt) && rtt >= 0 && rtt < bestRtt) {
      bestRtt = rtt;
      best = ping;
    }
  }
  if (!Number.isFinite(bestRtt)) {
    throw new EdgeHttpError(400, "INVALID_PINGS", "Pings must carry monotonic client timestamps");
  }
  // NTP-style offset = server_recv - (client_sent + RTT/2).
  const offset = best.server_recv_ms - (best.client_sent_ms + bestRtt / 2);
  return { offsetMs: Math.round(offset), minRtt: bestRtt };
}

function sanitizePalette(palette: readonly string[]): string[] {
  const safe = palette.filter((color) => !BANNED_LIGHTSHOW_COLORS.has(color.toUpperCase()));
  return safe.length > 0 ? [...safe] : [...SAFE_MOSAIC_PALETTE];
}

function extractUserId(request: Request): string | null {
  const headerUserId = request.headers.get("x-user-id")?.trim();
  if (headerUserId) {
    const lower = headerUserId.toLowerCase();
    if (lower === "anon" || lower === "anonymous") {
      return null;
    }
    return headerUserId;
  }
  const authHeader = request.headers.get("authorization");
  if (authHeader) {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match) {
      const token = match[1].trim();
      const lower = token.toLowerCase();
      if (!token || lower === "anon" || lower === "anonymous" || lower === "invalid") {
        return null;
      }
      if (token.startsWith("user:") || token.startsWith("sandbox:")) {
        return token.slice(token.indexOf(":") + 1).trim() || null;
      }
      return token;
    }
  }
  return null;
}

// --- Deterministic seed data ------------------------------------------------

function seedStages(): StageRow[] {
  return [
    { id: SHOWCASE_STAGE_ID, name: "MAIN STAGE", accent_token: "deepPlum", is_main: true },
    { id: SECOND_STAGE_ID, name: "BEACH STAGE", accent_token: "navy", is_main: false },
  ];
}

function seedArtists(): ArtistRow[] {
  return [
    {
      id: SHOWCASE_ARTIST_ID,
      stage_id: SHOWCASE_STAGE_ID,
      display_name: "ALBERT NBN",
      genre_i18n: { ro: "Trap", en: "Trap" },
      start_at_utc: "2026-12-12T21:30:00.000Z",
      end_at_utc: "2026-12-12T22:30:00.000Z",
      status: "LIVE",
      voting_visibility: "PUBLIC_BAR",
      hero_pills: ["Trap", "Română", "✦ Light show", "Clear 20°C"],
      cutout_image_url: "https://cdn.stagebuddy.ro/artists/albert-nbn.webp",
      quorum_min: QUORUM_MIN,
    },
    {
      id: "ar100000-0000-4000-8000-000000000002",
      stage_id: SHOWCASE_STAGE_ID,
      display_name: "ALEX VELEA",
      genre_i18n: { ro: "Pop", en: "Pop" },
      start_at_utc: "2026-12-12T22:45:00.000Z",
      end_at_utc: "2026-12-12T23:45:00.000Z",
      status: "SCHEDULED",
      voting_visibility: "PUBLIC_BAR",
      hero_pills: ["Pop", "Română", "✦ Light show", "Clear 19°C"],
      cutout_image_url: "https://cdn.stagebuddy.ro/artists/alex-velea.webp",
      quorum_min: QUORUM_MIN,
    },
    {
      id: "ar100000-0000-4000-8000-000000000003",
      stage_id: SECOND_STAGE_ID,
      display_name: "MGK",
      genre_i18n: { ro: "Rock", en: "Rock" },
      start_at_utc: "2026-12-12T23:00:00.000Z",
      end_at_utc: "2026-12-13T00:00:00.000Z",
      status: "SCHEDULED",
      voting_visibility: "PRIVATE_FOH_PULSE",
      hero_pills: ["Rock", "English", "✦ Light show", "Clear 18°C"],
      cutout_image_url: "https://cdn.stagebuddy.ro/artists/mgk.webp",
      quorum_min: QUORUM_MIN,
    },
    {
      id: "ar100000-0000-4000-8000-000000000004",
      stage_id: SECOND_STAGE_ID,
      display_name: "THE MOTANS",
      genre_i18n: { ro: "Indie", en: "Indie" },
      start_at_utc: "2026-12-12T20:00:00.000Z",
      end_at_utc: "2026-12-12T21:00:00.000Z",
      status: "ENDED",
      voting_visibility: "PUBLIC_BAR",
      hero_pills: ["Indie", "Română", "✦ Light show", "Clear 21°C"],
      cutout_image_url: "https://cdn.stagebuddy.ro/artists/the-motans.webp",
      quorum_min: QUORUM_MIN,
    },
    {
      id: "ar100000-0000-4000-8000-000000000005",
      stage_id: SECOND_STAGE_ID,
      display_name: "CARLA'S DREAMS",
      genre_i18n: { ro: "Pop", en: "Pop" },
      start_at_utc: "2026-12-13T01:00:00.000Z",
      end_at_utc: "2026-12-13T02:00:00.000Z",
      status: "CANCELED",
      voting_visibility: "PUBLIC_BAR",
      hero_pills: ["Pop", "Română", "✦ Light show", "Rain 17°C"],
      cutout_image_url: "https://cdn.stagebuddy.ro/artists/carlas-dreams.webp",
      quorum_min: QUORUM_MIN,
    },
  ];
}

function seedTopTracks(): TopTrackRow[] {
  return [
    {
      id: "tt100000-0000-4000-8000-000000000001",
      artist_id: SHOWCASE_ARTIST_ID,
      title: "Noapte bună",
      preview_url: "https://cdn.stagebuddy.ro/previews/albert-nbn-1.m4a",
      music_link: "https://open.spotify.com/track/albert-nbn-1",
      rank: 1,
    },
    {
      id: "tt100000-0000-4000-8000-000000000002",
      artist_id: SHOWCASE_ARTIST_ID,
      title: "Valuri",
      preview_url: "https://cdn.stagebuddy.ro/previews/albert-nbn-2.m4a",
      music_link: "https://music.youtube.com/watch?v=albert-nbn-2",
      rank: 2,
    },
    {
      id: "tt100000-0000-4000-8000-000000000003",
      artist_id: SHOWCASE_ARTIST_ID,
      title: "Costinești",
      preview_url: "https://cdn.stagebuddy.ro/previews/albert-nbn-3.m4a",
      music_link: "https://open.spotify.com/track/albert-nbn-3",
      rank: 3,
    },
  ];
}

function seedLivestreams(): LivestreamRow[] {
  return [
    {
      id: "ls100000-0000-4000-8000-000000000001",
      stage_id: SHOWCASE_STAGE_ID,
      camera: "stage",
      label_i18n: { ro: "Camera scenă", en: "Stage camera" },
      viewer_count: 2400,
      is_live: true,
      hls_url: "https://cdn.stagebuddy.ro/live/main-stage.m3u8",
    },
    {
      id: "ls100000-0000-4000-8000-000000000002",
      stage_id: SHOWCASE_STAGE_ID,
      camera: "crowd",
      label_i18n: { ro: "Camera public", en: "Crowd camera" },
      viewer_count: 1100,
      is_live: true,
      hls_url: "https://cdn.stagebuddy.ro/live/main-crowd.m3u8",
    },
  ];
}

function seedLightshowScripts(): LightshowScriptRow[] {
  return [
    {
      artist_id: SHOWCASE_ARTIST_ID,
      frequency_hz: 2.5,
      gentle_glow: false,
      palette: [...SAFE_MOSAIC_PALETTE],
    },
    {
      artist_id: "ar100000-0000-4000-8000-000000000003",
      frequency_hz: 0.5,
      gentle_glow: true,
      palette: [...SAFE_MOSAIC_PALETTE],
    },
  ];
}

/** Pre-seed linked tickets: 30 verified holders plus a few unverified. */
function seedLinkedTickets(): Map<string, { verified: boolean }> {
  const tickets = new Map<string, { verified: boolean }>();
  for (let i = 1; i <= 30; i += 1) {
    tickets.set(seedUserId(i), { verified: true });
  }
  // A minor / unverified ticket holder may vote but does not count to quorum.
  tickets.set("minor-unverified-0001", { verified: false });
  return tickets;
}

/** Pre-seed >= 25 verified votes on the showcase LIVE artist (docs: quorum). */
function seedShowcaseVotes(votes: Map<string, StageVoteRow>, baseMs: number): void {
  const seeded = baseMs - 60_000;
  for (let i = 1; i <= 30; i += 1) {
    const userId = seedUserId(i);
    // 22 up / 8 down keeps the notch comfortably inside the [8%, 92%] clamp.
    const direction: VoteDirection = i <= 22 ? "up" : "down";
    votes.set(`${SHOWCASE_ARTIST_ID}::${userId}`, {
      artist_id: SHOWCASE_ARTIST_ID,
      user_id: userId,
      direction,
      verified: true,
      created_at_ms: seeded,
      updated_at_ms: seeded,
    });
  }
}

function seedUserId(index: number): string {
  return `seed-fan-${String(index).padStart(4, "0")}`;
}

export type { StageSetStatus };
