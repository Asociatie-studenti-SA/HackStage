/**
 * Supabase REST / PostgREST adapter for the Tier 3 "Pe scenă" tables
 * (docs/SPEC.md Section 8.3): stages, artists, artist_top_tracks,
 * stage_livestreams, stage_votes, ticket_refund_requests, lightshow_scripts.
 *
 * Used only when SUPABASE_URL + a service-role key are configured. The
 * numberless split-bar, 5s cooldown, 409-ENDED, and <= 2.5 Hz invariants are
 * computed here identically to the sandbox store so both modes agree.
 */

import { EdgeHttpError } from "./http.ts";
import {
  CUE_LEAD_MS,
  GENTLE_GLOW_HZ,
  MAX_LIGHTSHOW_HZ,
  QUORUM_MIN,
  SAFE_MOSAIC_PALETTE,
  SPLIT_MAX,
  SPLIT_MIN,
  VOTE_COOLDOWN_MS,
  VOTE_END_GRACE_MS,
  type LightshowCueResult,
  type SplitBar,
  type StageScheduleResponse,
  type VoteResult,
} from "./store.ts";
import { buildCostinestiWeather, type StageWeatherResponse } from "./weather-data.ts";
import type { StageBackend } from "./contract.ts";
import type {
  ArtistRow,
  ClockPing,
  LightshowScriptRow,
  LivestreamRow,
  RefundRequestRow,
  StageAuthContext,
  StageRow,
  StageVoteRow,
  TopTrackRow,
} from "./types.ts";

export interface StageSupabaseConfig {
  supabaseUrl: string;
  serviceRoleKey: string;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

const BANNED_LIGHTSHOW_COLORS = new Set(["#FF0000", "#DC2626", "#EF4444"]);

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function createStageSupabaseAdapter(config: StageSupabaseConfig): StageBackend {
  const fetchImpl = config.fetchImpl ?? fetch;
  const now = config.now ?? (() => new Date());
  const restBase = `${config.supabaseUrl.replace(/\/+$/, "")}/rest/v1`;

  async function rest<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetchImpl(`${restBase}${path}`, {
      ...init,
      headers: {
        apikey: config.serviceRoleKey,
        Authorization: `Bearer ${config.serviceRoleKey}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
        ...(init?.headers ?? {}),
      },
    });
    if (!response.ok) {
      throw new EdgeHttpError(502, "SUPABASE_REST_ERROR", `PostgREST ${response.status}`);
    }
    return (await response.json()) as T;
  }

  function resolveAuth(request: Request, options: { required: boolean }): StageAuthContext | null {
    const userId = request.headers.get("x-user-id")?.trim();
    if (!userId || userId.toLowerCase() === "anon") {
      if (options.required) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      return null;
    }
    const linked = request.headers.get("x-ticket-linked") === "true";
    const verified = request.headers.get("x-ticket-verified") === "true";
    return { userId, ticketLinked: linked, ticketVerified: verified };
  }

  async function fetchArtist(artistId: string): Promise<ArtistRow> {
    const rows = await rest<ArtistRow[]>(`/artists?id=eq.${encodeURIComponent(artistId)}&limit=1`);
    if (rows.length === 0) {
      throw new EdgeHttpError(404, "ARTIST_NOT_FOUND");
    }
    return rows[0];
  }

  async function splitFor(artist: ArtistRow): Promise<SplitBar> {
    const votes = await rest<StageVoteRow[]>(
      `/stage_votes?artist_id=eq.${encodeURIComponent(artist.id)}&select=direction`,
    );
    const up = votes.filter((v) => v.direction === "up").length;
    const total = votes.length;
    const rawUp = total === 0 ? 0.5 : up / total;
    return {
      up_fraction: rawUp,
      down_fraction: 1 - rawUp,
      notch_fraction: clamp(rawUp, SPLIT_MIN, SPLIT_MAX),
      total_votes: total,
      quorum_reached: total >= (artist.quorum_min ?? QUORUM_MIN),
    };
  }

  function assertVotingOpen(artist: ArtistRow): void {
    if (artist.status === "LIVE") {
      return;
    }
    if (artist.status === "ENDED") {
      const endedAt = Date.parse(artist.end_at_utc);
      if (Number.isFinite(endedAt) && now().getTime() - endedAt <= VOTE_END_GRACE_MS) {
        return;
      }
    }
    throw new EdgeHttpError(409, "LIVE_SET_ENDED", "Live set ended — voting closed");
  }

  return {
    mode: "supabase",
    resolveAuth,

    async getSchedule(): Promise<StageScheduleResponse> {
      const [stages, artists, topTracks, livestreams] = await Promise.all([
        rest<StageRow[]>("/stages?select=*&order=is_main.desc"),
        rest<ArtistRow[]>("/artists?select=*&order=start_at_utc.asc"),
        rest<TopTrackRow[]>("/artist_top_tracks?select=*&order=rank.asc"),
        rest<LivestreamRow[]>("/stage_livestreams?select=*"),
      ]);
      const liveArtist = artists.find((artist) => artist.status === "LIVE") ?? null;
      let liveWithSplit: StageScheduleResponse["live_artist"] = null;
      if (liveArtist) {
        const split = await splitFor(liveArtist);
        liveWithSplit = { ...liveArtist, split, revealed: split.quorum_reached };
      }
      return {
        mode: "supabase",
        stages,
        live_artist: liveWithSplit,
        lineup: artists.filter((artist) => artist.status === "SCHEDULED"),
        top_tracks: topTracks,
        livestreams,
      };
    },

    async castVote(params): Promise<VoteResult> {
      if (!params.auth) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      if (!params.auth.ticketLinked) {
        throw new EdgeHttpError(403, "TICKET_NOT_LINKED", "Voting is limited to linked ticket holders");
      }
      const artist = await fetchArtist(params.artistId);
      assertVotingOpen(artist);

      const existing = await rest<StageVoteRow[]>(
        `/stage_votes?artist_id=eq.${encodeURIComponent(params.artistId)}&user_id=eq.${encodeURIComponent(
          params.auth.userId,
        )}&limit=1`,
      );
      const nowMs = now().getTime();
      if (existing.length > 0) {
        const prev = Date.parse(String((existing[0] as { updated_at?: string }).updated_at ?? ""));
        if (Number.isFinite(prev) && nowMs - prev < VOTE_COOLDOWN_MS) {
          throw new EdgeHttpError(429, "VOTE_COOLDOWN", "One vote change allowed every 5 seconds");
        }
      }
      await rest("/stage_votes", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=representation" },
        body: JSON.stringify({
          artist_id: params.artistId,
          user_id: params.auth.userId,
          direction: params.direction,
          verified: params.auth.ticketVerified,
          updated_at: new Date(nowMs).toISOString(),
        }),
      });

      const split = await splitFor(artist);
      return {
        artist_id: params.artistId,
        direction: params.direction,
        voting_visibility: artist.voting_visibility,
        revealed: split.quorum_reached,
        split,
      };
    },

    async buildLightshowCue(params): Promise<LightshowCueResult> {
      const artist = await fetchArtist(params.artistId);
      if (!Array.isArray(params.pings) || params.pings.length < 3) {
        throw new EdgeHttpError(400, "INSUFFICIENT_PINGS", "At least 3 clock pings are required");
      }
      const { offsetMs, minRtt } = estimateClockOffset(params.pings);
      const scripts = await rest<LightshowScriptRow[]>(
        `/lightshow_scripts?artist_id=eq.${encodeURIComponent(artist.id)}&limit=1`,
      );
      const script = scripts[0];
      const gentleGlow = script?.gentle_glow ?? false;
      const ceiling = gentleGlow ? GENTLE_GLOW_HZ : MAX_LIGHTSHOW_HZ;
      const frequencyHz = clamp(script?.frequency_hz ?? GENTLE_GLOW_HZ, 0, ceiling);
      const palette = (script?.palette ?? SAFE_MOSAIC_PALETTE).filter(
        (color) => !BANNED_LIGHTSHOW_COLORS.has(color.toUpperCase()),
      );
      return {
        artist_id: artist.id,
        clock_offset_ms: offsetMs,
        min_rtt_ms: minRtt,
        start_at_utc: new Date(now().getTime() + CUE_LEAD_MS).toISOString(),
        frequency_hz: frequencyHz,
        gentle_glow: gentleGlow,
        palette: palette.length > 0 ? palette : [...SAFE_MOSAIC_PALETTE],
        skew_ok: Math.abs(minRtt / 2) < 50,
      };
    },

    async requestRefund(params): Promise<RefundRequestRow> {
      if (!params.auth) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      const artist = await fetchArtist(params.artistId);
      if (artist.status !== "CANCELED" && artist.status !== "DELAYED") {
        throw new EdgeHttpError(409, "SET_NOT_REFUNDABLE", "Refunds open only on canceled or delayed sets");
      }
      const nowMs = now().getTime();
      const inserted = await rest<RefundRequestRow[]>("/ticket_refund_requests", {
        method: "POST",
        body: JSON.stringify({
          artist_id: artist.id,
          user_id: params.auth.userId,
          reason: artist.status,
        }),
      });
      return (
        inserted[0] ?? {
          id: `rf-${artist.id}-${params.auth.userId}`,
          artist_id: artist.id,
          user_id: params.auth.userId,
          reason: artist.status,
          created_at_ms: nowMs,
        }
      );
    },

    getWeather(): StageWeatherResponse {
      const payload = buildCostinestiWeather(now());
      return { ...payload, mode: "supabase" };
    },
  };
}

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
  const offset = best.server_recv_ms - (best.client_sent_ms + bestRtt / 2);
  return { offsetMs: Math.round(offset), minRtt: bestRtt };
}
