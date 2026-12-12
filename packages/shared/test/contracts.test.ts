import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  CONTENT_LIMITS,
  createTikTokExportDefaults,
  deleteAccountResponseSchema,
  editVideoRequestSchema,
  editVideoResponseSchema,
  engageRequestSchema,
  engageResponseSchema,
  feedResponseSchema,
  followRequestSchema,
  linkTicketErrorResponseSchema,
  linkTicketRequestSchema,
  linkTicketResponseSchema,
  markNotificationsReadRequestSchema,
  notificationSchema,
  recutVibeRequestSchema,
  templateFilterSchema,
  templatesResponseSchema,
  tikTokExportSettingsSchema,
  userSettingsPatchSchema,
  userSettingsSchema,
  workerHealthResponseSchema,
  type EditVideoResponse,
  type FeedVideo,
  type VideoTemplate,
} from "../src/index.ts";

const NOW = "2026-12-12T10:00:00.000Z";

const feedVideo: FeedVideo = {
  id: "8b6f2a4e-1c3d-4e5f-8a9b-0c1d2e3f4a5b",
  user_id: "user-ioana",
  author_handle: "ioana.dance",
  author_initials: "IO",
  author_avatar_color: "brand.orchidStart",
  template_id: null,
  trend_id: "trend-squad-01",
  r2_mp4_url: "https://cdn.stagebuddy.ro/edited/job_1.mp4",
  caption: "Squad-ul complet! #festival",
  hashtags: ["#festival"],
  audio_label: "Sunet original · Albert NBN",
  audio_tier: "TIER_A_GLOBAL",
  likes_count: 12_400,
  comments_count: 342,
  saves_count: 1_200,
  shares_count: 88,
  views_count: 50_000,
  viewer_liked: false,
  viewer_saved: false,
  viewer_following: false,
  is_public: false,
  artist_pool_opt_in: false,
  usability_score: 86,
  pr_safety_flag: false,
  swipe_status: "PENDING",
  created_at: NOW,
};

const template: VideoTemplate = {
  id: "tpl-squad-festival",
  trend_id: "trend-squad-01",
  trend_rank: 1,
  category: "prietenie",
  title_i18n: { ro: "Squad la festival", en: "Festival squad" },
  target_age_range: "20-34",
  theme_i18n: { ro: "Prietenie", en: "Friendship" },
  duration_sec: 15,
  preview_video_url: "https://cdn.stagebuddy.ro/previews/squad.mp4",
  preview_card_theme: "plum",
  usage_count: 12_400,
  recipe_yaml: { hook_sec: 1.5, cuts: 8 },
  is_active: true,
  updated_at: NOW,
};

/** The `POST /v1/edit-video` example response from docs/SPEC.md Section 5.2. */
function specEditResponse(): EditVideoResponse {
  return {
    job_id: "job_1",
    status: "READY",
    r2_mp4_url: "https://cdn.stagebuddy.ro/edited/job_1.mp4",
    preview_3s_window: { start_sec: 0.0, end_sec: 3.0 },
    usability_score: 86,
    pr_safety_flag: false,
    audio_tier: "TIER_A_GLOBAL",
    sidecar_json: {
      caption: "Squad-ul complet la festival! #festival #stagebuddy",
      hashtags: ["#festival", "#stagebuddy"],
      burn_into_video: false,
      disclosure_locked: false,
    },
    render_plan: {
      real_footage_ratio: 0.72,
      broll_ratio: 0.28,
      safe_box: "823x960",
      lufs_target: -14,
      cuts: [{ start_sec: 0.0, end_sec: 1.5, source: "user", beat_offset_ms: -45 }],
    },
    latency_ms: 9200,
  };
}

function issuePaths(result: { success: boolean; error?: { issues: readonly { path: readonly unknown[] }[] } }) {
  return result.error?.issues.map((issue) => issue.path.join(".")) ?? [];
}

describe("Edge Function contracts", () => {
  it("accepts a feed page and rejects negative counts", () => {
    assert.equal(feedResponseSchema.safeParse({ items: [feedVideo], next_cursor: "c2" }).success, true);
    assert.equal(feedResponseSchema.safeParse({ items: [], next_cursor: null }).success, true);
    const result = feedResponseSchema.safeParse({ items: [{ ...feedVideo, likes_count: -1 }], next_cursor: null });
    assert.deepEqual(issuePaths(result), ["items.0.likes_count"]);
  });

  it("accepts templates and the five Page 9 filters only", () => {
    assert.equal(templatesResponseSchema.safeParse({ items: [template], playbook_version: "pb-1" }).success, true);
    for (const filter of ["toate", "prietenie", "dans", "mancare", "noapte"]) {
      assert.equal(templateFilterSchema.parse(filter), filter);
    }
    assert.equal(templateFilterSchema.safeParse("general").success, false);
  });

  it("validates engage requests, requiring comment_text for comments", () => {
    assert.equal(engageRequestSchema.safeParse({ action: "like" }).success, true);
    assert.equal(engageRequestSchema.safeParse({ action: "comment", comment_text: "Super!" }).success, true);
    assert.deepEqual(issuePaths(engageRequestSchema.safeParse({ action: "comment", comment_text: "  " })), [
      "comment_text",
    ]);
    assert.equal(engageRequestSchema.safeParse({ action: "boost" }).success, false);
    assert.equal(engageRequestSchema.safeParse({ action: "like", likes_count: 999 }).success, false);
    assert.equal(
      engageResponseSchema.safeParse({
        video_id: "v1",
        likes_count: 1,
        comments_count: 0,
        saves_count: 0,
        shares_count: 0,
        viewer_liked: true,
        viewer_saved: false,
      }).success,
      true,
    );
  });

  it("validates follow requests", () => {
    assert.equal(followRequestSchema.safeParse({ action: "follow" }).success, true);
    assert.equal(followRequestSchema.safeParse({ action: "block" }).success, false);
  });

  it("user settings rows default-shape parse and patches stay strict and non-empty", () => {
    const row = {
      user_id: "u1",
      notif_stages_concerts: true,
      notif_brand_collabs: true,
      notif_food_offers: false,
      locale: "ro",
      share_location_on_map: false,
      is_public_account: false,
      theme_mode: "light_plum",
      expo_push_token: null,
      updated_at: NOW,
    };
    assert.equal(userSettingsSchema.safeParse(row).success, true);
    assert.deepEqual(userSettingsPatchSchema.parse({ theme_mode: "night_oled" }), { theme_mode: "night_oled" });
    assert.equal(userSettingsPatchSchema.safeParse({}).success, false);
    assert.equal(userSettingsPatchSchema.safeParse({ theme_mode: "dark" }).success, false);
    assert.equal(userSettingsPatchSchema.safeParse({ locale: "tr" }).success, false);
    assert.deepEqual(issuePaths(userSettingsPatchSchema.safeParse({ user_id: "attacker", locale: "en" })), [
      "user_id",
    ]);
  });

  it("mark-notifications-read takes exactly one of ids or all", () => {
    assert.equal(markNotificationsReadRequestSchema.safeParse({ all: true }).success, true);
    assert.equal(markNotificationsReadRequestSchema.safeParse({ notification_ids: ["n1"] }).success, true);
    assert.equal(markNotificationsReadRequestSchema.safeParse({}).success, false);
    assert.equal(markNotificationsReadRequestSchema.safeParse({ all: false }).success, false);
    assert.equal(markNotificationsReadRequestSchema.safeParse({ all: true, notification_ids: ["n1"] }).success, false);
    assert.equal(markNotificationsReadRequestSchema.safeParse({ notification_ids: [] }).success, false);
  });

  it("validates notification rows with i18n text and required_tier", () => {
    const row = {
      id: "n1",
      user_id: "u1",
      category: "video",
      title_i18n: { ro: "Clipul tău a trecut de 10K vizualizări", en: "Your clip passed 10K views" },
      body_i18n: { ro: "Felicitări!", en: "Congrats!" },
      icon_type: "video",
      accent_token: "accent.coral",
      deep_link_path: "/",
      required_tier: 1,
      is_read: false,
      created_at: NOW,
    };
    assert.equal(notificationSchema.safeParse(row).success, true);
    assert.equal(notificationSchema.safeParse({ ...row, required_tier: 7 }).success, false);
    assert.equal(notificationSchema.safeParse({ ...row, category: "promo" }).success, false);
  });

  it("validates link-ticket requests, responses and error codes", () => {
    assert.equal(linkTicketRequestSchema.safeParse({ ticket_code: "SB-001", dob: "2004-02-29" }).success, true);
    assert.equal(linkTicketRequestSchema.safeParse({ ticket_code: "SB-001", dob: "2005-02-29" }).success, false);
    assert.equal(linkTicketRequestSchema.safeParse({ ticket_code: "SB-001", dob: "12/05/2004" }).success, false);
    assert.equal(linkTicketRequestSchema.safeParse({ ticket_code: "", dob: "2004-01-01" }).success, false);
    const claims = {
      ticket_id: "t1",
      ticket_tier: "VIP",
      is_adult_18_plus: true,
      age_tier: "18_PLUS_VERIFIED",
      parental_consent_ok: false,
      app_role: "attendee",
    };
    assert.equal(linkTicketResponseSchema.safeParse({ linked: true, claims }).success, true);
    assert.equal(
      linkTicketResponseSchema.safeParse({ linked: true, claims: { ...claims, is_adult_18_plus: false } }).success,
      false,
    );
    assert.equal(linkTicketResponseSchema.safeParse({ linked: true, claims: { ...claims, ticket_tier: "GOLD" } }).success, false);
    for (const error of ["PARENTAL_CONSENT_REQUIRED", "TICKET_NOT_FOUND", "TICKET_NOT_VALID"]) {
      assert.equal(linkTicketErrorResponseSchema.safeParse({ error }).success, true);
    }
    assert.equal(linkTicketErrorResponseSchema.safeParse({ error: "OOPS" }).success, false);
  });

  it("validates delete-account responses", () => {
    assert.equal(deleteAccountResponseSchema.safeParse({ deleted: true, deleted_at: NOW }).success, true);
    assert.equal(deleteAccountResponseSchema.safeParse({ deleted: false, deleted_at: NOW }).success, false);
    assert.equal(deleteAccountResponseSchema.safeParse({ deleted: true, deleted_at: "yesterday" }).success, false);
  });
});

describe("AI Worker contracts", () => {
  it("validates /health", () => {
    assert.equal(
      workerHealthResponseSchema.safeParse({ ok: true, service: "stagebuddy-ai-worker", mode: "sandbox" }).success,
      true,
    );
    assert.equal(workerHealthResponseSchema.safeParse({ ok: true, service: "other", mode: "live" }).success, false);
  });

  it("accepts the docs/SPEC.md edit-video request example", () => {
    const request = {
      raw_storage_path: "raw/demo/clip-01.mp4",
      template_id: "tpl-squad-festival",
      trend_id: "trend-squad-01",
      campaign_id: null,
      audio_tier: "TIER_A_GLOBAL",
      luma_samples: [64, 72, 85],
      sharpness_var: 120.5,
      mic_clip_ratio: 0.12,
      mock_safety_flag: false,
    };
    assert.deepEqual(editVideoRequestSchema.parse(request), request);
    assert.equal(editVideoRequestSchema.safeParse({ ...request, luma_samples: [300] }).success, false);
  });

  it("accepts the docs/SPEC.md edit-video response example", () => {
    assert.deepEqual(editVideoResponseSchema.parse(specEditResponse()), specEditResponse());
  });

  it("rejects READY edits that break the 70/30 authenticity lock", () => {
    const tooMuchBroll = specEditResponse();
    tooMuchBroll.render_plan.broll_ratio = 0.35;
    tooMuchBroll.render_plan.real_footage_ratio = 0.65;
    assert.deepEqual(issuePaths(editVideoResponseSchema.safeParse(tooMuchBroll)), ["render_plan"]);

    const tooLittleUser = specEditResponse();
    tooLittleUser.render_plan.real_footage_ratio = 0.55;
    assert.equal(editVideoResponseSchema.safeParse(tooLittleUser).success, false);
    assert.ok(CONTENT_LIMITS.maxBrollRatio === 0.3);
  });

  it("rejects READY edits whose hook loop is not exactly 3 s", () => {
    const response = specEditResponse();
    response.preview_3s_window = { start_sec: 1, end_sec: 5 };
    assert.deepEqual(issuePaths(editVideoResponseSchema.safeParse(response)), ["preview_3s_window"]);
  });

  it("allows RETAKE_REQUIRED without the READY-only rules", () => {
    const retake = specEditResponse();
    retake.status = "RETAKE_REQUIRED";
    retake.usability_score = 22;
    retake.render_plan.real_footage_ratio = 0;
    retake.render_plan.broll_ratio = 0;
    assert.equal(editVideoResponseSchema.safeParse(retake).success, true);
  });

  it("requires pr_safety_flag on BLOCKED_SAFETY", () => {
    const blocked = specEditResponse();
    blocked.status = "BLOCKED_SAFETY";
    assert.deepEqual(issuePaths(editVideoResponseSchema.safeParse(blocked)), ["pr_safety_flag"]);
    blocked.pr_safety_flag = true;
    assert.equal(editVideoResponseSchema.safeParse(blocked).success, true);
  });

  it("enforces sidecar rules: max 5 hashtags, never burned in, disclosure tags when locked", () => {
    const sixTags = specEditResponse();
    sixTags.sidecar_json.hashtags = ["#a", "#b", "#c", "#d", "#e", "#f"];
    assert.deepEqual(issuePaths(editVideoResponseSchema.safeParse(sixTags)), ["sidecar_json.hashtags"]);

    const burned = { ...specEditResponse(), sidecar_json: { ...specEditResponse().sidecar_json, burn_into_video: true } };
    assert.deepEqual(issuePaths(editVideoResponseSchema.safeParse(burned)), ["sidecar_json.burn_into_video"]);

    const locked = specEditResponse();
    locked.sidecar_json.disclosure_locked = true;
    assert.equal(editVideoResponseSchema.safeParse(locked).success, false);
    locked.sidecar_json.hashtags = ["#publicitate", "#ad", "#festival"];
    assert.equal(editVideoResponseSchema.safeParse(locked).success, true);
  });

  it("locks safe box and loudness target", () => {
    const response = specEditResponse();
    assert.equal(
      editVideoResponseSchema.safeParse({ ...response, render_plan: { ...response.render_plan, lufs_target: -9 } }).success,
      false,
    );
    assert.equal(
      editVideoResponseSchema.safeParse({ ...response, render_plan: { ...response.render_plan, safe_box: "1080x1920" } })
        .success,
      false,
    );
  });

  it("validates recut-vibe requests", () => {
    assert.equal(
      recutVibeRequestSchema.safeParse({ raw_storage_path: "raw/demo/clip-01.mp4", target_trend_id: "trend-dans-02" })
        .success,
      true,
    );
    assert.equal(recutVibeRequestSchema.safeParse({ raw_storage_path: "", target_trend_id: "t" }).success, false);
  });
});

describe("TikTok export defaults", () => {
  it("start with no privacy choice and every toggle unchecked", () => {
    const defaults = createTikTokExportDefaults();
    assert.deepEqual(defaults, {
      privacy_level: null,
      allow_comment: false,
      allow_duet: false,
      allow_stitch: false,
      brand_content_toggle: false,
    });
    assert.equal(tikTokExportSettingsSchema.safeParse(defaults).success, true);
    assert.notEqual(createTikTokExportDefaults(), defaults);
  });
});
