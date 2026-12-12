import type {
  LineupEntry,
  LiveCamera,
  SentimentSnapshot,
  StageChip,
  StageSet,
  StageWeather,
  TopTrack
} from "./contracts.ts";
import { SENTIMENT_QUORUM, applyVoteToggle, evaluateVoteAttempt } from "./sentiment.ts";
import type { VoteDecision } from "./sentiment.ts";
import { buildFanReliefBanner, mapForecastToWeather } from "./weather.ts";
import type { CachedForecast, FanReliefBanner } from "./weather.ts";

/**
 * Deterministic offline sandbox for Tab Pe scenă. Mirrors the shape of the
 * Tier 3 edge functions (S19) so the screen renders identically with no network
 * and the showcase LIVE artist is pre-seeded past the sentiment quorum.
 */

const COSTINESTI_FORECAST: CachedForecast = {
  conditionCode: "clear",
  temperatureC: 20,
  fetchedAtMs: 0
};

function liveWeather(nowMs: number): StageWeather {
  return mapForecastToWeather(COSTINESTI_FORECAST, nowMs, Number.POSITIVE_INFINITY);
}

const HERO_CHIPS: readonly StageChip[] = [
  { kind: "genre", glyph: "🎵", labelRo: "Trap", labelEn: "Trap" },
  { kind: "language", glyph: "🌐", labelRo: "Română", labelEn: "Romanian" },
  { kind: "lightshow", glyph: "✦", labelRo: "Light show", labelEn: "Light show" },
  { kind: "weather", glyph: "🌙", labelRo: "Senin 20°C", labelEn: "Clear 20°C" }
];

const TOP_TRACKS: readonly TopTrack[] = [
  {
    id: "trk-nbn-1",
    title: "Noapte bună",
    rank: 1,
    outboundUrl: "https://open.spotify.com/track/nbn1",
    previewUrl: "stagebuddy://preview/trk-nbn-1"
  },
  {
    id: "trk-nbn-2",
    title: "Fără somn",
    rank: 2,
    outboundUrl: "https://open.spotify.com/track/nbn2",
    previewUrl: "stagebuddy://preview/trk-nbn-2"
  },
  {
    id: "trk-nbn-3",
    title: "Lumini pe mare",
    rank: 3,
    outboundUrl: null,
    previewUrl: "stagebuddy://preview/trk-nbn-3"
  }
];

const LIVE_CAMERAS: readonly LiveCamera[] = [
  {
    id: "cam-stage",
    kind: "stage",
    titleRo: "Camera scenă",
    titleEn: "Stage camera",
    viewers: 2400,
    isLive: true,
    streamUrl: "stagebuddy://stream/cam-stage"
  },
  {
    id: "cam-public",
    kind: "public",
    titleRo: "Camera public",
    titleEn: "Crowd camera",
    viewers: 1100,
    isLive: true,
    streamUrl: "stagebuddy://stream/cam-public"
  }
];

const LINEUP: readonly LineupEntry[] = [
  {
    id: "set-velea",
    artistName: "ALEX VELEA",
    startLabel: "22:45",
    endLabel: "23:30",
    bellArmed: false
  },
  {
    id: "set-mgk",
    artistName: "MGK",
    startLabel: "23:30",
    endLabel: "00:30",
    bellArmed: false
  },
  {
    id: "set-carlas",
    artistName: "CARLA'S DREAMS",
    startLabel: "00:30",
    endLabel: "01:30",
    bellArmed: false
  }
];

export class StageSandboxStore {
  private sentiment: SentimentSnapshot;
  private lineup: LineupEntry[];
  private readonly nowMs: number;

  constructor(nowMs = 0) {
    this.nowMs = nowMs;
    // Showcase LIVE artist is pre-seeded past quorum, skewed positive.
    this.sentiment = {
      upvotes: SENTIMENT_QUORUM + 12,
      downvotes: 9,
      viewerVote: null,
      status: "LIVE",
      visibility: "PUBLIC_BAR",
      ticketLinked: true
    };
    this.lineup = LINEUP.map((entry) => ({ ...entry }));
  }

  getLiveSet(): StageSet {
    return {
      id: "set-albert-nbn",
      artist: {
        id: "art-albert-nbn",
        name: "ALBERT NBN",
        cutoutUrl: "stagebuddy://cutout/albert-nbn",
        bio: {
          bioRo: "Albert NBN aduce trap-ul românesc pe scena principală din Costinești.",
          bioEn: "Albert NBN brings Romanian trap to the Costinești main stage."
        }
      },
      stageNameRo: "SCENA PRINCIPALĂ",
      stageNameEn: "MAIN STAGE",
      startLabel: "21:30",
      endLabel: "22:30",
      progress: 0.42,
      status: "LIVE",
      votingVisibility: "PUBLIC_BAR",
      chips: HERO_CHIPS,
      weather: liveWeather(this.nowMs),
      requiredTier: 3
    };
  }

  getTopTracks(): readonly TopTrack[] {
    return TOP_TRACKS;
  }

  getCameras(): readonly LiveCamera[] {
    return LIVE_CAMERAS;
  }

  getLineup(): readonly LineupEntry[] {
    return this.lineup.map((entry) => ({ ...entry }));
  }

  getSentiment(): SentimentSnapshot {
    return { ...this.sentiment };
  }

  getFanReliefBanner(): FanReliefBanner {
    const set = this.getLiveSet();
    return buildFanReliefBanner({ status: set.status, delayMinutes: 0 });
  }

  /** Toggle a vote through the same guard the UI uses; returns the decision. */
  castVote(choice: "up" | "down", msSinceLastVote = Number.POSITIVE_INFINITY): VoteDecision {
    const decision = evaluateVoteAttempt({
      ticketLinked: this.sentiment.ticketLinked,
      status: this.sentiment.status,
      msSinceStatusChange: 0,
      msSinceLastVote
    });
    if (decision.ok) {
      this.sentiment = applyVoteToggle(this.sentiment, choice);
    }
    return decision;
  }

  /** Arm or disarm a T-15m bell on a lineup entry. */
  toggleLineupBell(entryId: string): LineupEntry | null {
    const index = this.lineup.findIndex((item) => item.id === entryId);
    if (index === -1) return null;
    const current = this.lineup[index];
    if (!current) return null;
    const updated: LineupEntry = { ...current, bellArmed: !current.bellArmed };
    this.lineup[index] = updated;
    return { ...updated };
  }
}
