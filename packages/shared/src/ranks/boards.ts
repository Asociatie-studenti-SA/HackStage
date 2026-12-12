/**
 * Tier 4 Clasament 10-board + Map Exploration model, platform account rules,
 * compliance badges (#publicitate / 18+ / Primii 100), and <18 viewer filtering
 * (docs/SPEC.md Section 9 & .agents/skills/04-gamified-leaderboards/SKILL.md).
 */

import type { I18nText, Locale } from "../i18n/index.ts";
import { DEFAULT_THEME_MODE, THEMES, getThemeTokens, type ThemeMode } from "../theme/tokens.ts";
import { CALM_REVIEW_NOTICE, type FraudStatus } from "./antiFraud.ts";
import { POLLING_TIERS, type PollingTier } from "./scoring.ts";

export const RANK_TIME_WINDOWS = ["today", "week", "all"] as const;
export type RankTimeWindow = (typeof RANK_TIME_WINDOWS)[number];

export const VIDEO_PLATFORMS = ["inapp", "tiktok", "instagram", "youtube", "facebook"] as const;
export type VideoPlatform = (typeof VIDEO_PLATFORMS)[number];

export const ALL_BOARD_PLATFORMS = [...VIDEO_PLATFORMS, "map"] as const;
export type BoardPlatform = (typeof ALL_BOARD_PLATFORMS)[number];

export const VIDEO_METRIC_KINDS = ["views", "likes"] as const;
export type VideoMetricKind = (typeof VIDEO_METRIC_KINDS)[number];

export const BOARD_METRIC_KINDS = ["views", "likes", "exploration", "first100"] as const;
export type BoardMetricKind = (typeof BOARD_METRIC_KINDS)[number];

export const VIDEO_BOARD_IDS = [
  "inapp_views",
  "inapp_likes",
  "tiktok_views",
  "tiktok_likes",
  "instagram_views",
  "instagram_likes",
  "youtube_views",
  "youtube_likes",
  "facebook_views",
  "facebook_likes",
] as const;
export type VideoBoardId = (typeof VIDEO_BOARD_IDS)[number];

export const MAP_BOARD_IDS = ["map_exploration", "map_first100"] as const;
export type MapBoardId = (typeof MAP_BOARD_IDS)[number];

export const ALL_BOARD_IDS = [...VIDEO_BOARD_IDS, ...MAP_BOARD_IDS] as const;
export type LeaderboardBoardId = (typeof ALL_BOARD_IDS)[number];

/** Page 3 stacked Deep Plum Top-3 card display order (SKILL.md Block 1). */
export const OVERVIEW_CARD_ORDER: readonly BoardPlatform[] = Object.freeze([
  "instagram",
  "tiktok",
  "youtube",
  "inapp",
  "facebook",
  "map",
]);

export const FIRST_100_CUTOFF_RANK = 100;
export const DAILY_RESET_HOUR_BUCHAREST = 5;

export const EXTERNAL_ACCOUNT_TYPES = [
  "personal",
  "creator_pro",
  "business",
  "page",
  "channel",
  "professional_mode",
] as const;
export type ExternalAccountType = (typeof EXTERNAL_ACCOUNT_TYPES)[number];

export interface TimeWindowMeta {
  readonly id: RankTimeWindow;
  readonly label: I18nText;
  readonly resetHint: I18nText | null;
}

export const RANK_WINDOW_META: Readonly<Record<RankTimeWindow, TimeWindowMeta>> = Object.freeze({
  today: {
    id: "today",
    label: { ro: "Azi", en: "Today" },
    resetHint: { ro: "Reset 05:00", en: "Resets 05:00" },
  },
  week: {
    id: "week",
    label: { ro: "Săptămâna", en: "Week" },
    resetHint: null,
  },
  all: {
    id: "all",
    label: { ro: "Total", en: "All Time" },
    resetHint: null,
  },
});

export interface PlatformBoardMeta {
  readonly platform: BoardPlatform;
  readonly title: I18nText;
  readonly drillDownShortLabel: string;
  readonly creatorProRequired: boolean;
  readonly supportsDemoSnapshot: boolean;
  readonly sourceModeLabel: I18nText;
  readonly accountGuideCopy: I18nText | null;
  readonly defaultBoardId: LeaderboardBoardId;
}

export const PLATFORM_BOARD_META: Readonly<Record<BoardPlatform, PlatformBoardMeta>> = Object.freeze({
  inapp: {
    platform: "inapp",
    title: { ro: "StageBuddy", en: "StageBuddy" },
    drillDownShortLabel: "In-App",
    creatorProRequired: false,
    supportsDemoSnapshot: false,
    sourceModeLabel: { ro: "Live în aplicație", en: "Live in-app" },
    accountGuideCopy: null,
    defaultBoardId: "inapp_views",
  },
  tiktok: {
    platform: "tiktok",
    title: { ro: "TikTok", en: "TikTok" },
    drillDownShortLabel: "TikTok",
    creatorProRequired: false,
    supportsDemoSnapshot: true,
    sourceModeLabel: { ro: "Live Demo + Snapshot", en: "Live Demo + Snapshot" },
    accountGuideCopy: null,
    defaultBoardId: "tiktok_views",
  },
  instagram: {
    platform: "instagram",
    title: { ro: "Instagram", en: "Instagram" },
    drillDownShortLabel: "IG Pro",
    creatorProRequired: true,
    supportsDemoSnapshot: true,
    sourceModeLabel: { ro: "Live Demo + Snapshot", en: "Live Demo + Snapshot" },
    accountGuideCopy: {
      ro: "Cont Creator Pro necesar pe IG/FB",
      en: "Creator Pro account required on IG/FB",
    },
    defaultBoardId: "instagram_views",
  },
  youtube: {
    platform: "youtube",
    title: { ro: "YouTube", en: "YouTube" },
    drillDownShortLabel: "YouTube",
    creatorProRequired: false,
    supportsDemoSnapshot: false,
    sourceModeLabel: { ro: "YouTube Data API v3", en: "YouTube Data API v3" },
    accountGuideCopy: null,
    defaultBoardId: "youtube_views",
  },
  facebook: {
    platform: "facebook",
    title: { ro: "Facebook", en: "Facebook" },
    drillDownShortLabel: "FB Pro",
    creatorProRequired: true,
    supportsDemoSnapshot: true,
    sourceModeLabel: { ro: "Live Demo + Snapshot", en: "Live Demo + Snapshot" },
    accountGuideCopy: {
      ro: "Pagină Facebook Creator necesară (fără profil personal)",
      en: "Facebook Creator Page required (personal profiles excluded)",
    },
    defaultBoardId: "facebook_views",
  },
  map: {
    platform: "map",
    title: { ro: "Exploratori Hartă", en: "Map Explorers" },
    drillDownShortLabel: "Hartă",
    creatorProRequired: false,
    supportsDemoSnapshot: false,
    sourceModeLabel: { ro: "Live din Hartă", en: "Live from Map" },
    accountGuideCopy: null,
    defaultBoardId: "map_exploration",
  },
});

export interface LeaderboardBoardDefinition {
  readonly id: LeaderboardBoardId;
  readonly platform: BoardPlatform;
  readonly metricKind: BoardMetricKind;
  readonly label: I18nText;
  readonly metricLabel: I18nText;
  readonly supportedWindows: readonly RankTimeWindow[];
  readonly isVideoBoard: boolean;
  readonly creatorProRequired: boolean;
}

const METRIC_LABELS: Readonly<Record<BoardMetricKind, I18nText>> = Object.freeze({
  views: { ro: "Vizualizări", en: "Views" },
  likes: { ro: "Aprecieri", en: "Likes" },
  exploration: { ro: "Explorare Hartă", en: "Map Exploration" },
  first100: { ro: "Primii 100 Verificați", en: "First 100 Verified" },
});

function buildVideoBoards(): readonly LeaderboardBoardDefinition[] {
  const boards: LeaderboardBoardDefinition[] = [];
  for (const platform of VIDEO_PLATFORMS) {
    const meta = PLATFORM_BOARD_META[platform];
    for (const metricKind of VIDEO_METRIC_KINDS) {
      const id = `${platform}_${metricKind}` as VideoBoardId;
      boards.push(
        Object.freeze({
          id,
          platform,
          metricKind,
          label: {
            ro: `${meta.drillDownShortLabel} · ${METRIC_LABELS[metricKind].ro}`,
            en: `${meta.drillDownShortLabel} · ${METRIC_LABELS[metricKind].en}`,
          },
          metricLabel: METRIC_LABELS[metricKind],
          supportedWindows: RANK_TIME_WINDOWS,
          isVideoBoard: true,
          creatorProRequired: meta.creatorProRequired,
        }),
      );
    }
  }
  return Object.freeze(boards);
}

/** The 10 video boards: 5 platforms (In-App, TikTok, IG Pro, YouTube, FB Pro) x 2 metrics (Views, Likes). */
export const TEN_VIDEO_BOARDS: readonly LeaderboardBoardDefinition[] = buildVideoBoards();

export const MAP_BOARDS: readonly LeaderboardBoardDefinition[] = Object.freeze([
  Object.freeze({
    id: "map_exploration" as const,
    platform: "map" as const,
    metricKind: "exploration" as const,
    label: { ro: "Explorare Hartă", en: "Bump Map Exploration" },
    metricLabel: METRIC_LABELS.exploration,
    supportedWindows: RANK_TIME_WINDOWS,
    isVideoBoard: false,
    creatorProRequired: false,
  }),
  Object.freeze({
    id: "map_first100" as const,
    platform: "map" as const,
    metricKind: "first100" as const,
    label: { ro: "Primii 100 Verificați", en: "First-100 Verified Explorers" },
    metricLabel: METRIC_LABELS.first100,
    supportedWindows: Object.freeze(["all"] as const),
    isVideoBoard: false,
    creatorProRequired: false,
  }),
]);

export const LEADERBOARD_BOARDS: readonly LeaderboardBoardDefinition[] = Object.freeze([
  ...TEN_VIDEO_BOARDS,
  ...MAP_BOARDS,
]);

const BOARD_BY_ID: Readonly<Record<LeaderboardBoardId, LeaderboardBoardDefinition>> = Object.freeze(
  Object.fromEntries(LEADERBOARD_BOARDS.map((board) => [board.id, board])) as Record<
    LeaderboardBoardId,
    LeaderboardBoardDefinition
  >,
);

export function getBoardDefinition(boardId: LeaderboardBoardId): LeaderboardBoardDefinition {
  return BOARD_BY_ID[boardId];
}

export function getVideoBoardId(platform: VideoPlatform, metricKind: VideoMetricKind): VideoBoardId {
  return `${platform}_${metricKind}` as VideoBoardId;
}

export function getBoardsForPlatform(platform: BoardPlatform): LeaderboardBoardDefinition[] {
  return LEADERBOARD_BOARDS.filter((board) => board.platform === platform);
}

/** Builds the canonical Upstash Redis ZSET key from architecture blueprint Section 8.C. */
export function getRedisLeaderboardKey(
  boardId: LeaderboardBoardId,
  timeWindow: RankTimeWindow = "all",
): string {
  if (boardId === "map_first100") return "lb:map:first100";
  if (boardId === "map_exploration") return `lb:map:exploration:${timeWindow}`;
  const board = getBoardDefinition(boardId);
  return `lb:video:${board.platform}:${board.metricKind}:${timeWindow}`;
}

export interface AccountEligibilityResult {
  readonly eligible: boolean;
  readonly requiresGuidedProSwitch: boolean;
  readonly reason: string | null;
}

/** Enforces 2026 Meta/TikTok/YouTube account-type constraints (no IG personal or FB personal/Pro-mode). */
export function validateCreatorAccountType(
  platform: VideoPlatform,
  accountType: ExternalAccountType,
): AccountEligibilityResult {
  if (platform === "instagram") {
    const eligible = accountType === "creator_pro" || accountType === "business";
    return {
      eligible,
      requiresGuidedProSwitch: !eligible,
      reason: eligible ? null : "instagram_requires_creator_pro_or_business",
    };
  }
  if (platform === "facebook") {
    const eligible = accountType === "page";
    return {
      eligible,
      requiresGuidedProSwitch: !eligible,
      reason: eligible ? null : "facebook_requires_creator_or_artist_page",
    };
  }
  return { eligible: true, requiresGuidedProSwitch: false, reason: null };
}

// ---------------------------------------------------------------- Badges & WCAG

export type PodiumMedal = "gold" | "silver" | "bronze";

export interface PodiumBadgeStyle {
  readonly medal: PodiumMedal;
  readonly backgroundColor: string;
  readonly inkColor: string;
}

/**
 * Gold (#F5C542), Silver (#A8B0BC), and Bronze (#CD853F) rank medals.
 * Always pairs with dark `#111827` ink (`>= 5.5:1` WCAG AA; never white ink on bronze/gold).
 */
export function getPodiumBadgeStyle(
  rank: number,
  mode: ThemeMode = DEFAULT_THEME_MODE,
): PodiumBadgeStyle | null {
  const tokens = getThemeTokens(mode);
  const darkInk = THEMES.light_plum.text.primary;
  if (rank === 1) return { medal: "gold", backgroundColor: tokens.accent.gold, inkColor: darkInk };
  if (rank === 2) return { medal: "silver", backgroundColor: tokens.accent.silver, inkColor: darkInk };
  if (rank === 3) return { medal: "bronze", backgroundColor: tokens.accent.bronze, inkColor: darkInk };
  return null;
}

export type RankBadgeKind = "publicitate" | "age_18_plus" | "first100" | "quarantined_review";

export interface RankEntryBadge {
  readonly kind: RankBadgeKind;
  readonly label: I18nText;
  readonly surfaceColor: string;
  readonly inkColor: string;
  readonly lawRef: string | null;
}

export interface LeaderboardEntrySummary {
  readonly id: string;
  readonly board_id: LeaderboardBoardId;
  readonly platform: BoardPlatform;
  readonly metric_kind: BoardMetricKind;
  readonly time_window: RankTimeWindow;
  readonly user_id: string | null;
  readonly creator_handle: string;
  readonly creator_initials: string;
  readonly avatar_color: string;
  readonly rank_position: number;
  readonly rank_delta: number;
  readonly metric_value: number;
  readonly created_epoch_sec: number;
  readonly score_ieee754: number;
  readonly explored_pct?: number | null;
  readonly polling_tier?: PollingTier;
  readonly is_sponsored: boolean;
  readonly is_alcohol_content: boolean;
  readonly is_age_restricted_18_plus: boolean;
  readonly is_first_100_verified: boolean;
  readonly fraud_status: FraudStatus;
  readonly is_demo_snapshot?: boolean;
}

export interface RankViewerContext {
  readonly userId: string | null;
  readonly isAdult18Plus: boolean;
  readonly isStaff?: boolean;
}

const PUBLICITATE_SURFACE_AMBER = "#FCD34D";
const FIRST100_SURFACE_SKY = "#38BDF8";

/** Builds upfront legal & verification badges (`#publicitate`, `18+`, `Primii 100`, calm quarantine). */
export function getEntryBadges(
  entry: Pick<
    LeaderboardEntrySummary,
    | "board_id"
    | "rank_position"
    | "is_sponsored"
    | "is_alcohol_content"
    | "is_age_restricted_18_plus"
    | "is_first_100_verified"
    | "fraud_status"
  >,
  mode: ThemeMode = DEFAULT_THEME_MODE,
): RankEntryBadge[] {
  const tokens = getThemeTokens(mode);
  const darkInk = THEMES.light_plum.text.primary;
  const oledDarkInk = THEMES.night_oled.bg.canvas;
  const badges: RankEntryBadge[] = [];

  if (entry.is_sponsored) {
    badges.push({
      kind: "publicitate",
      label: { ro: "#publicitate", en: "#publicitate" },
      surfaceColor: PUBLICITATE_SURFACE_AMBER,
      inkColor: darkInk,
      lawRef: "Legea 363/2007",
    });
  }

  if (entry.is_alcohol_content || entry.is_age_restricted_18_plus) {
    badges.push({
      kind: "age_18_plus",
      label: { ro: "18+", en: "18+" },
      surfaceColor: tokens.accent.coral,
      inkColor: THEMES.light_plum.bg.canvas,
      lawRef: "Legea 148/2000",
    });
  }

  if (
    entry.is_first_100_verified ||
    (entry.board_id === "map_first100" && entry.rank_position <= FIRST_100_CUTOFF_RANK)
  ) {
    badges.push({
      kind: "first100",
      label: { ro: "Primii 100", en: "First 100" },
      surfaceColor: FIRST100_SURFACE_SKY,
      inkColor: oledDarkInk,
      lawRef: null,
    });
  }

  if (entry.fraud_status === "QUARANTINED_REVIEW") {
    badges.push({
      kind: "quarantined_review",
      label: CALM_REVIEW_NOTICE,
      surfaceColor: tokens.bg.sunken,
      inkColor: tokens.text.secondary,
      lawRef: null,
    });
  }

  return badges;
}

/**
 * Mirrors the database RLS rule in TypeScript for offline/sandbox stores:
 * - `< 18` or unverified viewers never receive alcohol / 18+ rows (`Legea 148/2000`)
 * - `QUARANTINED_REVIEW` entries are hidden from public boards while shown calmly to the owner/staff
 */
export function filterVisibleEntriesForViewer<T extends LeaderboardEntrySummary>(
  entries: readonly T[],
  viewer: RankViewerContext,
): T[] {
  const isStaff = viewer.isStaff === true;
  return entries.filter((entry) => {
    const isRestricted = entry.is_alcohol_content || entry.is_age_restricted_18_plus;
    if (isRestricted && !viewer.isAdult18Plus && !isStaff) {
      return false;
    }
    if (entry.fraud_status === "REJECTED" && !isStaff) {
      return false;
    }
    if (entry.fraud_status === "QUARANTINED_REVIEW") {
      const isOwner = viewer.userId !== null && entry.user_id === viewer.userId;
      return isOwner || isStaff;
    }
    return true;
  });
}

export interface ViewerRankSummary {
  readonly rank: number;
  readonly topPercentile: number;
  readonly label: I18nText;
}

/** Computes the non-punitive sticky `"Locul tău · #412 · Top 18%"` footer summary. */
export function computeViewerRankSummary(
  rank: number,
  totalParticipants: number,
  locale?: Locale,
): ViewerRankSummary & { readonly formatted: string } {
  if (!Number.isInteger(rank) || rank < 1) {
    throw new RangeError("rank must be a positive integer");
  }
  if (!Number.isInteger(totalParticipants) || totalParticipants < rank) {
    throw new RangeError("totalParticipants must be an integer >= rank");
  }
  const topPercentile = Math.max(1, Math.min(100, Math.ceil((rank / totalParticipants) * 100)));
  const label: I18nText = {
    ro: `Locul tău · #${rank} · Top ${topPercentile}%`,
    en: `Your rank · #${rank} · Top ${topPercentile}%`,
  };
  return {
    rank,
    topPercentile,
    label,
    formatted: locale === "en" ? label.en : label.ro,
  };
}

/** Returns true immediately after rank 100 in Map Explorer drill-down to render the `#100` cutoff divider. */
export function isFirst100CutoffBoundary(
  entries: readonly Pick<LeaderboardEntrySummary, "rank_position">[],
  index: number,
): boolean {
  const current = entries[index];
  const next = entries[index + 1];
  if (!current || !next) return false;
  return current.rank_position <= FIRST_100_CUTOFF_RANK && next.rank_position > FIRST_100_CUTOFF_RANK;
}

export const CLASAMENT_COPY = Object.freeze({
  title: { ro: "Clasament", en: "Rankings" },
  subtitle: {
    ro: "Cei mai vizualizați creatori de la festival",
    en: "Most viewed creators at the festival",
  },
  offlineNotice: {
    ro: "Mod offline · Clasament salvat",
    en: "Offline · Saved ranks",
  },
  first100Divider: {
    ro: "PRIMII 100 VERIFICAȚI — #100",
    en: "FIRST 100 VERIFIED — #100",
  },
  pollingTierValues: POLLING_TIERS,
} as const);
