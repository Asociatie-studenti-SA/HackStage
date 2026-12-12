export type Locale = "ro" | "en";
export type ThemeMode = "light_plum" | "night_oled" | "sunlight_hbm";

export const TIME_WINDOWS = ["today", "week", "all"] as const;
export type TimeWindow = (typeof TIME_WINDOWS)[number];

export const OVERVIEW_PLATFORM_IDS = [
  "instagram",
  "tiktok",
  "youtube",
  "in_app",
  "facebook",
  "map_explorers",
] as const;
export type OverviewPlatformId = (typeof OVERVIEW_PLATFORM_IDS)[number];

export const VIDEO_BOARD_PLATFORMS = [
  "in_app",
  "tiktok",
  "ig_pro",
  "youtube",
  "fb_pro",
] as const;
export type VideoBoardPlatform = (typeof VIDEO_BOARD_PLATFORMS)[number];

export const VIDEO_BOARD_METRICS = ["views", "likes"] as const;
export type VideoBoardMetric = (typeof VIDEO_BOARD_METRICS)[number];

export const DRILL_DOWN_GROUPS = ["top_clips", "map_explorer"] as const;
export type DrillDownGroup = (typeof DRILL_DOWN_GROUPS)[number];

export const MAP_BOARD_METRICS = ["exploration_pct", "first_100"] as const;
export type MapBoardMetric = (typeof MAP_BOARD_METRICS)[number];

export const ALL_BOARD_IDS = [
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
  "map_exploration",
  "map_first_100",
] as const;
export type LeaderboardBoardId = (typeof ALL_BOARD_IDS)[number];

export type PollingTier = "hot" | "warm" | "cold";
export type ModerationStatus = "VERIFIED" | "QUARANTINED_REVIEW";
export type BoardSourceMode = "live" | "demo_snapshot" | "offline_snapshot";
export type AudioTier = "TIER_A_GLOBAL" | "TIER_A_BRAND_AD" | "TIER_B_ORGANIC";
export type AgeTier = "18_PLUS_VERIFIED" | "MINOR_OR_UNVERIFIED";

export interface TicketViewerClaims {
  readonly ticket_id: string | null;
  readonly is_adult_18_plus: boolean;
  readonly age_tier: AgeTier;
}

export interface LeaderboardEntry {
  readonly id: string;
  readonly board_id: LeaderboardBoardId;
  readonly window: TimeWindow;
  readonly user_id: string;
  readonly handle: string;
  readonly display_name: string;
  readonly initials: string;
  readonly rank: number;
  readonly previous_rank: number;
  readonly metric_value: number;
  readonly likes_count: number;
  readonly views_count: number;
  readonly created_epoch_sec: number;
  readonly score: number;
  readonly thumbnail_url: string;
  readonly video_id: string | null;
  readonly stage_or_zone: string;
  readonly audio_tier: AudioTier;
  readonly campaign_id: string | null;
  readonly is_sponsored: boolean;
  readonly has_publicitate_disclosure: boolean;
  readonly is_alcohol_18_plus: boolean;
  readonly first_100_rank: number | null;
  readonly explored_pct: number | null;
  readonly moderation_status: ModerationStatus;
  readonly requires_creator_pro_guide: boolean;
  readonly polling_tier: PollingTier;
}

export interface PlatformOverviewCardData {
  readonly platform_id: OverviewPlatformId;
  readonly default_board_id: LeaderboardBoardId;
  readonly window: TimeWindow;
  readonly title_i18n: { readonly ro: string; readonly en: string };
  readonly subtitle_i18n: { readonly ro: string; readonly en: string };
  readonly source_mode: BoardSourceMode;
  readonly requires_creator_pro: boolean;
  readonly top_three: readonly LeaderboardEntry[];
}

export interface ViewerRankSummary {
  readonly user_id: string;
  readonly handle: string;
  readonly rank: number | null;
  readonly total_participants: number;
  readonly top_percent: number;
  readonly metric_value: number;
  readonly is_top_three: boolean;
  readonly moderation_status: ModerationStatus;
  readonly video_id: string | null;
}

export type DrillDownListItem =
  | {
      readonly kind: "podium";
      readonly id: string;
      readonly entries: readonly LeaderboardEntry[];
    }
  | {
      readonly kind: "entry";
      readonly id: string;
      readonly entry: LeaderboardEntry;
    }
  | {
      readonly kind: "cutoff_divider";
      readonly id: string;
      readonly cutoff_rank: number;
    };

export interface BoardSnapshotResponse {
  readonly board_id: LeaderboardBoardId;
  readonly window: TimeWindow;
  readonly source_mode: BoardSourceMode;
  readonly reset_countdown_sec: number;
  readonly total_participants: number;
  readonly entries: readonly LeaderboardEntry[];
  readonly viewer_summary: ViewerRankSummary | null;
  readonly synced_at: string;
}

export interface OverviewSnapshotResponse {
  readonly window: TimeWindow;
  readonly source_mode: BoardSourceMode;
  readonly cards: readonly PlatformOverviewCardData[];
  readonly synced_at: string;
}

export interface CreatorSyncRequest {
  readonly platform: VideoBoardPlatform;
  readonly external_handle: string;
  readonly account_kind: "personal" | "creator_pro" | "business_page";
}

export interface CreatorSyncResponse {
  readonly ok: boolean;
  readonly platform: VideoBoardPlatform;
  readonly polling_tier: PollingTier;
  readonly requires_creator_pro_guide: boolean;
  readonly synced_at: string;
}
