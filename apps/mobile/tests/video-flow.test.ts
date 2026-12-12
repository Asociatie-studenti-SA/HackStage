import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  CONTENT_LIMITS,
  notificationSchema,
  THEMES
} from "../../../packages/shared/src/index.ts";
import {
  formatCompactCount,
  formatDurationClock,
  formatRecClock,
  VIDEO_COPY
} from "../src/features/video/i18n.ts";
import {
  getBottomDockClearance,
  SAFE_BOX_9_16,
  SPRING_PRESETS,
  VIDEO_UI_GEOMETRY
} from "../src/features/video/motion.ts";
import {
  buildViewMilestoneNotification,
  VideoSandboxStore
} from "../src/features/video/sandboxApi.ts";
import {
  FALLBACK_THEME_TOKENS,
  resolveSemanticInks,
  resolveThemeTokens
} from "../src/features/video/themeAdapter.ts";
import {
  buildSequentialExportSteps,
  clampCaptionAndHashtags,
  computePublishedIsPublic,
  createInitialExportState,
  evaluatePreFlightFrames,
  filterTemplatesByCategory,
  MAX_EXPORT_HASHTAGS,
  resolveEffectiveCampaignId,
  runSequentialExportStepper,
  sanitizeSidecarHashtags,
  validateExportBeforePublish
} from "../src/features/video/videoPipeline.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MOBILE_ROOT = path.resolve(__dirname, "..");
const HASH = String.fromCharCode(35);

function collectFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx|js|jsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

test("Theme tokens match docs/SPEC.md Section 3.2 across light_plum, night_oled, and sunlight_hbm", () => {
  const light = resolveThemeTokens("light_plum");
  assert.equal(light.bg.canvas, `${HASH}FFFFFF`);
  assert.equal(light.bg.feedCanvasStart, `${HASH}3B1945`);
  assert.equal(light.bg.feedCanvasEnd, `${HASH}260F2E`);
  assert.equal(light.brand.plum, `${HASH}4A2552`);
  assert.equal(light.brand.navy, `${HASH}252A4A`);
  assert.equal(light.brand.orchidStart, `${HASH}9428AA`);
  assert.equal(light.brand.orchidEnd, `${HASH}C22DA6`);
  assert.equal(light.brand.dockEnd, `${HASH}A82291`);
  assert.equal(light.brand.orchidSoft, `${HASH}F4E6F8`);
  assert.equal(light.brand.orchidText, `${HASH}8C2398`);
  assert.equal(light.accent.coral, `${HASH}DF2349`);
  assert.equal(light.status.positive, `${HASH}22C55E`);

  const night = resolveThemeTokens("night_oled");
  assert.equal(night.bg.canvas, `${HASH}090B0E`);
  assert.equal(night.bg.surface, `${HASH}12161D`);
  assert.equal(night.text.primary, `${HASH}F8FAFC`);

  const hbm = resolveThemeTokens("sunlight_hbm");
  assert.equal(hbm.bg.canvas, `${HASH}000000`);
  assert.equal(hbm.bg.surface, `${HASH}0D1117`);
  assert.equal(hbm.border.hairline, `${HASH}64748B`);
  assert.equal(hbm.text.primary, `${HASH}FFFFFF`);

  const inks = resolveSemanticInks("light_plum", FALLBACK_THEME_TOKENS.light_plum);
  assert.equal(inks.onDarkSurface, `${HASH}FFFFFF`);
});

test("campaign_id strictly defaults to null when Tier 6 is disabled", () => {
  assert.equal(resolveEffectiveCampaignId("camp-coca-cola-01", [1]), null);
  assert.equal(resolveEffectiveCampaignId("camp-coca-cola-01", [1, 2, 3, 4, 5]), null);
  assert.equal(resolveEffectiveCampaignId("camp-coca-cola-01", [1, 6]), "camp-coca-cola-01");
  assert.equal(resolveEffectiveCampaignId("   ", [1, 6]), null);
});

test("Page 8 Feed sandbox engagement, follow, comments, and >10K milestone trigger", async () => {
  const store = new VideoSandboxStore();
  const feed = await store.fetchFeed(null, 10);
  assert.ok(feed.items.length >= 3);

  const first = feed.items[0];
  assert.equal(first.author_handle, "@ioana.dance");
  assert.equal(first.template_id, "tpl-squad-festival");

  const liked = await store.engageVideo(first.id, { action: "like" });
  assert.equal(liked.viewer_liked, true);
  assert.equal(liked.likes_count, first.likes_count + 1);

  const unliked = await store.engageVideo(first.id, { action: "unlike" });
  assert.equal(unliked.viewer_liked, false);
  assert.equal(unliked.likes_count, first.likes_count);

  const saved = await store.engageVideo(first.id, { action: "save" });
  assert.equal(saved.viewer_saved, true);
  assert.equal(saved.saves_count, first.saves_count + 1);

  const commented = await store.engageVideo(
    first.id,
    { action: "comment", comment_text: "Super tare montajul!" },
    "@tester.ro"
  );
  assert.equal(commented.comments_count, first.comments_count + 1);
  assert.equal(store.getComments(first.id)[0].body, "Super tare montajul!");

  const followed = await store.toggleFollowUser(first.user_id, "follow");
  assert.equal(followed.following, true);

  const milestone = buildViewMilestoneNotification(first);
  assert.equal(milestone.triggered, true);
  assert.equal(milestone.notification?.required_tier, 1);
  assert.equal(milestone.notification?.category, "video");
  assert.equal(notificationSchema.safeParse(milestone.notification).success, true);
});

test("Page 9 Template-uri category filtering and pre-flight black-frame/blur detection", async () => {
  const store = new VideoSandboxStore();
  const res = await store.fetchTemplates("toate");
  assert.equal(res.items.length, 4);

  const dansOnly = filterTemplatesByCategory(res.items, "dans");
  assert.equal(dansOnly.length, 1);
  assert.equal(dansOnly[0].category, "dans");
  assert.equal(dansOnly[0].preview_card_theme, "navy");

  const blackPocket = evaluatePreFlightFrames([4, 8, 6, 10, 5], 120);
  assert.equal(blackPocket.ok, false);
  assert.equal(blackPocket.reason, "BLACK_POCKET");

  const mostlyDark = evaluatePreFlightFrames([10, 11, 12, 14, 90], 120);
  assert.equal(mostlyDark.ok, false);
  assert.equal(mostlyDark.reason, "BLACK_POCKET");

  const blurryClip = evaluatePreFlightFrames([70, 75, 80], 32);
  assert.equal(blurryClip.ok, false);
  assert.equal(blurryClip.reason, "BLURRY");

  const cleanClip = evaluatePreFlightFrames([72, 84, 91, 68], 125);
  assert.equal(cleanClip.ok, true);
  assert.equal(cleanClip.reason, null);
});

test("TUS weak-signal queuing, Modal /v1/edit-video gates, and /v1/recut-vibe", async () => {
  const store = new VideoSandboxStore();

  const weakUpload = await store.uploadRawVideoTus({
    localUri: "file:///tmp/demo.mp4",
    fileSizeBytes: 12_000_000,
    uplinkMbps: 1.4
  });
  assert.equal(weakUpload.uploaded, false);
  assert.equal(weakUpload.queued_as_draft, true);

  const goodProgress: number[] = [];
  const goodUpload = await store.uploadRawVideoTus({
    localUri: "file:///tmp/demo.mp4",
    fileSizeBytes: 12_000_000,
    uplinkMbps: 10.5,
    onProgress: (p) => goodProgress.push(p)
  });
  assert.equal(goodUpload.uploaded, true);
  assert.equal(goodUpload.chunks_sent, 2);
  assert.deepEqual(goodProgress, [50, 100]);

  const retakeRes = await store.requestEditVideo({
    raw_storage_path: goodUpload.raw_storage_path,
    template_id: "tpl-squad-festival",
    trend_id: "trend-squad-01",
    campaign_id: null,
    audio_tier: "TIER_A_GLOBAL",
    luma_samples: [5, 8, 11],
    sharpness_var: 110,
    mic_clip_ratio: 0.1,
    mock_safety_flag: false
  });
  assert.equal(retakeRes.status, "RETAKE_REQUIRED");
  assert.ok(retakeRes.usability_score < 40);

  const safetyRes = await store.requestEditVideo({
    raw_storage_path: goodUpload.raw_storage_path,
    template_id: "tpl-squad-festival",
    trend_id: "trend-squad-01",
    campaign_id: null,
    audio_tier: "TIER_A_GLOBAL",
    luma_samples: [75, 82, 88],
    sharpness_var: 120,
    mic_clip_ratio: 0.1,
    mock_safety_flag: true
  });
  assert.equal(safetyRes.status, "BLOCKED_SAFETY");
  assert.equal(safetyRes.pr_safety_flag, true);

  const readyRes = await store.requestEditVideo({
    raw_storage_path: goodUpload.raw_storage_path,
    template_id: "tpl-squad-festival",
    trend_id: "trend-squad-01",
    campaign_id: null,
    audio_tier: "TIER_A_GLOBAL",
    luma_samples: [75, 82, 88],
    sharpness_var: 120,
    mic_clip_ratio: 0.1,
    mock_safety_flag: false
  });
  assert.equal(readyRes.status, "READY");
  assert.equal(readyRes.preview_3s_window.start_sec, 0);
  assert.equal(readyRes.preview_3s_window.end_sec, 3);
  assert.equal(readyRes.sidecar_json.burn_into_video, false);
  assert.equal(readyRes.render_plan.safe_box, "823x960");
  assert.equal(readyRes.render_plan.lufs_target, -14);
  assert.ok(readyRes.render_plan.broll_ratio <= 0.3);

  const recutRes = await store.requestRecutVibe({
    raw_storage_path: goodUpload.raw_storage_path,
    target_trend_id: "trend-dans-02",
    campaign_id: null
  });
  assert.equal(recutRes.status, "READY");
  assert.ok(recutRes.sidecar_json.hashtags.includes("#dans"));
});

test("Export Sheet defaults enforce privacy_level=null, unchecked TikTok toggles, <=5 hashtags, burn_into_video=false", () => {
  const initial = createInitialExportState({
    job_id: "job_101",
    raw_storage_path: "raw/demo/clip-101.mp4",
    template_id: "tpl-squad-festival",
    trend_id: "trend-squad-01",
    campaign_id: "camp-ignored-when-t6-off",
    enabledTiers: [1],
    r2_mp4_url: "https://cdn.stagebuddy.ro/edited/job_101.mp4",
    preview_3s_window: { start_sec: 0, end_sec: 3 },
    audio_tier: "TIER_A_GLOBAL",
    creator_handle: "@ioana.dance",
    initial_caption: "La festival!",
    initial_hashtags: [
      "#festival",
      "#squad",
      "#dans",
      "#vara",
      "#costinesti",
      "#extra1",
      "#extra2"
    ]
  });

  assert.equal(initial.campaign_id, null);
  assert.equal(initial.disclosure_locked, false);
  assert.equal(initial.privacy_level, null);
  assert.equal(initial.allow_comment, false);
  assert.equal(initial.allow_duet, false);
  assert.equal(initial.allow_stitch, false);
  assert.equal(initial.brand_content_toggle, false);
  assert.equal(initial.your_brand_toggle, false);
  assert.equal(initial.music_usage_confirmed, false);
  assert.equal(initial.artist_pool_opt_in, false);
  assert.equal(initial.burn_into_video, false);
  assert.equal(initial.hashtags.length, MAX_EXPORT_HASHTAGS);

  const clamped = clampCaptionAndHashtags(
    "Party #unu #doi #trei #patru #cinci #sase #sapte",
    "camp-brand-1",
    [1]
  );
  assert.equal(clamped.hashtags.length, 5);
  assert.equal(clamped.burn_into_video, false);
  assert.equal(clamped.disclosure_locked, false);

  const interactiveTyping = clampCaptionAndHashtags(
    "Super vibe #festival ",
    null,
    [1]
  );
  assert.equal(interactiveTyping.caption, "Super vibe #festival ");
  assert.equal(interactiveTyping.hashtags.length, 1);

  const t6Tags = sanitizeSidecarHashtags(
    ["#festival", "#dans", "#vara", "#squad", "#noapte"],
    "camp-brand-1",
    [1, 6]
  );
  assert.equal(t6Tags.length, 5);
  assert.equal(t6Tags[0], "#publicitate");
  assert.equal(t6Tags[1], "#ad");
});

test("TikTok export validation blocks null privacy, missing music confirmation, and SELF_ONLY + commercial conflict", () => {
  const base = createInitialExportState({
    job_id: "job_102",
    raw_storage_path: "raw/demo/clip-102.mp4",
    template_id: "tpl-squad-festival",
    trend_id: "trend-squad-01",
    campaign_id: null,
    enabledTiers: [1],
    r2_mp4_url: "https://cdn.stagebuddy.ro/edited/job_102.mp4",
    preview_3s_window: { start_sec: 0, end_sec: 3 },
    audio_tier: "TIER_A_GLOBAL",
    creator_handle: "@ioana.dance",
    initial_caption: "Festival mood",
    initial_hashtags: ["#festival"]
  });

  const guestCheck = validateExportBeforePublish(base, null);
  assert.equal(guestCheck.valid, false);
  assert.equal(guestCheck.requiresTicketLink, true);

  const validTicket = {
    ticket_id: "tkt_1",
    is_adult_18_plus: true,
    parental_consent_ok: true
  };

  const withTikTok = {
    ...base,
    targets: { ...base.targets, tiktok: true }
  };
  const missingPrivacyAndMusic = validateExportBeforePublish(withTikTok, validTicket);
  assert.equal(missingPrivacyAndMusic.valid, false);
  assert.ok(missingPrivacyAndMusic.errors.includes("TIKTOK_PRIVACY_REQUIRED"));
  assert.ok(
    missingPrivacyAndMusic.errors.includes("TIKTOK_MUSIC_CONFIRMATION_REQUIRED")
  );

  const conflictState = {
    ...withTikTok,
    privacy_level: "SELF_ONLY" as const,
    brand_content_toggle: true,
    music_usage_confirmed: true
  };
  const conflictRes = validateExportBeforePublish(conflictState, validTicket);
  assert.equal(conflictRes.valid, false);
  assert.ok(conflictRes.errors.includes("TIKTOK_SELF_ONLY_COMMERCIAL_CONFLICT"));
});

test("Sequential 1/3 -> 2/3 -> 3/3 Export Stepper executes strictly sequentially without overlapping share sheets", async () => {
  const store = new VideoSandboxStore();
  const base = createInitialExportState({
    job_id: "job_103",
    raw_storage_path: "raw/demo/clip-103.mp4",
    template_id: "tpl-squad-festival",
    trend_id: "trend-squad-01",
    campaign_id: null,
    enabledTiers: [1],
    r2_mp4_url: "https://cdn.stagebuddy.ro/edited/job_103.mp4",
    preview_3s_window: { start_sec: 0, end_sec: 3 },
    audio_tier: "TIER_A_GLOBAL",
    creator_handle: "@ioana.dance",
    initial_caption: "Noaptea pe plajă",
    initial_hashtags: ["#festival", "#stagebuddy"]
  });

  const fullExportState = {
    ...base,
    targets: { stagebuddy: true, tiktok: true, instagram: true, facebook: false },
    privacy_level: "PUBLIC_TO_EVERYONE" as const,
    music_usage_confirmed: true
  };

  const plannedSteps = buildSequentialExportSteps(fullExportState.targets);
  assert.deepEqual(
    plannedSteps.map((s) => `${s.ratioLabel}:${s.target}`),
    ["1/3:stagebuddy", "2/3:tiktok", "3/3:meta"]
  );

  const events: string[] = [];
  const outcome = await runSequentialExportStepper({
    state: fullExportState,
    userSettings: { is_public_account: false },
    ticketClaims: {
      ticket_id: "tkt_ok",
      is_adult_18_plus: true,
      parental_consent_ok: true
    },
    enabledTiers: [1],
    adapters: {
      publishToStageBuddy: async (payload) => {
        events.push(`stagebuddy:is_public=${payload.is_public}`);
        const pub = await store.publishEditedClipToFeed(payload);
        return { video_id: pub.video_id };
      },
      ensureLocalMediaFile: async (_url, jobId) => {
        events.push(`fs:${jobId}`);
        return `file:///cache/${jobId}.mp4`;
      },
      copyCaptionToClipboard: async (txt) => {
        events.push(`clipboard:${txt.length > 0}`);
      },
      openSystemShareSheet: async (_uri, meta) => {
        events.push(`share-open:${meta.target}`);
        await new Promise((resolve) => setTimeout(resolve, 10));
        events.push(`share-close:${meta.target}`);
      },
      onToast: (key, tone) => {
        events.push(`toast:${key}:${tone}`);
      }
    }
  });

  assert.deepEqual(outcome.executedOrder, ["stagebuddy", "tiktok", "meta"]);
  assert.equal(outcome.maxConcurrentShareSheets, 1);
  assert.equal(outcome.shareSheetOpenCount, 2);
  assert.equal(outcome.clipboardCopiedCount, 2);
  assert.equal(outcome.isPublicPublished, false);
  assert.equal(
    computePublishedIsPublic(
      { is_public_account: true },
      { ticket_id: "t1", is_adult_18_plus: false, parental_consent_ok: false }
    ),
    false
  );
  assert.equal(
    computePublishedIsPublic(
      { is_public_account: true },
      { ticket_id: "t1", is_adult_18_plus: true, parental_consent_ok: true }
    ),
    true
  );

  assert.ok(events.indexOf("share-close:tiktok") < events.indexOf("share-open:meta"));
});

test("RO/EN formatting, geometry constants, and Spring presets match Skill 00 & 01", () => {
  assert.equal(formatCompactCount(12400, "ro"), "12,4K");
  assert.equal(formatCompactCount(12400, "en"), "12.4K");
  assert.equal(formatDurationClock(15), "0:15");
  assert.equal(formatRecClock(14), "REC 00:14");
  assert.equal(getBottomDockClearance([1], 24), 24);
  assert.equal(getBottomDockClearance([1, 2], 24), 112);
  assert.equal(SAFE_BOX_9_16.organic.width, 823);
  assert.equal(SAFE_BOX_9_16.organic.height, 960);
  assert.equal(VIDEO_UI_GEOMETRY.maxFlashHz, 2.5);
  assert.equal(SPRING_PRESETS.sheetPresent.stiffness, 380);
  assert.equal(VIDEO_COPY.ro.feed.useTemplate, "Folosește template-ul");
});

test("Static invariants: FlashList v2, expo-video, expo-image, picker/sharing/fs/clipboard, zero banned patterns", () => {
  const files = [
    path.join(MOBILE_ROOT, "app", "(tabs)", "index.tsx"),
    ...collectFiles(path.join(MOBILE_ROOT, "src", "features", "video"))
  ];
  assert.ok(files.length >= 10);

  const combined = files
    .map((f) => fs.readFileSync(f, "utf8"))
    .join("\n");

  const bannedExpoAv = "expo-" + "av";
  const bannedClassName = "class" + "Name=";
  const bannedEstimated = "estimated" + "ItemSize";
  const bannedFlatList = "Flat" + "List";
  const bannedUrmeaza = "Urme" + "aza:";
  const bannedExpoPublic = "EXPO_" + "PUBLIC_";
  const cedillas = [0x015e, 0x015f, 0x0162, 0x0163].map((c) =>
    String.fromCharCode(c)
  );
  const rawHexRegex = new RegExp(`${HASH}[0-9a-fA-F]{3,8}\\b`);

  for (const filePath of files) {
    const content = fs.readFileSync(filePath, "utf8");
    const rel = path.relative(MOBILE_ROOT, filePath);

    assert.equal(content.includes(bannedExpoAv), false, `${rel} must not use ${bannedExpoAv}`);
    assert.equal(content.includes(bannedClassName), false, `${rel} must not use ${bannedClassName}`);
    assert.equal(content.includes(bannedEstimated), false, `${rel} must not set ${bannedEstimated}`);
    assert.equal(content.includes(bannedFlatList), false, `${rel} must not use ${bannedFlatList}`);
    assert.equal(content.includes(bannedUrmeaza), false, `${rel} must not contain ${bannedUrmeaza}`);
    assert.equal(content.includes(bannedExpoPublic), false, `${rel} must not reference ${bannedExpoPublic}`);
    assert.equal(rawHexRegex.test(content), false, `${rel} must not contain raw hex literals`);

    for (const badChar of cedillas) {
      assert.equal(content.includes(badChar), false, `${rel} contains banned Turkish cedilla`);
    }
  }

  assert.ok(combined.includes("@shopify/flash-list"));
  assert.ok(combined.includes("getItemType"));
  assert.ok(combined.includes("expo-video"));
  assert.ok(combined.includes("expo-image"));
  assert.ok(combined.includes("recyclingKey"));
  assert.ok(combined.includes("expo-image-picker"));
  assert.ok(combined.includes("expo-sharing"));
  assert.ok(combined.includes("expo-file-system"));
  assert.ok(combined.includes("expo-clipboard"));
  assert.ok(combined.includes("expo-linear-gradient"));
  assert.ok(combined.includes("react-native-safe-area-context"));
  assert.ok(combined.includes("react-native-vision-camera"));

  // Real S1 packages/shared & S7 AppStateContext wiring
  assert.equal(resolveThemeTokens("light_plum"), THEMES.light_plum);
  assert.equal(resolveThemeTokens("night_oled"), THEMES.night_oled);
  assert.equal(resolveThemeTokens("sunlight_hbm"), THEMES.sunlight_hbm);
  assert.equal(MAX_EXPORT_HASHTAGS, CONTENT_LIMITS.maxHashtags);

  const s7BridgeSource = fs.readFileSync(
    path.join(MOBILE_ROOT, "src", "features", "video", "S7Bridge.tsx"),
    "utf8"
  );
  assert.ok(s7BridgeSource.includes("../../state/AppStateContext"));
  assert.ok(s7BridgeSource.includes("useAppState"));

  const indexSource = fs.readFileSync(
    path.join(MOBILE_ROOT, "app", "(tabs)", "index.tsx"),
    "utf8"
  );
  assert.ok(indexSource.includes("params.mode === \"create\""));
  assert.ok(indexSource.includes("openJitTicketSheet"));
  assert.ok(indexSource.includes("addNotification"));
});
