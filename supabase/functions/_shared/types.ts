/**
 * Shared Tier 1 Edge Function types matching docs/SPEC.md Sections 4 & 5.1
 * and packages/shared/src/contracts/model.ts.
 */

export type TicketTier = "GA" | "PROMENADE" | "VIP" | "BACKSTAGE";
export type AgeTier = "18_PLUS_VERIFIED" | "MINOR_OR_UNVERIFIED";
export type AppRole = "attendee" | "artist_manager" | "wbt_ops" | "admin";
export type Locale = "ro" | "en";
export type ThemeMode = "light_plum" | "night_oled" | "sunlight_hbm";
export type NotificationCategory = "stage" | "collab" | "food" | "leaderboard" | "video" | "safety";
export type TemplateCategory = "prietenie" | "dans" | "mancare" | "noapte" | "general";
export type TemplateFilter = "toate" | "prietenie" | "dans" | "mancare" | "noapte";
export type PreviewCardTheme = "plum" | "navy";
export type AudioTier = "TIER_A_GLOBAL" | "TIER_A_BRAND_AD" | "TIER_B_ORGANIC";
export type VideoStatus = "PROCESSING" | "READY" | "RETAKE_REQUIRED" | "BLOCKED_SAFETY" | "ARCHIVED";
export type SwipeStatus = "PENDING" | "APPROVED_ARTIST_QUEUE" | "RECUT_REQUESTED" | "ARCHIVED";
export type TicketStatus = "VALID" | "REFUND_REQUESTED" | "CANCELED" | "TRANSFERRED";
export type EngageAction = "like" | "unlike" | "save" | "unsave" | "share" | "comment";
export type FollowAction = "follow" | "unfollow";
export type LinkTicketErrorCode = "PARENTAL_CONSENT_REQUIRED" | "TICKET_NOT_FOUND" | "TICKET_NOT_VALID";

export interface I18nText {
  ro: string;
  en: string;
}

export interface TicketJwtClaims {
  ticket_id: string | null;
  ticket_tier: TicketTier | null;
  is_adult_18_plus: boolean;
  age_tier: AgeTier;
  parental_consent_ok: boolean;
  app_role: AppRole;
}

export interface ProfileRow {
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

export interface NotificationRow {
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

export interface TicketRow {
  id: string;
  organizer_tenant_id: string;
  ticket_code: string;
  ticket_status: TicketStatus;
  user_id: string | null;
  ticket_tier: TicketTier;
  dob: string | null;
  is_adult_18_plus: boolean;
  age_tier: AgeTier;
  parental_consent_ok: boolean;
  wristband_qr_uid: string;
  linked_at: string | null;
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

export interface TrendPlaybookRow {
  id: string;
  playbook_version: string;
  markdown_body: string;
  candidates_scanned: number;
  clusters_selected: number;
  created_at: string;
}

export interface VideoRow {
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

export interface EngageResponse {
  video_id: string;
  likes_count: number;
  comments_count: number;
  saves_count: number;
  shares_count: number;
  viewer_liked: boolean;
  viewer_saved: boolean;
}

export interface FollowResponse {
  target_user_id: string;
  following: boolean;
}

export interface UserSettingsResponse {
  settings: UserSettings;
}

export interface MarkNotificationsReadResponse {
  updated_count: number;
}

export interface DeleteAccountResponse {
  deleted: true;
  deleted_at: string;
}

export interface LinkTicketResponse {
  linked: true;
  claims: TicketJwtClaims;
}

export interface AuthContext {
  userId: string;
  appRole: AppRole;
}

export interface FeedCursor {
  created_at: string;
  id: string;
}

export class EdgeHttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message?: string, details?: unknown) {
    super(message ?? code);
    this.name = "EdgeHttpError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface BackendAdapter {
  readonly mode: "sandbox" | "supabase";
  resolveAuth(request: Request, options: { required: boolean }): Promise<AuthContext | null>;
  getFeed(params: { viewerId: string | null; cursor: FeedCursor | null; limit: number }): Promise<FeedResponse>;
  getTemplates(params: { category: TemplateFilter }): Promise<TemplatesResponse>;
  engageVideo(params: {
    viewerId: string;
    videoId: string;
    action: EngageAction;
    commentText?: string;
  }): Promise<EngageResponse>;
  followUser(params: {
    viewerId: string;
    targetUserId: string;
    action: FollowAction;
  }): Promise<FollowResponse>;
  updateUserSettings(params: { viewerId: string; patch: UserSettingsPatch }): Promise<UserSettingsResponse>;
  markNotificationsRead(params: {
    viewerId: string;
    all: boolean;
    notificationIds?: readonly string[];
  }): Promise<MarkNotificationsReadResponse>;
  deleteAccount(params: { viewerId: string }): Promise<DeleteAccountResponse>;
  linkTicket(params: {
    viewerId: string;
    appRole: AppRole;
    ticketCode: string;
    dob: string;
    parentalConsentToken?: string;
    referenceDate?: Date;
  }): Promise<LinkTicketResponse>;
}

export interface HandlerDependencies {
  adapter?: BackendAdapter;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}
