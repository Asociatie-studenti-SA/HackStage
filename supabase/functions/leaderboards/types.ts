/**
 * Tier 4 Clasament & Creator Sync data contracts matching docs/SPEC.md Section 9
 * and .agents/skills/04-gamified-leaderboards/SKILL.md.
 */

import type { AppRole, AuthContext, BackendAdapter, HandlerDependencies } from "../_shared/types.ts";

export type LeaderboardWindow = "Azi" | "Săptămâna" | "Total";
export type WindowKey = "today" | "week" | "all";

export type LeaderboardMetric = "Vizualizări" | "Aprecieri";
export type MetricKey = "views" | "likes";

export type VideoPlatformId = "in_app" | "tiktok" | "ig_pro" | "youtube" | "fb_pro";
export type BoardPlatformId = VideoPlatformId | "map_exploration" | "primii_100";

export type VideoBoardId =
  | "in_app_views"
  | "in_app_likes"
  | "tiktok_views"
  | "tiktok_likes"
  | "ig_pro_views"
  | "ig_pro_likes"
  | "youtube_views"
  | "youtube_likes"
  | "fb_pro_views"
  | "fb_pro_likes";

export type BoardId = VideoBoardId | "map_exploration" | "primii_100";

export type SyncPlatform = "youtube" | "tiktok" | "ig_pro" | "fb_pro";
export type CreatorAccountType =
  | "CREATOR"
  | "CREATOR_PRO"
  | "BUSINESS"
  | "PAGE"
  | "PERSONAL"
  | "PROFESSIONAL_MODE";

export type FraudStatus = "VERIFIED" | "QUARANTINED_REVIEW" | "REJECTED";
export type PollTier = "HOT" | "WARM" | "COLD";
export type ViewerAgeTier = "18_PLUS_VERIFIED" | "MINOR_OR_UNVERIFIED";
export type BoardApiMode = "LIVE" | "LIVE_YOUTUBE_V3" | "LIVE_DEMO_SNAPSHOT" | "CREATOR_PRO_SNAPSHOT";

export interface PlatformMeta {
  readonly platform: BoardPlatformId;
  readonly label: string;
  readonly overview_label: string;
  readonly badge_color: string;
  readonly requires_creator_pro: boolean;
  readonly api_mode: BoardApiMode;
}

export interface BoardCatalogEntry {
  readonly board_id: BoardId;
  readonly board_type: "video" | "map";
  readonly platform: BoardPlatformId;
  readonly platform_label: string;
  readonly metric: LeaderboardMetric | "Explorare %";
  readonly metric_key: MetricKey | "exploration";
  readonly label: string;
  readonly redis_key_prefix: string;
}

export interface SnapshotWindowStats {
  views_today: number;
  views_week: number;
  views_total: number;
  likes_today: number;
  likes_week: number;
  likes_total: number;
}

export interface LeaderboardSnapshotRecord {
  id: string;
  user_id: string;
  video_id: string | null;
  external_video_id: string | null;
  platform: VideoPlatformId;
  handle: string;
  display_name: string;
  initials: string;
  avatar_color: string;
  thumbnail_url: string;
  caption: string;
  hashtags: string[];
  stage_label: string;
  is_sponsored: boolean;
  campaign_id: string | null;
  is_18_plus_alcohol: boolean;
  fraud_status: FraudStatus;
  tmk_pdqf_hash: string | null;
  pdq_thumbnail_hash: string | null;
  created_at: string;
  stats: SnapshotWindowStats;
}

export interface MapExplorerRecord {
  user_id: string;
  handle: string;
  display_name: string;
  initials: string;
  avatar_color: string;
  explored_pct_today: number;
  explored_pct_week: number;
  explored_pct_total: number;
  is_first_100: boolean;
  finisher_rank: number | null;
  claimed_at: string | null;
  created_at: string;
}

export interface CreatorExternalAccountRecord {
  id: string;
  user_id: string;
  ticket_id: string;
  platform: SyncPlatform;
  handle: string;
  account_type: CreatorAccountType;
  external_channel_id: string | null;
  followers_count: number;
  poll_tier: PollTier;
  poll_interval_minutes: 10 | 30 | 240;
  verification_status: "VERIFIED" | "BLOCKED_PERSONAL";
  last_synced_at: string;
  next_poll_at: string;
}

export interface ClipFraudReviewRecord {
  id: string;
  user_id: string;
  snapshot_id: string;
  platform: SyncPlatform;
  handle: string;
  external_video_id: string | null;
  status: FraudStatus;
  failed_layers: AntiFraudLayerName[];
  reasons: string[];
  likes_count: number | null;
  views_count: number | null;
  like_view_ratio: number | null;
  z_score: number | null;
  tmk_pdqf_hash: string | null;
  created_at: string;
}

export interface LeaderboardEntry {
  id: string;
  rank: number;
  medal_color: string | null;
  medal_ink: string | null;
  user_id: string;
  video_id: string | null;
  external_video_id: string | null;
  handle: string;
  display_name: string;
  initials: string;
  avatar_color: string;
  platform: BoardPlatformId;
  metric_value: number;
  formatted_metric: string;
  views_count: number;
  likes_count: number;
  explored_pct: number | null;
  score: number;
  poll_tier: PollTier;
  poll_interval_minutes: 10 | 30 | 240;
  thumbnail_url: string | null;
  thumbnail_aspect_ratio: "9:16" | null;
  thumbnail_size_pt: { width: 27; height: 48 } | null;
  recycling_key: string;
  caption: string;
  hashtags: string[];
  stage_label: string;
  is_sponsored: boolean;
  disclosure_badge: "#publicitate" | null;
  disclosure_badge_colors: { bg: "#FCD34D"; text: "#111827" } | null;
  is_18_plus_alcohol: boolean;
  fraud_status: FraudStatus;
  status_badge_ro: string | null;
  status_badge_en: string | null;
  is_first_100: boolean;
  finisher_rank: number | null;
  created_at: string;
}

export interface OverviewTop3Item {
  rank: 1 | 2 | 3;
  medal_color: string;
  medal_ink: "#111827";
  user_id: string;
  handle: string;
  initials: string;
  metric_value: number;
  formatted_metric: string;
  score: number;
  is_sponsored: boolean;
  disclosure_badge: "#publicitate" | null;
  is_18_plus_alcohol: boolean;
}

export interface OverviewPlatformCard {
  platform: BoardPlatformId;
  platform_label: string;
  badge_color: string;
  card_bg: "#4A2552";
  requires_creator_pro: boolean;
  subtitle: string;
  api_mode: BoardApiMode;
  top3: OverviewTop3Item[];
}

export interface ViewerRankSummary {
  user_id: string;
  ranked: boolean;
  rank: number | null;
  total_participants: number;
  top_percent: number | null;
  metric_value: number;
  formatted_metric: string;
  label_ro: string;
  label_en: string;
  cta_label_ro: string | null;
  cta_label_en: string | null;
  is_first_100: boolean;
  fraud_status: FraudStatus | null;
  status_badge_ro: string | null;
  status_badge_en: string | null;
}

export interface Primii100Summary {
  badge_label: "Primii 100 Verificați";
  badge_color: "#38BDF8";
  badge_ink: "#090B0E";
  cutoff_rank: 100;
  total_claimed: number;
  max_slots: 100;
  items: LeaderboardEntry[];
}

export interface LeaderboardsQuery {
  boardId: BoardId;
  platform: BoardPlatformId;
  window: LeaderboardWindow;
  windowKey: WindowKey;
  metric: LeaderboardMetric;
  metricKey: MetricKey;
  limit: number;
  offset: number;
  includeQuarantined: boolean;
  overviewMode: boolean;
}

export interface LeaderboardsResponse {
  board_id: BoardId;
  board_type: "video" | "map";
  platform: BoardPlatformId;
  platform_label: string;
  window: LeaderboardWindow;
  window_key: WindowKey;
  metric: LeaderboardMetric;
  metric_key: MetricKey;
  redis_key: string;
  subtitle: string;
  api_mode: BoardApiMode;
  is_offline_sandbox: boolean;
  viewer_age_tier: ViewerAgeTier;
  alcohol_excluded: boolean;
  total_entries: number;
  first_100_cutoff_rank: 100;
  available_boards: BoardCatalogEntry[];
  overview_cards: OverviewPlatformCard[];
  items: LeaderboardEntry[];
  primii_100: Primii100Summary;
  viewer_rank: ViewerRankSummary | null;
  quarantined_entries: LeaderboardEntry[];
  generated_at: string;
}

export type AntiFraudLayerName =
  | "ticket_ownership"
  | "festival_window"
  | "caption_hashtag"
  | "export_lineage"
  | "anomaly_check";

export interface AntiFraudLayerResult {
  layer: AntiFraudLayerName;
  passed: boolean;
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface AntiFraudReport {
  passed: boolean;
  status: FraudStatus;
  status_label: {
    ro: string;
    en: string;
  };
  shaming: false;
  failed_layers: AntiFraudLayerName[];
  layers: Record<AntiFraudLayerName, AntiFraudLayerResult>;
}

export interface CreatorSyncInput {
  platform: SyncPlatform;
  handle: string;
  account_type?: CreatorAccountType;
  external_video_id?: string;
  video_id?: string;
  caption?: string;
  hashtags?: string[];
  published_at?: string;
  views_count?: number;
  likes_count?: number;
  z_score?: number;
  tmk_pdqf_hash?: string | null;
  pdq_thumbnail_hash?: string | null;
  has_watermark?: boolean;
  venue_attested?: boolean;
  campaign_id?: string | null;
  is_sponsored?: boolean;
  is_18_plus_alcohol?: boolean;
  thumbnail_url?: string;
  stage_label?: string;
  prize_eligible?: boolean;
}

export interface MilestoneNotificationPayload {
  id: string;
  user_id: string;
  category: "leaderboard";
  required_tier: 4;
  deep_link_path: "/(tabs)/ranks";
  title_i18n: { ro: string; en: string };
  body_i18n: { ro: string; en: string };
  rank: number;
  platform: VideoPlatformId;
  created_at: string;
}

export interface CreatorSyncResponse {
  ok: true;
  synced: true;
  sync_scope: "account" | "clip";
  sync_mode: "sandbox" | "live_youtube_v3" | "supabase";
  platform: SyncPlatform;
  handle: string;
  account: CreatorExternalAccountRecord;
  fraud_status: FraudStatus;
  poll_tier: PollTier;
  polling_tier: "hot" | "warm" | "cold";
  poll_interval_minutes: 10 | 30 | 240;
  requires_creator_pro_guide: false;
  anti_fraud: AntiFraudReport;
  snapshot: LeaderboardEntry | null;
  review_record: ClipFraudReviewRecord | null;
  leaderboard_ranks: {
    today: number | null;
    week: number | null;
    all: number | null;
  } | null;
  milestone_notification: MilestoneNotificationPayload | null;
  synced_at: string;
}

export interface ViewerIdentityContext {
  userId: string | null;
  appRole: AppRole;
  isAdult18Plus: boolean;
  ageTier: ViewerAgeTier;
  ticketId: string | null;
}

export interface RanksRuntimeOverrides {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

export interface RanksBackendAdapter {
  readonly mode: "sandbox" | "supabase";
  resolveViewer(request: Request, options: { required: boolean }): Promise<ViewerIdentityContext>;
  getLeaderboards(params: {
    viewer: ViewerIdentityContext;
    query: LeaderboardsQuery;
    runtime?: RanksRuntimeOverrides;
  }): Promise<LeaderboardsResponse>;
  syncCreator(params: {
    viewer: ViewerIdentityContext;
    input: CreatorSyncInput;
    runtime?: RanksRuntimeOverrides;
  }): Promise<CreatorSyncResponse>;
}

export interface RanksHandlerDependencies extends HandlerDependencies {
  ranksAdapter?: RanksBackendAdapter;
  adapter?: BackendAdapter;
}

export interface AuthResolveResult extends AuthContext {
  isAdult18Plus?: boolean;
  ageTier?: ViewerAgeTier;
  ticketId?: string | null;
}
