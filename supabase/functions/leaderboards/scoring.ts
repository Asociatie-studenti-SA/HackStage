/**
 * IEEE-754 tie-breaker scoring, 3-tier adaptive polling, board catalog,
 * query parameter validation, and WCAG badge/medal formatters.
 */

import { EdgeHttpError } from "../_shared/types.ts";
import type {
  BoardCatalogEntry,
  BoardId,
  BoardPlatformId,
  LeaderboardMetric,
  LeaderboardsQuery,
  LeaderboardWindow,
  MetricKey,
  PlatformMeta,
  PollTier,
  VideoBoardId,
  VideoPlatformId,
  WindowKey,
} from "./types.ts";

export const DEFAULT_LEADERBOARD_LIMIT = 25;
export const MAX_LEADERBOARD_LIMIT = 100;
export const FIRST_100_CUTOFF_RANK = 100;

export const PODIUM_MEDAL_TOKENS = Object.freeze({
  1: { color: "#F5C542", ink: "#111827" as const },
  2: { color: "#A8B0BC", ink: "#111827" as const },
  3: { color: "#CD853F", ink: "#111827" as const },
});

export const DISCLOSURE_BADGE_COLORS = Object.freeze({
  bg: "#FCD34D" as const,
  text: "#111827" as const,
});

export const FIRST_100_BADGE = Object.freeze({
  label: "Primii 100 Verificați" as const,
  color: "#38BDF8" as const,
  ink: "#090B0E" as const,
});

export const VIDEO_PLATFORMS: readonly VideoPlatformId[] = ["in_app", "tiktok", "ig_pro", "youtube", "fb_pro"];

export const OVERVIEW_PLATFORM_ORDER: readonly BoardPlatformId[] = [
  "ig_pro",
  "tiktok",
  "youtube",
  "in_app",
  "fb_pro",
  "map_exploration",
];

export const PLATFORM_META: Readonly<Record<BoardPlatformId, PlatformMeta>> = Object.freeze({
  in_app: {
    platform: "in_app",
    label: "In-App",
    overview_label: "StageBuddy",
    badge_color: "#9428AA",
    requires_creator_pro: false,
    api_mode: "LIVE",
  },
  tiktok: {
    platform: "tiktok",
    label: "TikTok",
    overview_label: "TikTok",
    badge_color: "#090B0E",
    requires_creator_pro: false,
    api_mode: "LIVE_DEMO_SNAPSHOT",
  },
  ig_pro: {
    platform: "ig_pro",
    label: "IG Pro",
    overview_label: "Instagram",
    badge_color: "#E1306C",
    requires_creator_pro: true,
    api_mode: "CREATOR_PRO_SNAPSHOT",
  },
  youtube: {
    platform: "youtube",
    label: "YouTube",
    overview_label: "YouTube",
    badge_color: "#DF2349",
    requires_creator_pro: false,
    api_mode: "LIVE_YOUTUBE_V3",
  },
  fb_pro: {
    platform: "fb_pro",
    label: "FB Pro",
    overview_label: "Facebook",
    badge_color: "#1877F2",
    requires_creator_pro: true,
    api_mode: "CREATOR_PRO_SNAPSHOT",
  },
  map_exploration: {
    platform: "map_exploration",
    label: "Exploratori Hartă",
    overview_label: "Exploratori Hartă",
    badge_color: "#38BDF8",
    requires_creator_pro: false,
    api_mode: "LIVE",
  },
  primii_100: {
    platform: "primii_100",
    label: "Primii 100 Verificați",
    overview_label: "Primii 100 Verificați",
    badge_color: "#38BDF8",
    requires_creator_pro: false,
    api_mode: "LIVE",
  },
});

export const VIDEO_BOARD_IDS: readonly VideoBoardId[] = [
  "in_app_views",
  "in_app_likes",
  "tiktok_views",
  "tiktok_likes",
  "ig_pro_views",
  "ig_pro_likes",
  "youtube_views",
  "youtube_likes",
  "fb_pro_views",
  "fb_pro_likes",
];

export const BOARD_CATALOG: readonly BoardCatalogEntry[] = Object.freeze([
  ...VIDEO_PLATFORMS.flatMap((platform): BoardCatalogEntry[] => {
    const meta = PLATFORM_META[platform];
    return [
      {
        board_id: `${platform}_views` as VideoBoardId,
        board_type: "video",
        platform,
        platform_label: meta.label,
        metric: "Vizualizări",
        metric_key: "views",
        label: `${meta.label} · Vizualizări`,
        redis_key_prefix: `lb:video:${platform}:views`,
      },
      {
        board_id: `${platform}_likes` as VideoBoardId,
        board_type: "video",
        platform,
        platform_label: meta.label,
        metric: "Aprecieri",
        metric_key: "likes",
        label: `${meta.label} · Aprecieri`,
        redis_key_prefix: `lb:video:${platform}:likes`,
      },
    ];
  }),
  {
    board_id: "map_exploration",
    board_type: "map",
    platform: "map_exploration",
    platform_label: "Exploratori Hartă",
    metric: "Explorare %",
    metric_key: "exploration",
    label: "Bump Map Exploration",
    redis_key_prefix: "lb:map:exploration",
  },
  {
    board_id: "primii_100",
    board_type: "map",
    platform: "primii_100",
    platform_label: "Primii 100 Verificați",
    metric: "Explorare %",
    metric_key: "exploration",
    label: "Primii 100 Verificați",
    redis_key_prefix: "lb:map:first100",
  },
]);

const BOARD_BY_ID = new Map<BoardId, BoardCatalogEntry>(BOARD_CATALOG.map((entry) => [entry.board_id, entry]));

const WINDOW_ALIASES: Readonly<Record<string, { window: LeaderboardWindow; key: WindowKey }>> = {
  azi: { window: "Azi", key: "today" },
  today: { window: "Azi", key: "today" },
  saptamana: { window: "Săptămâna", key: "week" },
  "săptămâna": { window: "Săptămâna", key: "week" },
  week: { window: "Săptămâna", key: "week" },
  total: { window: "Total", key: "all" },
  all: { window: "Total", key: "all" },
};

const METRIC_ALIASES: Readonly<Record<string, { metric: LeaderboardMetric; key: MetricKey }>> = {
  vizualizari: { metric: "Vizualizări", key: "views" },
  "vizualizări": { metric: "Vizualizări", key: "views" },
  views: { metric: "Vizualizări", key: "views" },
  aprecieri: { metric: "Aprecieri", key: "likes" },
  likes: { metric: "Aprecieri", key: "likes" },
};

const PLATFORM_ALIASES: Readonly<Record<string, BoardPlatformId>> = {
  in_app: "in_app",
  "in-app": "in_app",
  inapp: "in_app",
  stagebuddy: "in_app",
  stagebuddy_in_app: "in_app",
  tiktok: "tiktok",
  ig_pro: "ig_pro",
  "ig-pro": "ig_pro",
  igpro: "ig_pro",
  ig: "ig_pro",
  instagram: "ig_pro",
  instagram_pro: "ig_pro",
  youtube: "youtube",
  yt: "youtube",
  fb_pro: "fb_pro",
  "fb-pro": "fb_pro",
  fbpro: "fb_pro",
  fb: "fb_pro",
  facebook: "fb_pro",
  facebook_pro: "fb_pro",
  map_exploration: "map_exploration",
  map: "map_exploration",
  harta: "map_exploration",
  "hartă": "map_exploration",
  exploratori_harta: "map_exploration",
  "exploratori_hartă": "map_exploration",
  explorator_sigur: "map_exploration",
  bump_map: "map_exploration",
  bump_map_exploration: "map_exploration",
  primii_100: "primii_100",
  primii100: "primii_100",
  first_100: "primii_100",
  first100: "primii_100",
  map_first100: "primii_100",
};

const BOARD_ALIASES: Readonly<Record<string, BoardId>> = {
  in_app_views: "in_app_views",
  in_app_likes: "in_app_likes",
  inapp_views: "in_app_views",
  inapp_likes: "in_app_likes",
  stagebuddy_views: "in_app_views",
  stagebuddy_likes: "in_app_likes",
  tiktok_views: "tiktok_views",
  tiktok_likes: "tiktok_likes",
  ig_pro_views: "ig_pro_views",
  ig_pro_likes: "ig_pro_likes",
  instagram_views: "ig_pro_views",
  instagram_likes: "ig_pro_likes",
  youtube_views: "youtube_views",
  youtube_likes: "youtube_likes",
  fb_pro_views: "fb_pro_views",
  fb_pro_likes: "fb_pro_likes",
  facebook_views: "fb_pro_views",
  facebook_likes: "fb_pro_likes",
  map_exploration: "map_exploration",
  bump_map_exploration: "map_exploration",
  exploratori_harta: "map_exploration",
  primii_100: "primii_100",
  primii_100_verificati: "primii_100",
  first_100: "primii_100",
  map_first100: "primii_100",
  map_first_100: "primii_100",
};

function normalizeToken(raw: string): string {
  return raw
    .trim()
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\s:-]+/g, "_");
}

/**
 * IEEE-754 53-bit deterministic tie-breaker from docs/SPEC.md Section 9.2:
 * score = metric + (1 - (created_epoch_sec % 10000000) / 1e7)
 */
export function computeLeaderboardScore(metric: number, createdAtIso: string): number {
  const safeMetric = Number.isFinite(metric) ? Math.max(0, Math.floor(metric)) : 0;
  const epochMs = Date.parse(createdAtIso);
  const epochSec = Number.isFinite(epochMs) ? Math.max(0, Math.floor(epochMs / 1000)) : 0;
  const fractional = 1 - (epochSec % 10_000_000) / 1e7;
  return Number((safeMetric + fractional).toFixed(7));
}

export function classifyPollTier(params: {
  rank: number | null;
  createdAtIso: string;
  now: Date;
}): { poll_tier: PollTier; poll_interval_minutes: 10 | 30 | 240 } {
  const createdMs = Date.parse(params.createdAtIso);
  const ageHours = Number.isFinite(createdMs) ? Math.max(0, (params.now.getTime() - createdMs) / 3_600_000) : 999;

  if ((params.rank !== null && params.rank <= 500) || ageHours < 6) {
    return { poll_tier: "HOT", poll_interval_minutes: 10 };
  }
  if ((params.rank !== null && params.rank <= 2000) || ageHours <= 48) {
    return { poll_tier: "WARM", poll_interval_minutes: 30 };
  }
  return { poll_tier: "COLD", poll_interval_minutes: 240 };
}

export function formatCompactMetric(value: number, isPercentage = false): string {
  if (isPercentage) {
    const rounded = Math.round(value * 10) / 10;
    return `${String(rounded).replace(".", ",")}%`;
  }
  if (value >= 1_000_000) {
    const m = Math.round((value / 1_000_000) * 10) / 10;
    return `${String(m).replace(/\.0$/, "").replace(".", ",")}M`;
  }
  if (value >= 1_000) {
    const k = Math.round((value / 1_000) * 10) / 10;
    return `${String(k).replace(/\.0$/, "").replace(".", ",")}K`;
  }
  return String(Math.max(0, Math.floor(value)));
}

export function getMedalStyle(rank: number): { medal_color: string | null; medal_ink: string | null } {
  if (rank === 1) {
    return { medal_color: PODIUM_MEDAL_TOKENS[1].color, medal_ink: PODIUM_MEDAL_TOKENS[1].ink };
  }
  if (rank === 2) {
    return { medal_color: PODIUM_MEDAL_TOKENS[2].color, medal_ink: PODIUM_MEDAL_TOKENS[2].ink };
  }
  if (rank === 3) {
    return { medal_color: PODIUM_MEDAL_TOKENS[3].color, medal_ink: PODIUM_MEDAL_TOKENS[3].ink };
  }
  return { medal_color: null, medal_ink: null };
}

export function buildBoardSubtitle(
  platform: BoardPlatformId,
  metric: LeaderboardMetric,
  window: LeaderboardWindow,
): string {
  const windowLower = window.toLowerCase();
  if (platform === "map_exploration") {
    return `Exploratori Hartă · ${windowLower}`;
  }
  if (platform === "primii_100") {
    return "Primii 100 Verificați · Costinești";
  }
  const metricLower = metric === "Vizualizări" ? "vizualizări" : "aprecieri";
  return `Top ${metricLower} · ${windowLower}`;
}

export function buildRedisKey(
  boardId: BoardId,
  platform: BoardPlatformId,
  metricKey: MetricKey,
  windowKey: WindowKey,
): string {
  if (boardId === "primii_100") {
    return "lb:map:first100";
  }
  if (boardId === "map_exploration") {
    return `lb:map:exploration:${windowKey}`;
  }
  return `lb:video:${platform}:${metricKey}:${windowKey}`;
}

export function parseLeaderboardsQuery(url: URL): LeaderboardsQuery {
  const rawWindow = url.searchParams.get("window");
  let window: LeaderboardWindow = "Azi";
  let windowKey: WindowKey = "today";
  if (rawWindow !== null && rawWindow.trim() !== "") {
    const resolved = WINDOW_ALIASES[rawWindow.trim().normalize("NFC").toLowerCase()];
    if (!resolved) {
      throw new EdgeHttpError(400, "INVALID_WINDOW", `Unsupported window: ${rawWindow}`);
    }
    window = resolved.window;
    windowKey = resolved.key;
  }

  const rawMetric = url.searchParams.get("metric");
  let metric: LeaderboardMetric = "Vizualizări";
  let metricKey: MetricKey = "views";
  if (rawMetric !== null && rawMetric.trim() !== "") {
    const resolved = METRIC_ALIASES[rawMetric.trim().normalize("NFC").toLowerCase()];
    if (!resolved) {
      throw new EdgeHttpError(400, "INVALID_METRIC", `Unsupported metric: ${rawMetric}`);
    }
    metric = resolved.metric;
    metricKey = resolved.key;
  }

  const rawPlatform = url.searchParams.get("platform");
  let requestedPlatform: BoardPlatformId | null = null;
  let overviewMode = false;
  if (rawPlatform !== null && rawPlatform.trim() !== "") {
    const normalizedPlatform = normalizeToken(rawPlatform);
    if (normalizedPlatform === "all" || normalizedPlatform === "toate" || normalizedPlatform === "overview") {
      overviewMode = true;
    } else {
      const resolved = PLATFORM_ALIASES[normalizedPlatform] ?? PLATFORM_ALIASES[rawPlatform.trim().toLowerCase()];
      if (!resolved) {
        throw new EdgeHttpError(400, "INVALID_PLATFORM", `Unsupported platform: ${rawPlatform}`);
      }
      requestedPlatform = resolved;
    }
  }

  const rawBoard = url.searchParams.get("board");
  let boardId: BoardId;
  let platform: BoardPlatformId;

  if (rawBoard !== null && rawBoard.trim() !== "") {
    const normalizedBoard = normalizeToken(rawBoard);
    const resolvedBoardId = BOARD_ALIASES[normalizedBoard];
    if (!resolvedBoardId) {
      throw new EdgeHttpError(400, "INVALID_BOARD", `Unsupported board: ${rawBoard}`);
    }
    const entry = BOARD_BY_ID.get(resolvedBoardId)!;
    if (requestedPlatform !== null && requestedPlatform !== entry.platform) {
      throw new EdgeHttpError(400, "BOARD_PARAMETER_CONFLICT", "board conflicts with platform query param");
    }
    if (rawMetric !== null && rawMetric.trim() !== "" && entry.board_type === "video" && entry.metric_key !== metricKey) {
      throw new EdgeHttpError(400, "BOARD_PARAMETER_CONFLICT", "board conflicts with metric query param");
    }
    boardId = resolvedBoardId;
    platform = entry.platform;
    if (entry.board_type === "video") {
      metric = entry.metric as LeaderboardMetric;
      metricKey = entry.metric_key as MetricKey;
    }
  } else if (requestedPlatform !== null) {
    platform = requestedPlatform;
    if (platform === "map_exploration" || platform === "primii_100") {
      boardId = platform;
    } else {
      boardId = `${platform}_${metricKey}` as VideoBoardId;
    }
  } else {
    overviewMode = true;
    platform = "in_app";
    boardId = `in_app_${metricKey}` as VideoBoardId;
  }

  const rawScope = url.searchParams.get("scope");
  if (rawScope !== null && rawScope.trim() !== "") {
    const scopeLower = rawScope.trim().toLowerCase();
    if (scopeLower !== "overview" && scopeLower !== "board") {
      throw new EdgeHttpError(400, "INVALID_REQUEST", `Unsupported scope: ${rawScope}`);
    }
    if (scopeLower === "overview") {
      overviewMode = true;
    }
  }

  const rawLimit = url.searchParams.get("limit");
  let limit = boardId === "primii_100" ? MAX_LEADERBOARD_LIMIT : DEFAULT_LEADERBOARD_LIMIT;
  if (rawLimit !== null && rawLimit.trim() !== "") {
    if (!/^\d+$/.test(rawLimit.trim())) {
      throw new EdgeHttpError(400, "INVALID_LIMIT");
    }
    const parsedLimit = Number.parseInt(rawLimit.trim(), 10);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1) {
      throw new EdgeHttpError(400, "INVALID_LIMIT");
    }
    limit = Math.min(parsedLimit, MAX_LEADERBOARD_LIMIT);
  }

  const rawOffset = url.searchParams.get("offset");
  let offset = 0;
  if (rawOffset !== null && rawOffset.trim() !== "") {
    if (!/^\d+$/.test(rawOffset.trim())) {
      throw new EdgeHttpError(400, "INVALID_OFFSET");
    }
    offset = Number.parseInt(rawOffset.trim(), 10);
  }

  const rawIncludeQuarantined = url.searchParams.get("include_quarantined");
  const includeQuarantined = rawIncludeQuarantined?.trim().toLowerCase() === "true";

  return {
    boardId,
    platform,
    window,
    windowKey,
    metric,
    metricKey,
    limit,
    offset,
    includeQuarantined,
    overviewMode,
  };
}

export function getBoardCatalog(): BoardCatalogEntry[] {
  return BOARD_CATALOG.map((entry) => ({ ...entry }));
}
