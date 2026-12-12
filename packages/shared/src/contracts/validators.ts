/**
 * Runtime validators for every Tier 1 contract in `model.ts`.
 * `exact<T>()` makes the compiler prove each schema infers exactly `T`,
 * so the interfaces and validators cannot drift apart.
 */

import { LOCALES } from "../i18n/index.ts";
import { THEME_MODES } from "../theme/tokens.ts";
import {
  AGE_TIERS,
  APP_ROLES,
  AUDIO_TIERS,
  CONTENT_LIMITS,
  CUT_SOURCES,
  EDIT_JOB_STATUSES,
  ENGAGE_ACTIONS,
  FOLLOW_ACTIONS,
  LINK_TICKET_ERRORS,
  NOTIFICATION_CATEGORIES,
  PREVIEW_CARD_THEMES,
  SWIPE_STATUSES,
  TEMPLATE_CATEGORIES,
  TEMPLATE_FILTERS,
  TICKET_TIERS,
  TIKTOK_PRIVACY_LEVELS,
  VIDEO_STATUSES,
  WORKER_MODES,
  type AppNotification,
  type DeleteAccountResponse,
  type EditVideoRequest,
  type EditVideoResponse,
  type EngageRequest,
  type EngageResponse,
  type FeedResponse,
  type FeedVideo,
  type FollowRequest,
  type FollowResponse,
  type LinkTicketErrorResponse,
  type LinkTicketRequest,
  type LinkTicketResponse,
  type MarkNotificationsReadRequest,
  type MarkNotificationsReadResponse,
  type Profile,
  type RecutVibeRequest,
  type RenderPlan,
  type RunAgent1Request,
  type RunAgent1Response,
  type SidecarJson,
  type TemplateFilter,
  type TemplatesResponse,
  type TicketJwtClaims,
  type TikTokExportSettings,
  type TrendPlaybook,
  type UserSettings,
  type UserSettingsPatch,
  type UserSettingsResponse,
  type Video,
  type VideoTemplate,
  type WorkerHealthResponse,
} from "./model.ts";
import { s, type Infer, type Schema } from "./schema.ts";

type Equals<A, B> = (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false;

function exact<T>() {
  return <S extends Schema<unknown>>(
    schema: S & (Equals<Infer<S>, T> extends true ? unknown : { readonly schemaDoesNotMatch: T }),
  ): Schema<T> => schema as unknown as Schema<T>;
}

// ------------------------------------------------------------- primitives

const id = s.string({ minLength: 1 });
const count = s.number({ int: true, min: 0 });
const score = s.number({ int: true, min: 0, max: 100 });
const timestamp = s.string().refine((value) => !Number.isNaN(Date.parse(value)), "Expected ISO timestamp");
const hashtag = s.string({ pattern: /^#[\p{L}\p{N}_]+$/u, patternMessage: "Expected #hashtag" });

function isCalendarDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const calendarDate = s
  .string({ pattern: /^\d{4}-\d{2}-\d{2}$/, patternMessage: "Expected YYYY-MM-DD" })
  .refine(isCalendarDate, "Expected a real calendar date");

export const i18nTextSchema = s.object({ ro: s.string(), en: s.string() });

// ------------------------------------------------------------- auth & rows

export const ticketJwtClaimsSchema = exact<TicketJwtClaims>()(
  s.object({
    ticket_id: s.nullable(id),
    ticket_tier: s.nullable(s.enum(TICKET_TIERS)),
    is_adult_18_plus: s.boolean(),
    age_tier: s.enum(AGE_TIERS),
    parental_consent_ok: s.boolean(),
    app_role: s.enum(APP_ROLES),
  }).refine(
    (claims) => claims.age_tier !== "18_PLUS_VERIFIED" || claims.is_adult_18_plus,
    "age_tier 18_PLUS_VERIFIED requires is_adult_18_plus",
    ["age_tier"],
  ),
);

export const profileSchema = exact<Profile>()(
  s.object({
    user_id: id,
    display_name: s.string({ minLength: 1 }),
    handle: s.string({ minLength: 1 }),
    avatar_url: s.nullable(s.string()),
    initials: s.string({ minLength: 1, maxLength: 3 }),
    avatar_color: s.string({ minLength: 1 }),
    updated_at: timestamp,
  }),
);

const userSettingsShape = {
  notif_stages_concerts: s.boolean(),
  notif_brand_collabs: s.boolean(),
  notif_food_offers: s.boolean(),
  locale: s.enum(LOCALES),
  share_location_on_map: s.boolean(),
  is_public_account: s.boolean(),
  theme_mode: s.enum(THEME_MODES),
  expo_push_token: s.nullable(s.string({ minLength: 1 })),
} as const;

export const userSettingsSchema = exact<UserSettings>()(
  s.object({ user_id: id, ...userSettingsShape, updated_at: timestamp }),
);

export const notificationSchema = exact<AppNotification>()(
  s.object({
    id,
    user_id: id,
    category: s.enum(NOTIFICATION_CATEGORIES),
    title_i18n: i18nTextSchema,
    body_i18n: i18nTextSchema,
    icon_type: s.string({ minLength: 1 }),
    accent_token: s.string({ minLength: 1 }),
    deep_link_path: s.string({ minLength: 1 }),
    required_tier: s.number({ int: true, min: 0, max: 6 }),
    is_read: s.boolean(),
    created_at: timestamp,
  }),
);

export const videoTemplateSchema = exact<VideoTemplate>()(
  s.object({
    id,
    trend_id: id,
    trend_rank: s.number({ int: true, min: 1 }),
    category: s.enum(TEMPLATE_CATEGORIES),
    title_i18n: i18nTextSchema,
    target_age_range: s.string({ minLength: 1 }),
    theme_i18n: i18nTextSchema,
    duration_sec: s.number({ int: true, min: 1 }),
    preview_video_url: s.string({ minLength: 1 }),
    preview_card_theme: s.enum(PREVIEW_CARD_THEMES),
    usage_count: count,
    recipe_yaml: s.record(s.unknown()),
    is_active: s.boolean(),
    updated_at: timestamp,
  }),
);

export const trendPlaybookSchema = exact<TrendPlaybook>()(
  s.object({
    id,
    playbook_version: s.string({ minLength: 1 }),
    markdown_body: s.string(),
    candidates_scanned: count,
    clusters_selected: count,
    created_at: timestamp,
  }),
);

const engagementCounts = {
  likes_count: count,
  comments_count: count,
  saves_count: count,
  shares_count: count,
  views_count: count,
} as const;

export const videoSchema = exact<Video>()(
  s.object({
    id,
    organizer_tenant_id: id,
    user_id: id,
    template_id: s.nullable(id),
    performance_id: s.nullable(id),
    matched_isrc: s.nullable(s.string()),
    play_offset_ms: s.number({ int: true, min: 0 }),
    audio_tier: s.enum(AUDIO_TIERS),
    audio_label: s.string(),
    artist_id: s.nullable(id),
    caption: s.string(),
    hashtags: s.array(s.string()),
    raw_storage_path: s.string({ minLength: 1 }),
    r2_mp4_url: s.string(),
    ...engagementCounts,
    is_public: s.boolean(),
    status: s.enum(VIDEO_STATUSES),
    trend_id: id,
    usability_score: score,
    pr_safety_flag: s.boolean(),
    perceptual_hash: s.nullable(s.string()),
    sidecar_json: s.record(s.unknown()),
    artist_pool_opt_in: s.boolean(),
    swipe_status: s.enum(SWIPE_STATUSES),
    campaign_id: s.nullable(id),
    created_at: timestamp,
  }),
);

// --------------------------------------------------- Edge Function payloads

export const feedVideoSchema = exact<FeedVideo>()(
  s.object({
    id,
    user_id: id,
    author_handle: s.string({ minLength: 1 }),
    author_initials: s.string({ minLength: 1, maxLength: 3 }),
    author_avatar_color: s.string({ minLength: 1 }),
    template_id: s.nullable(id),
    trend_id: id,
    r2_mp4_url: s.string({ minLength: 1 }),
    caption: s.string(),
    hashtags: s.array(s.string()),
    audio_label: s.string(),
    audio_tier: s.enum(AUDIO_TIERS),
    ...engagementCounts,
    viewer_liked: s.boolean(),
    viewer_saved: s.boolean(),
    viewer_following: s.boolean(),
    is_public: s.boolean(),
    artist_pool_opt_in: s.boolean(),
    usability_score: score,
    pr_safety_flag: s.boolean(),
    swipe_status: s.enum(SWIPE_STATUSES),
    created_at: timestamp,
  }),
);

export const feedResponseSchema = exact<FeedResponse>()(
  s.object({ items: s.array(feedVideoSchema), next_cursor: s.nullable(s.string({ minLength: 1 })) }),
);

export const templateFilterSchema = exact<TemplateFilter>()(s.enum(TEMPLATE_FILTERS));

export const templatesResponseSchema = exact<TemplatesResponse>()(
  s.object({ items: s.array(videoTemplateSchema), playbook_version: s.string({ minLength: 1 }) }),
);

export const engageRequestSchema = exact<EngageRequest>()(
  s.object(
    {
      action: s.enum(ENGAGE_ACTIONS),
      comment_text: s.optional(s.string({ maxLength: 2000 })),
      video_id: s.optional(id),
    },
    { strict: true },
  ).refine(
    (request) => request.action !== "comment" || (request.comment_text ?? "").trim().length > 0,
    "comment_text is required for action comment",
    ["comment_text"],
  ),
);

export const engageResponseSchema = exact<EngageResponse>()(
  s.object({
    video_id: id,
    likes_count: count,
    comments_count: count,
    saves_count: count,
    shares_count: count,
    viewer_liked: s.boolean(),
    viewer_saved: s.boolean(),
  }),
);

export const followRequestSchema = exact<FollowRequest>()(
  s.object({ action: s.enum(FOLLOW_ACTIONS) }, { strict: true }),
);

export const followResponseSchema = exact<FollowResponse>()(
  s.object({ target_user_id: id, following: s.boolean() }),
);

export const userSettingsPatchSchema = exact<UserSettingsPatch>()(
  s.object(
    {
      notif_stages_concerts: s.optional(userSettingsShape.notif_stages_concerts),
      notif_brand_collabs: s.optional(userSettingsShape.notif_brand_collabs),
      notif_food_offers: s.optional(userSettingsShape.notif_food_offers),
      locale: s.optional(userSettingsShape.locale),
      share_location_on_map: s.optional(userSettingsShape.share_location_on_map),
      is_public_account: s.optional(userSettingsShape.is_public_account),
      theme_mode: s.optional(userSettingsShape.theme_mode),
      expo_push_token: s.optional(userSettingsShape.expo_push_token),
    },
    { strict: true },
  ).refine((patch) => Object.keys(patch).length > 0, "Patch must change at least one setting"),
);

export const userSettingsResponseSchema = exact<UserSettingsResponse>()(
  s.object({ settings: userSettingsSchema }),
);

export const markNotificationsReadRequestSchema = exact<MarkNotificationsReadRequest>()(
  s.object(
    {
      notification_ids: s.optional(s.array(id, { minLength: 1 })),
      all: s.optional(s.boolean()),
    },
    { strict: true },
  ).refine(
    (request) => (request.all === true) !== (request.notification_ids !== undefined),
    "Provide either notification_ids or all: true, not both",
  ),
);

export const markNotificationsReadResponseSchema = exact<MarkNotificationsReadResponse>()(
  s.object({ updated_count: count }),
);

export const deleteAccountResponseSchema = exact<DeleteAccountResponse>()(
  s.object({ deleted: s.literal(true), deleted_at: timestamp }),
);

export const linkTicketRequestSchema = exact<LinkTicketRequest>()(
  s.object(
    {
      ticket_code: s.string({ minLength: 1, maxLength: 128 }),
      dob: calendarDate,
      parental_consent_token: s.optional(s.string({ minLength: 1 })),
    },
    { strict: true },
  ),
);

export const linkTicketResponseSchema = exact<LinkTicketResponse>()(
  s.object({ linked: s.literal(true), claims: ticketJwtClaimsSchema }),
);

export const linkTicketErrorResponseSchema = exact<LinkTicketErrorResponse>()(
  s.object({ error: s.enum(LINK_TICKET_ERRORS) }),
);

// ---------------------------------------------------------- AI Worker API

export const workerHealthResponseSchema = exact<WorkerHealthResponse>()(
  s.object({
    ok: s.literal(true),
    service: s.literal("stagebuddy-ai-worker"),
    mode: s.enum(WORKER_MODES),
  }),
);

export const runAgent1RequestSchema = exact<RunAgent1Request>()(
  s.object({
    regions: s.optional(s.array(s.string({ minLength: 1 }))),
    max_candidates: s.optional(s.number({ int: true, min: 1 })),
    dry_run: s.optional(s.boolean()),
  }),
);

export const runAgent1ResponseSchema = exact<RunAgent1Response>()(
  s.object({
    playbook_version: s.string({ minLength: 1 }),
    playbook_markdown: s.string(),
    templates: s.array(videoTemplateSchema),
    candidates_scanned: count,
    clusters_selected: count,
  }),
);

const ratio = s.number({ min: 0, max: 1 });

export const editVideoRequestSchema = exact<EditVideoRequest>()(
  s.object({
    raw_storage_path: s.string({ minLength: 1 }),
    template_id: id,
    trend_id: id,
    campaign_id: s.nullable(id),
    audio_tier: s.enum(AUDIO_TIERS),
    luma_samples: s.optional(s.array(s.number({ min: 0, max: 255 }))),
    sharpness_var: s.optional(s.number({ min: 0 })),
    mic_clip_ratio: s.optional(ratio),
    mock_safety_flag: s.optional(s.boolean()),
  }),
);

export const sidecarJsonSchema = exact<SidecarJson>()(
  s.object({
    caption: s.string(),
    hashtags: s.array(hashtag, { maxLength: CONTENT_LIMITS.maxHashtags }),
    burn_into_video: s.literal(false),
    disclosure_locked: s.boolean(),
  }).refine(
    (sidecar) =>
      !sidecar.disclosure_locked ||
      CONTENT_LIMITS.disclosureHashtags.every((tag) => sidecar.hashtags.includes(tag)),
    "Disclosure-locked captions must include #publicitate and #ad",
    ["hashtags"],
  ),
);

const renderPlanSchema = exact<RenderPlan>()(
  s.object({
    real_footage_ratio: ratio,
    broll_ratio: ratio,
    safe_box: s.literal(CONTENT_LIMITS.safeBox),
    lufs_target: s.literal(CONTENT_LIMITS.lufsTarget),
    cuts: s.array(
      s.object({
        start_sec: s.number({ min: 0 }),
        end_sec: s.number({ min: 0 }),
        source: s.enum(CUT_SOURCES),
        beat_offset_ms: s.number({ int: true }),
      }).refine((cut) => cut.end_sec > cut.start_sec, "Cut must end after it starts", ["end_sec"]),
    ),
  }),
);

function honoursAuthenticityLock(plan: RenderPlan): boolean {
  return (
    plan.broll_ratio <= CONTENT_LIMITS.maxBrollRatio &&
    plan.real_footage_ratio >= CONTENT_LIMITS.minRealFootageRatio &&
    plan.real_footage_ratio <= CONTENT_LIMITS.maxRealFootageRatio
  );
}

function isThreeSecondLoop(window: { start_sec: number; end_sec: number }): boolean {
  return Math.abs(window.end_sec - window.start_sec - CONTENT_LIMITS.previewLoopSec) < 1e-6;
}

/** READY edits must honour the 70/30 authenticity lock and expose an exact 3 s hook loop. */
export const editVideoResponseSchema = exact<EditVideoResponse>()(
  s.object({
    job_id: id,
    status: s.enum(EDIT_JOB_STATUSES),
    r2_mp4_url: s.string(),
    preview_3s_window: s.object({ start_sec: s.number({ min: 0 }), end_sec: s.number({ min: 0 }) }),
    usability_score: score,
    pr_safety_flag: s.boolean(),
    audio_tier: s.enum(AUDIO_TIERS),
    sidecar_json: sidecarJsonSchema,
    render_plan: renderPlanSchema,
    latency_ms: count,
  })
    .refine(
      (response) => response.status !== "READY" || honoursAuthenticityLock(response.render_plan),
      "READY render_plan must keep broll_ratio <= 0.30 and real_footage_ratio within 0.60-0.80",
      ["render_plan"],
    )
    .refine(
      (response) => response.status !== "READY" || isThreeSecondLoop(response.preview_3s_window),
      "READY preview_3s_window must span exactly 3 seconds",
      ["preview_3s_window"],
    )
    .refine(
      (response) => response.status !== "BLOCKED_SAFETY" || response.pr_safety_flag,
      "BLOCKED_SAFETY responses must set pr_safety_flag",
      ["pr_safety_flag"],
    ),
);

export const recutVibeRequestSchema = exact<RecutVibeRequest>()(
  s.object({
    raw_storage_path: s.string({ minLength: 1 }),
    target_trend_id: id,
    campaign_id: s.optional(s.nullable(id)),
  }),
);

// ----------------------------------------------------------- TikTok export

export const tikTokExportSettingsSchema = exact<TikTokExportSettings>()(
  s.object({
    privacy_level: s.nullable(s.enum(TIKTOK_PRIVACY_LEVELS)),
    allow_comment: s.boolean(),
    allow_duet: s.boolean(),
    allow_stitch: s.boolean(),
    brand_content_toggle: s.boolean(),
  }),
);
