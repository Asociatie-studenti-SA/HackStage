export type Locale = "ro" | "en";
export type ThemeMode = "light_plum" | "night_oled" | "sunlight_hbm";

export type AudioTier = "TIER_A_GLOBAL" | "TIER_A_BRAND_AD" | "TIER_B_ORGANIC";
export type VideoStatus =
  | "PROCESSING"
  | "READY"
  | "RETAKE_REQUIRED"
  | "BLOCKED_SAFETY"
  | "ARCHIVED";
export type SwipeStatus =
  | "PENDING"
  | "APPROVED_ARTIST_QUEUE"
  | "RECUT_REQUESTED"
  | "ARCHIVED";

export type TemplateCategoryFilter =
  | "toate"
  | "prietenie"
  | "dans"
  | "mancare"
  | "noapte";

export type VideoTemplateCategory =
  | "prietenie"
  | "dans"
  | "mancare"
  | "noapte"
  | "general";

export type AcasaSegment = "feed" | "create";

export interface LocalizedText {
  readonly ro: string;
  readonly en: string;
}

export interface TicketJwtClaims {
  readonly ticket_id: string | null;
  readonly ticket_tier: "GA" | "PROMENADE" | "VIP" | "BACKSTAGE" | null;
  readonly is_adult_18_plus: boolean;
  readonly age_tier: "18_PLUS_VERIFIED" | "MINOR_OR_UNVERIFIED";
  readonly parental_consent_ok: boolean;
  readonly app_role: "attendee" | "artist_manager" | "wbt_ops" | "admin";
}

export interface UserSettingsSubset {
  readonly locale: Locale;
  readonly theme_mode: ThemeMode;
  readonly is_public_account: boolean;
}

export interface FeedVideo {
  readonly id: string;
  readonly user_id: string;
  readonly author_handle: string;
  readonly author_initials: string;
  readonly author_avatar_color: string;
  readonly template_id: string | null;
  readonly trend_id: string;
  readonly r2_mp4_url: string;
  readonly caption: string;
  readonly hashtags: readonly string[];
  readonly audio_label: string;
  readonly audio_tier: AudioTier;
  readonly likes_count: number;
  readonly comments_count: number;
  readonly saves_count: number;
  readonly shares_count: number;
  readonly views_count: number;
  readonly viewer_liked: boolean;
  readonly viewer_saved: boolean;
  readonly viewer_following: boolean;
  readonly is_public: boolean;
  readonly artist_pool_opt_in: boolean;
  readonly usability_score: number;
  readonly pr_safety_flag: boolean;
  readonly swipe_status: SwipeStatus;
  readonly created_at: string;
}

export interface VideoCommentItem {
  readonly id: string;
  readonly video_id: string;
  readonly user_id: string;
  readonly author_handle: string;
  readonly author_initials: string;
  readonly body: string;
  readonly created_at: string;
}

export interface VideoTemplate {
  readonly id: string;
  readonly trend_id: string;
  readonly trend_rank: number;
  readonly category: VideoTemplateCategory;
  readonly title_i18n: LocalizedText;
  readonly target_age_range: string;
  readonly theme_i18n: LocalizedText;
  readonly duration_sec: number;
  readonly preview_video_url: string;
  readonly preview_poster_url?: string;
  readonly preview_card_theme: "plum" | "navy";
  readonly usage_count: number;
  readonly recipe_yaml: Record<string, unknown>;
  readonly is_active: boolean;
  readonly updated_at: string;
}

export interface VideoEngageRequest {
  readonly action: "like" | "unlike" | "save" | "unsave" | "share" | "comment";
  readonly comment_text?: string;
}

export interface VideoEngageResponse {
  readonly video_id: string;
  readonly likes_count: number;
  readonly comments_count: number;
  readonly saves_count: number;
  readonly shares_count: number;
  readonly viewer_liked: boolean;
  readonly viewer_saved: boolean;
}

export interface UserFollowRequest {
  readonly action: "follow" | "unfollow";
}

export interface UserFollowResponse {
  readonly target_user_id: string;
  readonly following: boolean;
}

export interface EditVideoRequest {
  readonly raw_storage_path: string;
  readonly template_id: string | null;
  readonly trend_id: string;
  readonly campaign_id: string | null;
  readonly audio_tier: AudioTier;
  readonly luma_samples: readonly number[];
  readonly sharpness_var: number;
  readonly mic_clip_ratio: number;
  readonly mock_safety_flag: boolean;
}

export interface RecutVibeRequest {
  readonly raw_storage_path: string;
  readonly target_trend_id: string;
  readonly campaign_id?: string | null;
}

export interface Preview3sWindow {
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
  readonly source: "user" | "broll";
  readonly beat_offset_ms: number;
}

export interface RenderPlan {
  readonly real_footage_ratio: number;
  readonly broll_ratio: number;
  readonly safe_box: "823x960";
  readonly lufs_target: number;
  readonly cuts: readonly RenderCut[];
}

export interface EditVideoResponse {
  readonly job_id: string;
  readonly status: VideoStatus;
  readonly r2_mp4_url: string;
  readonly preview_3s_window: Preview3sWindow;
  readonly usability_score: number;
  readonly pr_safety_flag: boolean;
  readonly audio_tier: AudioTier;
  readonly sidecar_json: SidecarJson;
  readonly render_plan: RenderPlan;
  readonly latency_ms: number;
}

export type TikTokPrivacyLevel =
  | "PUBLIC_TO_EVERYONE"
  | "MUTUAL_FOLLOW_FRIENDS"
  | "FOLLOWER_OF_CREATOR"
  | "SELF_ONLY";

export type ExportStepTarget = "stagebuddy" | "tiktok" | "meta";

export interface ExportTargetSelection {
  readonly stagebuddy: boolean;
  readonly tiktok: boolean;
  readonly instagram: boolean;
  readonly facebook: boolean;
}

export interface ExportSheetState {
  readonly job_id: string;
  readonly raw_storage_path: string;
  readonly template_id: string | null;
  readonly trend_id: string;
  readonly campaign_id: string | null;
  readonly r2_mp4_url: string;
  readonly preview_3s_window: Preview3sWindow;
  readonly audio_tier: AudioTier;
  readonly creator_handle: string;
  readonly caption: string;
  readonly hashtags: readonly string[];
  readonly burn_into_video: false;
  readonly disclosure_locked: boolean;
  readonly play_full_clip: boolean;
  readonly is_muted: boolean;
  readonly artist_pool_opt_in: boolean;
  readonly targets: ExportTargetSelection;
  readonly privacy_level: TikTokPrivacyLevel | null;
  readonly allow_comment: boolean;
  readonly allow_duet: boolean;
  readonly allow_stitch: boolean;
  readonly brand_content_toggle: boolean;
  readonly your_brand_toggle: boolean;
  readonly music_usage_confirmed: boolean;
}

export interface CapturePreFlightResult {
  readonly ok: boolean;
  readonly reason: "BLACK_POCKET" | "BLURRY" | null;
  readonly mean_luma: number;
  readonly dark_frame_ratio: number;
  readonly sharpness_var: number;
}

export interface CaptureDraft {
  readonly id: string;
  readonly local_uri: string;
  readonly template_id: string | null;
  readonly trend_id: string;
  readonly campaign_id: string | null;
  readonly luma_samples: readonly number[];
  readonly sharpness_var: number;
  readonly created_at: string;
  readonly reason: "WEAK_SIGNAL" | "OFFLINE";
}

export interface ExportStepDescriptor {
  readonly index: number;
  readonly total: number;
  readonly label: string;
  readonly target: ExportStepTarget;
}

export interface Tier1NotificationDraft {
  readonly category: "video";
  readonly title_i18n: LocalizedText;
  readonly body_i18n: LocalizedText;
  readonly icon_type: "video";
  readonly accent_token: "brand.orchidText";
  readonly deep_link_path: "/";
  readonly required_tier: 1;
}
