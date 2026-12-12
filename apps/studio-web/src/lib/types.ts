export const APP_ROLES = ["attendee", "artist_manager", "wbt_ops", "admin"] as const;
export type AppRole = (typeof APP_ROLES)[number];

export const ALLOWED_STUDIO_ROLES = ["artist_manager", "wbt_ops", "admin"] as const;
export type StudioRole = (typeof ALLOWED_STUDIO_ROLES)[number];

export const AUDIO_TIERS = ["TIER_A_GLOBAL", "TIER_A_BRAND_AD", "TIER_B_ORGANIC"] as const;
export type AudioTier = (typeof AUDIO_TIERS)[number];

export const VIDEO_STATUSES = [
  "PROCESSING",
  "READY",
  "RETAKE_REQUIRED",
  "BLOCKED_SAFETY",
  "ARCHIVED",
] as const;
export type VideoStatus = (typeof VIDEO_STATUSES)[number];

export const EDIT_JOB_STATUSES = [
  "PROCESSING",
  "READY",
  "RETAKE_REQUIRED",
  "BLOCKED_SAFETY",
] as const;
export type EditJobStatus = (typeof EDIT_JOB_STATUSES)[number];

export const SWIPE_STATUSES = [
  "PENDING",
  "APPROVED_ARTIST_QUEUE",
  "RECUT_REQUESTED",
  "ARCHIVED",
] as const;
export type SwipeStatus = (typeof SWIPE_STATUSES)[number];

export const SWIPE_DIRECTIONS = ["right", "up", "left"] as const;
export type SwipeDirection = (typeof SWIPE_DIRECTIONS)[number];

export const TEMPLATE_CATEGORIES = [
  "prietenie",
  "dans",
  "mancare",
  "noapte",
  "general",
] as const;
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

export const PREVIEW_CARD_THEMES = ["plum", "navy"] as const;
export type PreviewCardTheme = (typeof PREVIEW_CARD_THEMES)[number];

export const CUT_SOURCES = ["user", "broll"] as const;
export type CutSource = (typeof CUT_SOURCES)[number];

export const WORKER_MODES = ["live", "sandbox"] as const;
export type WorkerMode = (typeof WORKER_MODES)[number];

export const LOCALES = ["ro", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export interface I18nText {
  readonly ro: string;
  readonly en: string;
}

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
  disclosureHashtags: ["#publicitate", "#ad"] as readonly string[],
});

export const ENABLED_TIERS: readonly number[] = Object.freeze([1, 2, 3, 4, 5, 6]);

export interface StudioVideoClip {
  readonly id: string;
  readonly user_id: string;
  readonly author_display_name: string;
  readonly author_handle: string;
  readonly author_initials: string;
  readonly author_avatar_color: string;
  readonly artist_id: string | null;
  readonly artist_name: string;
  readonly template_id: string | null;
  readonly trend_id: string;
  readonly raw_storage_path: string;
  readonly r2_mp4_url: string;
  readonly caption: string;
  readonly hashtags: readonly string[];
  readonly audio_tier: AudioTier;
  readonly audio_label: string;
  readonly likes_count: number;
  readonly comments_count: number;
  readonly saves_count: number;
  readonly shares_count: number;
  readonly views_count: number;
  readonly is_public: boolean;
  readonly status?: VideoStatus;
  readonly usability_score: number;
  readonly pr_safety_flag: boolean;
  readonly artist_pool_opt_in: boolean;
  readonly swipe_status: SwipeStatus;
  readonly campaign_id: string | null;
  readonly created_at: string;
  readonly duration_sec?: number;
  readonly real_footage_ratio?: number;
  readonly broll_ratio?: number;
  readonly fan_credit_handle?: string | null;
  readonly approved_at?: string | null;
  readonly approved_by_role?: StudioRole | null;
  readonly recut_target_trend_id?: string | null;
  readonly recut_job_id?: string | null;
  readonly last_edit_response?: EditVideoResponse | null;
}

export interface StudioTemplateOption {
  readonly id: string;
  readonly trend_id: string;
  readonly trend_rank: number;
  readonly category: TemplateCategory;
  readonly title_i18n: I18nText;
  readonly theme_i18n: I18nText;
  readonly target_age_range: string;
  readonly duration_sec: number;
  readonly preview_card_theme: PreviewCardTheme;
  readonly usage_count: number;
}

export interface PreviewWindow {
  readonly start_sec: number;
  readonly end_sec: number;
}

export interface SidecarJson {
  readonly caption: string;
  readonly hashtags: readonly string[];
  readonly burn_into_video: false;
  readonly disclosure_locked: boolean;
}

export interface RenderCut {
  readonly start_sec: number;
  readonly end_sec: number;
  readonly source: CutSource;
  readonly beat_offset_ms: number;
}

export interface RenderPlan {
  readonly real_footage_ratio: number;
  readonly broll_ratio: number;
  readonly safe_box: "823x960";
  readonly lufs_target: -14;
  readonly cuts: readonly RenderCut[];
}

export interface EditVideoResponse {
  readonly job_id: string;
  readonly status: EditJobStatus;
  readonly r2_mp4_url: string;
  readonly preview_3s_window: PreviewWindow;
  readonly usability_score: number;
  readonly pr_safety_flag: boolean;
  readonly audio_tier: AudioTier;
  readonly sidecar_json: SidecarJson;
  readonly render_plan: RenderPlan;
  readonly latency_ms: number;
}

export interface RecutVibeRequest {
  readonly raw_storage_path: string;
  readonly target_trend_id: string;
  readonly campaign_id?: string | null;
}

export interface ApkReleaseMeta {
  readonly version: string;
  readonly profile: "preview";
  readonly runtimeVersion: string;
  readonly sdkVersion: string;
  readonly sizeMb: string;
  readonly downloadUrl: string;
  readonly sha256Placeholder: string;
  readonly builtAt: string;
}

export interface DemoFlowStep {
  readonly stepNumber: number;
  readonly id: string;
  readonly routeLabel: string;
  readonly title: I18nText;
  readonly subtitle: I18nText;
  readonly highlights: ReadonlyArray<I18nText>;
  readonly surfaceTheme: "feed_plum" | "editorial_light" | "plum_hero";
  readonly slaTag: I18nText;
}
