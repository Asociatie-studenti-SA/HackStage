import { type AppNotification } from "../../../../../packages/shared/src/index.ts";
import { RANKS_GEOMETRY } from "./themeAdapter.ts";
import type {
  DrillDownListItem,
  LeaderboardBoardId,
  LeaderboardEntry,
  ModerationStatus,
  PollingTier,
  TicketViewerClaims,
  TimeWindow,
  VideoBoardMetric,
  VideoBoardPlatform,
  ViewerRankSummary,
} from "./types.ts";

const SCORE_EPOCH_MODULO = 10_000_000;
const PUBLICITATE_TAG = `${String.fromCharCode(35)}publicitate`;
const ALCOHOL_KEYWORDS = ["alcohol", "bere", "beer", "vodka", "ursus", "cocktail", "spritz"];

/**
 * Deterministic IEEE-754 53-bit fractional tie-breaker (docs/SPEC.md Section 9.2).
 * Preserves integer metric precision up to 10^8 while ordering earlier creations first on ties.
 */
export function computeLeaderboardScore(metric: number, createdEpochSec: number): number {
  const safeMetric = Math.max(0, Math.trunc(metric));
  const safeEpoch = Math.max(0, Math.trunc(createdEpochSec));
  const tieFraction = 1 - (safeEpoch % SCORE_EPOCH_MODULO) / SCORE_EPOCH_MODULO;
  return safeMetric + tieFraction;
}

/** 3-tier adaptive polling split (docs/SPEC.md Section 9.2). */
export function classifyPollingTier(rank: number, ageHours: number): PollingTier {
  if (rank <= 500 || ageHours < 6) {
    return "hot";
  }
  if (rank <= 2000 || ageHours <= 48) {
    return "warm";
  }
  return "cold";
}

/** SMM-panel ratio anomaly check (docs/SPEC.md Section 9.2). */
export function classifyAnomalyStatus(likesCount: number, viewsCount: number): ModerationStatus {
  if (viewsCount <= 0) {
    return "VERIFIED";
  }
  const ratio = likesCount / viewsCount;
  if (ratio > 0.35 || (viewsCount > 50_000 && ratio < 0.001)) {
    return "QUARANTINED_REVIEW";
  }
  return "VERIFIED";
}

export function isViewerAdult18Plus(claims: TicketViewerClaims | null | undefined): boolean {
  if (!claims || claims.ticket_id === null) {
    return false;
  }
  return claims.is_adult_18_plus === true && claims.age_tier === "18_PLUS_VERIFIED";
}

export function isAlcoholRestrictedEntry(entry: LeaderboardEntry): boolean {
  if (entry.is_alcohol_18_plus) {
    return true;
  }
  const haystack = `${entry.handle} ${entry.stage_or_zone}`.toLowerCase();
  return ALCOHOL_KEYWORDS.some((kw) => haystack.includes(kw));
}

/** Enforces Legea 148/2000: <18 / unlinked viewers receive zero alcohol entries. */
export function filterEntriesForViewer(
  entries: readonly LeaderboardEntry[],
  claims: TicketViewerClaims | null | undefined,
): LeaderboardEntry[] {
  const allowAlcohol = isViewerAdult18Plus(claims);
  const filtered = allowAlcohol
    ? [...entries]
    : entries.filter((entry) => !isAlcoholRestrictedEntry(entry));

  return filtered
    .sort((a, b) => b.score - a.score || a.rank - b.rank)
    .map((entry, idx) => ({
      ...enforcePublicitateDisclosure(entry),
      rank: idx + 1,
    }));
}

/** Enforces Legea 363/2007: sponsored / brand-ad clips always carry upfront #publicitate disclosure. */
export function enforcePublicitateDisclosure(entry: LeaderboardEntry): LeaderboardEntry {
  const isSponsored =
    entry.is_sponsored ||
    entry.campaign_id !== null ||
    entry.audio_tier === "TIER_A_BRAND_AD" ||
    entry.has_publicitate_disclosure;

  return {
    ...entry,
    is_sponsored: isSponsored,
    has_publicitate_disclosure: isSponsored,
  };
}

export function getPublicitateBadgeText(entry: LeaderboardEntry): string | null {
  if (!entry.is_sponsored && !entry.has_publicitate_disclosure) {
    return null;
  }
  return PUBLICITATE_TAG;
}

export function resolveVideoBoardId(
  platform: VideoBoardPlatform,
  metric: VideoBoardMetric,
): LeaderboardBoardId {
  return `${platform}_${metric}`;
}

export function parseBoardId(boardId: LeaderboardBoardId): {
  readonly group: "top_clips" | "map_explorer";
  readonly videoPlatform: VideoBoardPlatform;
  readonly videoMetric: VideoBoardMetric;
  readonly mapMetric: "exploration_pct" | "first_100";
} {
  if (boardId === "map_exploration") {
    return {
      group: "map_explorer",
      videoPlatform: "in_app",
      videoMetric: "views",
      mapMetric: "exploration_pct",
    };
  }
  if (boardId === "map_first_100") {
    return {
      group: "map_explorer",
      videoPlatform: "in_app",
      videoMetric: "views",
      mapMetric: "first_100",
    };
  }
  const isLikes = boardId.endsWith("_likes");
  const rawPlatform = boardId.replace(/_(views|likes)$/, "") as VideoBoardPlatform;
  return {
    group: "top_clips",
    videoPlatform: rawPlatform,
    videoMetric: isLikes ? "likes" : "views",
    mapMetric: "exploration_pct",
  };
}

/**
 * Partitions ranked entries into FlashList v2 heterogeneous items:
 * - "podium" for top 1..3
 * - "entry" for rows #4+
 * - "cutoff_divider" right after rank 100 in Map Explorer boards
 */
export function buildDrillDownFlashListItems(
  entries: readonly LeaderboardEntry[],
  boardId: LeaderboardBoardId,
): DrillDownListItem[] {
  if (entries.length === 0) {
    return [];
  }

  const ordered = [...entries].sort((a, b) => a.rank - b.rank);
  const podiumEntries = ordered.slice(0, 3);
  const tailEntries = ordered.slice(3);

  const items: DrillDownListItem[] = [
    {
      kind: "podium",
      id: `podium-${boardId}`,
      entries: podiumEntries,
    },
  ];

  const isMap = boardId === "map_exploration" || boardId === "map_first_100";
  let dividerInserted = false;

  for (const entry of tailEntries) {
    if (isMap && !dividerInserted && entry.rank > RANKS_GEOMETRY.first100CutoffRank) {
      items.push({
        kind: "cutoff_divider",
        id: `cutoff-${boardId}-${RANKS_GEOMETRY.first100CutoffRank}`,
        cutoff_rank: RANKS_GEOMETRY.first100CutoffRank,
      });
      dividerInserted = true;
    }

    items.push({
      kind: "entry",
      id: entry.id,
      entry,
    });

    if (
      isMap &&
      !dividerInserted &&
      (entry.rank === RANKS_GEOMETRY.first100CutoffRank ||
        entry.first_100_rank === RANKS_GEOMETRY.first100CutoffRank)
    ) {
      items.push({
        kind: "cutoff_divider",
        id: `cutoff-${boardId}-${RANKS_GEOMETRY.first100CutoffRank}`,
        cutoff_rank: RANKS_GEOMETRY.first100CutoffRank,
      });
      dividerInserted = true;
    }
  }

  return items;
}

export function computeViewerRankSummary(
  entries: readonly LeaderboardEntry[],
  viewerUserId: string,
  viewerHandle: string,
  totalParticipants: number,
  fallbackRank: number | null = 412,
  fallbackMetric = 1400,
): ViewerRankSummary {
  const matched = entries.find(
    (item) => item.user_id === viewerUserId || item.handle.toLowerCase() === viewerHandle.toLowerCase(),
  );

  const safeTotal = Math.max(totalParticipants, entries.length, fallbackRank ?? 1, 1);

  if (matched) {
    const rawPct = Math.ceil((matched.rank / safeTotal) * 100);
    return {
      user_id: viewerUserId,
      handle: viewerHandle,
      rank: matched.rank,
      total_participants: safeTotal,
      top_percent: Math.max(1, Math.min(100, rawPct)),
      metric_value: matched.metric_value,
      is_top_three: matched.rank <= 3,
      moderation_status: matched.moderation_status,
      video_id: matched.video_id,
    };
  }

  if (fallbackRank !== null) {
    const rawPct = Math.ceil((fallbackRank / safeTotal) * 100);
    return {
      user_id: viewerUserId,
      handle: viewerHandle,
      rank: fallbackRank,
      total_participants: safeTotal,
      top_percent: Math.max(1, Math.min(100, rawPct)),
      metric_value: fallbackMetric,
      is_top_three: fallbackRank <= 3,
      moderation_status: "VERIFIED",
      video_id: null,
    };
  }

  return {
    user_id: viewerUserId,
    handle: viewerHandle,
    rank: null,
    total_participants: safeTotal,
    top_percent: 100,
    metric_value: 0,
    is_top_three: false,
    moderation_status: "VERIFIED",
    video_id: null,
  };
}

export function buildTopThreeMilestoneNotification(params: {
  readonly userId: string;
  readonly boardId: LeaderboardBoardId;
  readonly window: TimeWindow;
  readonly rank: number;
  readonly platformLabelRo: string;
  readonly platformLabelEn: string;
  readonly createdAtIso?: string;
}): { readonly triggered: boolean; readonly notification: AppNotification | null } {
  if (params.rank < 1 || params.rank > 3) {
    return { triggered: false, notification: null };
  }

  const windowLabelRo =
    params.window === "today"
      ? "azi"
      : params.window === "week"
        ? "săptămâna aceasta"
        : "total";
  const windowLabelEn =
    params.window === "today"
      ? "today"
      : params.window === "week"
        ? "this week"
        : "all-time";

  const notification: AppNotification = {
    id: `notif_lb_${params.boardId}_${params.window}_r${params.rank}`,
    user_id: params.userId,
    category: "leaderboard",
    title_i18n: {
      ro: `Ai urcat pe locul ${params.rank} în clasament`,
      en: `You climbed to rank ${params.rank} on the leaderboard`,
    },
    body_i18n: {
      ro: `${params.platformLabelRo} · Top ${windowLabelRo}`,
      en: `${params.platformLabelEn} · Top ${windowLabelEn}`,
    },
    icon_type: "trending-up",
    accent_token: "positive",
    deep_link_path: "/(tabs)/ranks",
    required_tier: 4,
    is_read: false,
    created_at: params.createdAtIso ?? new Date().toISOString(),
  };

  return { triggered: true, notification };
}
