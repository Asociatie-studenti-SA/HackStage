/**
 * Tier 1 data contracts (docs/SPEC.md Sections 3.3, 4 and 5).
 * Column and field names mirror the Postgres schema and HTTP payloads exactly.
 */

import type { I18nText, Locale } from "../i18n/index.ts";
import type { ThemeMode } from "../theme/tokens.ts";

export const TICKET_TIERS = ["GA", "PROMENADE", "VIP", "BACKSTAGE"] as const;
export type TicketTier = (typeof TICKET_TIERS)[number];

export const AGE_TIERS = ["18_PLUS_VERIFIED", "MINOR_OR_UNVERIFIED"] as const;
export type AgeTier = (typeof AGE_TIERS)[number];

export const APP_ROLES = ["attendee", "artist_manager", "wbt_ops", "admin"] as const;
export type AppRole = (typeof APP_ROLES)[number];

export const NOTIFICATION_CATEGORIES = ["stage", "collab", "food", "leaderboard", "video", "safety"] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const TEMPLATE_CATEGORIES = ["prietenie", "dans", "mancare", "noapte", "general"] as const;
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

/** `?category=` values accepted by `GET /functions/v1/templates` (Page 9 filter pills). */
export const TEMPLATE_FILTERS = ["toate", "prietenie", "dans", "mancare", "noapte"] as const;
export type TemplateFilter = (typeof TEMPLATE_FILTERS)[number];

export const PREVIEW_CARD_THEMES = ["plum", "navy"] as const;
export type PreviewCardTheme = (typeof PREVIEW_CARD_THEMES)[number];

export const AUDIO_TIERS = ["TIER_A_GLOBAL", "TIER_A_BRAND_AD", "TIER_B_ORGANIC"] as const;
export type AudioTier = (typeof AUDIO_TIERS)[number];

export const VIDEO_STATUSES = ["PROCESSING", "READY", "RETAKE_REQUIRED", "BLOCKED_SAFETY", "ARCHIVED"] as const;
export type VideoStatus = (typeof VIDEO_STATUSES)[number];

/** Statuses an AI Worker edit job can report (`ARCHIVED` is a later lifecycle state). */
export const EDIT_JOB_STATUSES = ["PROCESSING", "READY", "RETAKE_REQUIRED", "BLOCKED_SAFETY"] as const;
export type EditJobStatus = (typeof EDIT_JOB_STATUSES)[number];

export const SWIPE_STATUSES = ["PENDING", "APPROVED_ARTIST_QUEUE", "RECUT_REQUESTED", "ARCHIVED"] as const;
export type SwipeStatus = (typeof SWIPE_STATUSES)[number];

export const ENGAGE_ACTIONS = ["like", "unlike", "save", "unsave", "share", "comment"] as const;
export type EngageAction = (typeof ENGAGE_ACTIONS)[number];

export const FOLLOW_ACTIONS = ["follow", "unfollow"] as const;
export type FollowAction = (typeof FOLLOW_ACTIONS)[number];

export const LINK_TICKET_ERRORS = ["PARENTAL_CONSENT_REQUIRED", "TICKET_NOT_FOUND", "TICKET_NOT_VALID"] as const;
export type LinkTicketErrorCode = (typeof LINK_TICKET_ERRORS)[number];

export const WORKER_MODES = ["live", "sandbox"] as const;
export type WorkerMode = (typeof WORKER_MODES)[number];

export const CUT_SOURCES = ["user", "broll"] as const;
export type CutSource = (typeof CUT_SOURCES)[number];

export const TIKTOK_PRIVACY_LEVELS = [
  "PUBLIC_TO_EVERYONE",
  "MUTUAL_FOLLOW_FRIENDS",
  "FOLLOWER_OF_CREATOR",
  "SELF_ONLY",
] as const;
export type TikTokPrivacyLevel = (typeof TIKTOK_PRIVACY_LEVELS)[number];

/** Locked numeric invariants from docs/SPEC.md Section 3.3. */
export const CONTENT_LIMITS = Object.freeze({
  maxHashtags: 5,
  maxBrollRatio: 0.3,
  minRealFootageRatio: 0.6,
  maxRealFootageRatio: 0.8,
  safeBox: "823x960",
  lufsTarget: -14,
  previewLoopSec: 3,
  maxFlashHz: 2.5,
  maxGentleGlowHz: 0.5,
  parentalConsentAge: 16,
  disclosureHashtags: ["#publicitate", "#ad"],
} as const);

// ---------------------------------------------------------------- Auth & rows

export interface TicketJwtClaims {
  ticket_id: string | null;
  ticket_tier: TicketTier | null;
  is_adult_18_plus: boolean;
  age_tier: AgeTier;
  parental_consent_ok: boolean;
  app_role: AppRole;
}

export interface Profile {
  user_id: string;
  display_name: string;
  handle: string;
  avatar_url: string | null;
  initials: string;
  avatar_color: string;
  updated_at: string;
}

export interface UserSettings {
  user_id: string;
  notif_stages_concerts: boolean;
  notif_brand_collabs: boolean;
  notif_food_offers: boolean;
  locale: Locale;
  share_location_on_map: boolean;
  is_public_account: boolean;
  theme_mode: ThemeMode;
  expo_push_token: string | null;
  updated_at: string;
}

export interface AppNotification {
  id: string;
  user_id: string;
  category: NotificationCategory;
  title_i18n: I18nText;
  body_i18n: I18nText;
  icon_type: string;
  accent_token: string;
  deep_link_path: string;
  required_tier: number;
  is_read: boolean;
  created_at: string;
}

export interface VideoTemplate {
  id: string;
  trend_id: string;
  trend_rank: number;
  category: TemplateCategory;
  title_i18n: I18nText;
  target_age_range: string;
  theme_i18n: I18nText;
  duration_sec: number;
  preview_video_url: string;
  preview_card_theme: PreviewCardTheme;
  usage_count: number;
  recipe_yaml: Record<string, unknown>;
  is_active: boolean;
  updated_at: string;
}

export interface TrendPlaybook {
  id: string;
  playbook_version: string;
  markdown_body: string;
  candidates_scanned: number;
  clusters_selected: number;
  created_at: string;
}

export interface Video {
  id: string;
  organizer_tenant_id: string;
  user_id: string;
  template_id: string | null;
  performance_id: string | null;
  matched_isrc: string | null;
  play_offset_ms: number;
  audio_tier: AudioTier;
  audio_label: string;
  artist_id: string | null;
  caption: string;
  hashtags: string[];
  raw_storage_path: string;
  r2_mp4_url: string;
  likes_count: number;
  comments_count: number;
  saves_count: number;
  shares_count: number;
  views_count: number;
  is_public: boolean;
  status: VideoStatus;
  trend_id: string;
  usability_score: number;
  pr_safety_flag: boolean;
  perceptual_hash: string | null;
  sidecar_json: Record<string, unknown>;
  artist_pool_opt_in: boolean;
  swipe_status: SwipeStatus;
  campaign_id: string | null;
  created_at: string;
}

// ------------------------------------------------------- Edge Function payloads

export interface FeedVideo {
  id: string;
  user_id: string;
  author_handle: string;
  author_initials: string;
  author_avatar_color: string;
  template_id: string | null;
  trend_id: string;
  r2_mp4_url: string;
  caption: string;
  hashtags: string[];
  audio_label: string;
  audio_tier: AudioTier;
  likes_count: number;
  comments_count: number;
  saves_count: number;
  shares_count: number;
  views_count: number;
  viewer_liked: boolean;
  viewer_saved: boolean;
  viewer_following: boolean;
  is_public: boolean;
  artist_pool_opt_in: boolean;
  usability_score: number;
  pr_safety_flag: boolean;
  swipe_status: SwipeStatus;
  created_at: string;
}

export interface FeedResponse {
  items: FeedVideo[];
  next_cursor: string | null;
}

export interface TemplatesResponse {
  items: VideoTemplate[];
  playbook_version: string;
}

export interface EngageRequest {
  action: EngageAction;
  comment_text?: string;
  video_id?: string;
}

export interface EngageResponse {
  video_id: string;
  likes_count: number;
  comments_count: number;
  saves_count: number;
  shares_count: number;
  viewer_liked: boolean;
  viewer_saved: boolean;
}

export interface FollowRequest {
  action: FollowAction;
}

export interface FollowResponse {
  target_user_id: string;
  following: boolean;
}

export type UserSettingsPatch = Partial<
  Pick<
    UserSettings,
    | "notif_stages_concerts"
    | "notif_brand_collabs"
    | "notif_food_offers"
    | "locale"
    | "share_location_on_map"
    | "is_public_account"
    | "theme_mode"
    | "expo_push_token"
  >
>;

export interface UserSettingsResponse {
  settings: UserSettings;
}

export interface MarkNotificationsReadRequest {
  notification_ids?: string[];
  all?: boolean;
}

export interface MarkNotificationsReadResponse {
  updated_count: number;
}

export interface DeleteAccountResponse {
  deleted: true;
  deleted_at: string;
}

export interface LinkTicketRequest {
  ticket_code: string;
  /** `YYYY-MM-DD` */
  dob: string;
  parental_consent_token?: string;
}

export interface LinkTicketResponse {
  linked: true;
  claims: TicketJwtClaims;
}

export interface LinkTicketErrorResponse {
  error: LinkTicketErrorCode;
}

// ------------------------------------------------------------ AI Worker API

export interface WorkerHealthResponse {
  ok: true;
  service: "stagebuddy-ai-worker";
  mode: WorkerMode;
}

export interface RunAgent1Request {
  regions?: string[];
  max_candidates?: number;
  dry_run?: boolean;
}

export interface RunAgent1Response {
  playbook_version: string;
  playbook_markdown: string;
  templates: VideoTemplate[];
  candidates_scanned: number;
  clusters_selected: number;
}

export interface EditVideoRequest {
  raw_storage_path: string;
  template_id: string;
  trend_id: string;
  campaign_id: string | null;
  audio_tier: AudioTier;
  luma_samples?: number[];
  sharpness_var?: number;
  mic_clip_ratio?: number;
  mock_safety_flag?: boolean;
}

export interface PreviewWindow {
  start_sec: number;
  end_sec: number;
}

export interface SidecarJson {
  caption: string;
  hashtags: string[];
  burn_into_video: false;
  disclosure_locked: boolean;
}

export interface RenderCut {
  start_sec: number;
  end_sec: number;
  source: CutSource;
  beat_offset_ms: number;
}

export interface RenderPlan {
  real_footage_ratio: number;
  broll_ratio: number;
  safe_box: "823x960";
  lufs_target: -14;
  cuts: RenderCut[];
}

export interface EditVideoResponse {
  job_id: string;
  status: EditJobStatus;
  r2_mp4_url: string;
  preview_3s_window: PreviewWindow;
  usability_score: number;
  pr_safety_flag: boolean;
  audio_tier: AudioTier;
  sidecar_json: SidecarJson;
  render_plan: RenderPlan;
  latency_ms: number;
}

export interface RecutVibeRequest {
  raw_storage_path: string;
  target_trend_id: string;
  campaign_id?: string | null;
}

// ------------------------------------------------- TikTok export (Page 8-9)

/** Export sheet state. TikTok rules: no pre-selected privacy, every toggle starts unchecked. */
export interface TikTokExportSettings {
  privacy_level: TikTokPrivacyLevel | null;
  allow_comment: boolean;
  allow_duet: boolean;
  allow_stitch: boolean;
  brand_content_toggle: boolean;
}

export function createTikTokExportDefaults(): TikTokExportSettings {
  return {
    privacy_level: null,
    allow_comment: false,
    allow_duet: false,
    allow_stitch: false,
    brand_content_toggle: false,
  };
}
