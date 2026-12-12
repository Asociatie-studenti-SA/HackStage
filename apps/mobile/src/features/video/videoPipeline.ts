import {
  CONTENT_LIMITS,
  createTikTokExportDefaults,
  resolveCampaignId,
  type AudioTier,
  type TemplateFilter as TemplateCategoryFilter,
  type TikTokPrivacyLevel,
  type VideoStatus
} from "../../../../../packages/shared/src/index.ts";

export type {
  AudioTier,
  TemplateCategoryFilter,
  TikTokPrivacyLevel,
  VideoStatus
};
export type ExportStepTarget = "stagebuddy" | "tiktok" | "meta";

export interface TicketClaimsInput {
  readonly ticket_id: string | null;
  readonly is_adult_18_plus: boolean;
  readonly parental_consent_ok: boolean;
}

export interface UserPrivacySettingsInput {
  readonly is_public_account: boolean;
}

export interface PreFlightEvaluation {
  readonly ok: boolean;
  readonly reason: "BLACK_POCKET" | "BLURRY" | null;
  readonly mean_luma: number;
  readonly dark_frame_ratio: number;
  readonly sharpness_var: number;
}

export interface ExportTargets {
  readonly stagebuddy: boolean;
  readonly tiktok: boolean;
  readonly instagram: boolean;
  readonly facebook: boolean;
}

export interface ExportSheetDraft {
  readonly job_id: string;
  readonly raw_storage_path: string;
  readonly template_id: string | null;
  readonly trend_id: string;
  readonly campaign_id: string | null;
  readonly r2_mp4_url: string;
  readonly preview_3s_window: { readonly start_sec: number; readonly end_sec: number };
  readonly audio_tier: AudioTier;
  readonly creator_handle: string;
  readonly caption: string;
  readonly hashtags: readonly string[];
  readonly burn_into_video: false;
  readonly disclosure_locked: boolean;
  readonly play_full_clip: boolean;
  readonly is_muted: boolean;
  readonly artist_pool_opt_in: boolean;
  readonly targets: ExportTargets;
  readonly privacy_level: TikTokPrivacyLevel | null;
  readonly allow_comment: boolean;
  readonly allow_duet: boolean;
  readonly allow_stitch: boolean;
  readonly brand_content_toggle: boolean;
  readonly your_brand_toggle: boolean;
  readonly music_usage_confirmed: boolean;
}

export interface ExportValidationResult {
  readonly valid: boolean;
  readonly requiresTicketLink: boolean;
  readonly errors: readonly (
    | "NO_DESTINATION_SELECTED"
    | "TIKTOK_PRIVACY_REQUIRED"
    | "TIKTOK_MUSIC_CONFIRMATION_REQUIRED"
    | "TIKTOK_SELF_ONLY_COMMERCIAL_CONFLICT"
    | "MAX_HASHTAGS_EXCEEDED"
  )[];
}

export interface SequentialExportStep {
  readonly index: number;
  readonly total: number;
  readonly ratioLabel: string;
  readonly target: ExportStepTarget;
}

export interface SequentialExportAdapters {
  readonly publishToStageBuddy: (payload: {
    readonly job_id: string;
    readonly template_id: string | null;
    readonly trend_id: string;
    readonly campaign_id: string | null;
    readonly r2_mp4_url: string;
    readonly caption: string;
    readonly hashtags: readonly string[];
    readonly audio_tier: AudioTier;
    readonly is_public: boolean;
    readonly artist_pool_opt_in: boolean;
    readonly burn_into_video: false;
  }) => Promise<{ readonly video_id: string }>;
  readonly postToTikTokDirect?: (payload: {
    readonly localFileUri: string;
    readonly caption: string;
    readonly privacy_level: TikTokPrivacyLevel;
    readonly allow_comment: boolean;
    readonly allow_duet: boolean;
    readonly allow_stitch: boolean;
    readonly brand_content_toggle: boolean;
    readonly your_brand_toggle: boolean;
    readonly music_usage_confirmed: boolean;
  }) => Promise<{ readonly published: boolean }>;
  readonly ensureLocalMediaFile: (remoteUrl: string, jobId: string) => Promise<string>;
  readonly copyCaptionToClipboard: (text: string) => Promise<void>;
  readonly openSystemShareSheet: (
    localFileUri: string,
    meta: { readonly target: "tiktok" | "meta"; readonly dialogTitle: string }
  ) => Promise<void>;
  readonly onStepProgress?: (step: SequentialExportStep, phase: "started" | "completed") => void;
  readonly onToast?: (messageKey: "clipboardCopied" | "shared", tone: "positive") => void;
}

export interface SequentialExportOutcome {
  readonly completedSteps: readonly SequentialExportStep[];
  readonly stageBuddyVideoId: string | null;
  readonly isPublicPublished: boolean;
  readonly clipboardCopiedCount: number;
  readonly shareSheetOpenCount: number;
  readonly maxConcurrentShareSheets: number;
  readonly executedOrder: readonly ExportStepTarget[];
}

export const MAX_EXPORT_HASHTAGS = CONTENT_LIMITS.maxHashtags;
export const BLACK_POCKET_MEAN_LUMA_THRESHOLD = 15;
export const BLACK_POCKET_FRAME_LUMA_THRESHOLD = 18;
export const BLACK_POCKET_DARK_RATIO_THRESHOLD = 0.7;
export const MIN_SHARPNESS_VARIANCE = 50;

export function resolveEffectiveCampaignId(
  campaignId: string | null | undefined,
  enabledTiers: readonly number[]
): string | null {
  const trimmed = typeof campaignId === "string" ? campaignId.trim() : "";
  return resolveCampaignId(trimmed.length > 0 ? trimmed : null, enabledTiers);
}

export function evaluatePreFlightFrames(
  lumaSamples: readonly number[],
  sharpnessVar: number
): PreFlightEvaluation {
  if (lumaSamples.length === 0) {
    return {
      ok: false,
      reason: "BLACK_POCKET",
      mean_luma: 0,
      dark_frame_ratio: 1,
      sharpness_var: sharpnessVar
    };
  }
  let sum = 0;
  let darkCount = 0;
  for (const sample of lumaSamples) {
    const safeSample = Number.isFinite(sample) ? Math.max(0, Math.min(255, sample)) : 0;
    sum += safeSample;
    if (safeSample < BLACK_POCKET_FRAME_LUMA_THRESHOLD) {
      darkCount += 1;
    }
  }
  const meanLuma = sum / lumaSamples.length;
  const darkFrameRatio = darkCount / lumaSamples.length;

  if (
    meanLuma < BLACK_POCKET_MEAN_LUMA_THRESHOLD ||
    darkFrameRatio > BLACK_POCKET_DARK_RATIO_THRESHOLD
  ) {
    return {
      ok: false,
      reason: "BLACK_POCKET",
      mean_luma: Number(meanLuma.toFixed(2)),
      dark_frame_ratio: Number(darkFrameRatio.toFixed(3)),
      sharpness_var: sharpnessVar
    };
  }

  if (!Number.isFinite(sharpnessVar) || sharpnessVar < MIN_SHARPNESS_VARIANCE) {
    return {
      ok: false,
      reason: "BLURRY",
      mean_luma: Number(meanLuma.toFixed(2)),
      dark_frame_ratio: Number(darkFrameRatio.toFixed(3)),
      sharpness_var: sharpnessVar
    };
  }

  return {
    ok: true,
    reason: null,
    mean_luma: Number(meanLuma.toFixed(2)),
    dark_frame_ratio: Number(darkFrameRatio.toFixed(3)),
    sharpness_var: sharpnessVar
  };
}

export function filterTemplatesByCategory<T extends { readonly category: string }>(
  templates: readonly T[],
  category: TemplateCategoryFilter
): readonly T[] {
  if (category === "toate") {
    return templates;
  }
  return templates.filter((item) => item.category === category);
}

export function extractHashtags(text: string): readonly string[] {
  const matches = text.match(/#[A-Za-z0-9_ăâîșțĂÂÎȘȚ]+/g) ?? [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of matches) {
    const normalized = raw.toLowerCase();
    if (!seen.has(normalized)) {
      seen.add(normalized);
      result.push(raw);
    }
  }
  return result;
}

export function sanitizeSidecarHashtags(
  rawHashtags: readonly string[],
  campaignId: string | null,
  enabledTiers: readonly number[]
): readonly string[] {
  const effectiveCampaignId = resolveEffectiveCampaignId(campaignId, enabledTiers);
  const mandatoryTags =
    effectiveCampaignId !== null ? CONTENT_LIMITS.disclosureHashtags : [];
  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const tag of mandatoryTags) {
    seen.add(tag.toLowerCase());
    cleaned.push(tag);
  }

  for (const raw of rawHashtags) {
    if (cleaned.length >= MAX_EXPORT_HASHTAGS) {
      break;
    }
    const trimmed = raw.trim().replace(/\s+/g, "");
    if (!trimmed) {
      continue;
    }
    const prefixed = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
    const key = prefixed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      cleaned.push(prefixed);
    }
  }

  return cleaned.slice(0, MAX_EXPORT_HASHTAGS);
}

export function clampCaptionAndHashtags(
  captionText: string,
  campaignId: string | null,
  enabledTiers: readonly number[]
): {
  readonly caption: string;
  readonly hashtags: readonly string[];
  readonly burn_into_video: false;
  readonly disclosure_locked: boolean;
} {
  const effectiveCampaignId = resolveEffectiveCampaignId(campaignId, enabledTiers);
  const disclosureLocked = effectiveCampaignId !== null;
  const extracted = extractHashtags(captionText);
  const allowedTags = sanitizeSidecarHashtags(extracted, effectiveCampaignId, enabledTiers);
  const allowedLower = new Set(allowedTags.map((t) => t.toLowerCase()));

  let keptCount = 0;
  let strippedAny = false;
  const seenInText = new Set<string>();
  let nextCaption = captionText.replace(/#[A-Za-z0-9_ăâîșțĂÂÎȘȚ]+/g, (match) => {
    const key = match.toLowerCase();
    if (allowedLower.has(key) && !seenInText.has(key) && keptCount < MAX_EXPORT_HASHTAGS) {
      seenInText.add(key);
      keptCount += 1;
      return match;
    }
    strippedAny = true;
    return "";
  });

  if (disclosureLocked) {
    for (const mandatory of CONTENT_LIMITS.disclosureHashtags) {
      if (!seenInText.has(mandatory)) {
        nextCaption = `${nextCaption.trim()} ${mandatory}`.trim();
      }
    }
  }

  if (strippedAny) {
    nextCaption = nextCaption.replace(/[ \t]{2,}/g, " ").trim();
  }
  return {
    caption: nextCaption,
    hashtags: allowedTags,
    burn_into_video: false,
    disclosure_locked: disclosureLocked
  };
}

export function createInitialExportState(params: {
  readonly job_id: string;
  readonly raw_storage_path: string;
  readonly template_id: string | null;
  readonly trend_id: string;
  readonly campaign_id?: string | null;
  readonly enabledTiers: readonly number[];
  readonly r2_mp4_url: string;
  readonly preview_3s_window: { readonly start_sec: number; readonly end_sec: number };
  readonly audio_tier: AudioTier;
  readonly creator_handle: string;
  readonly initial_caption: string;
  readonly initial_hashtags: readonly string[];
}): ExportSheetDraft {
  const effectiveCampaignId = resolveEffectiveCampaignId(params.campaign_id, params.enabledTiers);
  const sanitizedTags = sanitizeSidecarHashtags(
    params.initial_hashtags,
    effectiveCampaignId,
    params.enabledTiers
  );
  const disclosureLocked = effectiveCampaignId !== null;
  const resolvedAudioTier: AudioTier =
    disclosureLocked && params.audio_tier === "TIER_A_GLOBAL"
      ? "TIER_A_BRAND_AD"
      : params.audio_tier;
  const tikTokDefaults = createTikTokExportDefaults();

  return {
    job_id: params.job_id,
    raw_storage_path: params.raw_storage_path,
    template_id: params.template_id,
    trend_id: params.trend_id,
    campaign_id: effectiveCampaignId,
    r2_mp4_url: params.r2_mp4_url,
    preview_3s_window: params.preview_3s_window,
    audio_tier: resolvedAudioTier,
    creator_handle: params.creator_handle,
    caption: params.initial_caption,
    hashtags: sanitizedTags,
    burn_into_video: false,
    disclosure_locked: disclosureLocked,
    play_full_clip: false,
    is_muted: false,
    artist_pool_opt_in: false,
    targets: {
      stagebuddy: true,
      tiktok: false,
      instagram: false,
      facebook: false
    },
    privacy_level: tikTokDefaults.privacy_level,
    allow_comment: tikTokDefaults.allow_comment,
    allow_duet: tikTokDefaults.allow_duet,
    allow_stitch: tikTokDefaults.allow_stitch,
    brand_content_toggle: tikTokDefaults.brand_content_toggle,
    your_brand_toggle: false,
    music_usage_confirmed: false
  };
}

export function validateExportBeforePublish(
  state: ExportSheetDraft,
  ticketClaims: TicketClaimsInput | null
): ExportValidationResult {
  const errors: (
    | "NO_DESTINATION_SELECTED"
    | "TIKTOK_PRIVACY_REQUIRED"
    | "TIKTOK_MUSIC_CONFIRMATION_REQUIRED"
    | "TIKTOK_SELF_ONLY_COMMERCIAL_CONFLICT"
    | "MAX_HASHTAGS_EXCEEDED"
  )[] = [];

  const requiresTicketLink = !ticketClaims || !ticketClaims.ticket_id;

  const anyDestination =
    state.targets.stagebuddy ||
    state.targets.tiktok ||
    state.targets.instagram ||
    state.targets.facebook;

  if (!anyDestination) {
    errors.push("NO_DESTINATION_SELECTED");
  }

  if (state.hashtags.length > MAX_EXPORT_HASHTAGS) {
    errors.push("MAX_HASHTAGS_EXCEEDED");
  }

  if (state.targets.tiktok) {
    if (state.privacy_level === null) {
      errors.push("TIKTOK_PRIVACY_REQUIRED");
    }
    if (!state.music_usage_confirmed) {
      errors.push("TIKTOK_MUSIC_CONFIRMATION_REQUIRED");
    }
    if (
      state.privacy_level === "SELF_ONLY" &&
      (state.brand_content_toggle || state.your_brand_toggle)
    ) {
      errors.push("TIKTOK_SELF_ONLY_COMMERCIAL_CONFLICT");
    }
  }

  return {
    valid: !requiresTicketLink && errors.length === 0,
    requiresTicketLink,
    errors
  };
}

export function buildSequentialExportSteps(
  targets: ExportTargets
): readonly SequentialExportStep[] {
  const orderedTargets: ExportStepTarget[] = [];
  if (targets.stagebuddy) {
    orderedTargets.push("stagebuddy");
  }
  if (targets.tiktok) {
    orderedTargets.push("tiktok");
  }
  if (targets.instagram || targets.facebook) {
    orderedTargets.push("meta");
  }

  const total = orderedTargets.length;
  return orderedTargets.map((target, idx) => ({
    index: idx + 1,
    total,
    ratioLabel: `${idx + 1}/${total}`,
    target
  }));
}

export function computePublishedIsPublic(
  userSettings: UserPrivacySettingsInput,
  ticketClaims: TicketClaimsInput | null
): boolean {
  if (!ticketClaims || !ticketClaims.ticket_id) {
    return false;
  }
  return Boolean(userSettings.is_public_account && ticketClaims.parental_consent_ok);
}

export function formatSidecarClipboardText(state: ExportSheetDraft): string {
  const missingTags = state.hashtags.filter(
    (tag) => !state.caption.toLowerCase().includes(tag.toLowerCase())
  );
  if (missingTags.length === 0) {
    return state.caption.trim();
  }
  return `${state.caption.trim()} ${missingTags.join(" ")}`.trim();
}

export async function runSequentialExportStepper(params: {
  readonly state: ExportSheetDraft;
  readonly userSettings: UserPrivacySettingsInput;
  readonly ticketClaims: TicketClaimsInput | null;
  readonly enabledTiers: readonly number[];
  readonly adapters: SequentialExportAdapters;
}): Promise<SequentialExportOutcome> {
  const validation = validateExportBeforePublish(params.state, params.ticketClaims);
  if (!validation.valid) {
    const code = validation.requiresTicketLink
      ? "TICKET_LINK_REQUIRED"
      : validation.errors.join(",");
    throw new Error(`EXPORT_VALIDATION_FAILED:${code}`);
  }

  const steps = buildSequentialExportSteps(params.state.targets);
  const completedSteps: SequentialExportStep[] = [];
  const executedOrder: ExportStepTarget[] = [];
  let stageBuddyVideoId: string | null = null;
  let clipboardCopiedCount = 0;
  let shareSheetOpenCount = 0;
  let activeShareSheets = 0;
  let maxConcurrentShareSheets = 0;
  let cachedLocalFileUri: string | null = null;

  const effectiveCampaignId = resolveEffectiveCampaignId(
    params.state.campaign_id,
    params.enabledTiers
  );
  const isPublicPublished = computePublishedIsPublic(
    params.userSettings,
    params.ticketClaims
  );
  const clipboardText = formatSidecarClipboardText(params.state);

  const openShareSequentially = async (
    localFileUri: string,
    target: "tiktok" | "meta",
    dialogTitle: string
  ) => {
    activeShareSheets += 1;
    if (activeShareSheets > maxConcurrentShareSheets) {
      maxConcurrentShareSheets = activeShareSheets;
    }
    try {
      await params.adapters.openSystemShareSheet(localFileUri, { target, dialogTitle });
      shareSheetOpenCount += 1;
    } finally {
      activeShareSheets -= 1;
    }
  };

  for (const step of steps) {
    params.adapters.onStepProgress?.(step, "started");

    if (step.target === "stagebuddy") {
      const res = await params.adapters.publishToStageBuddy({
        job_id: params.state.job_id,
        template_id: params.state.template_id,
        trend_id: params.state.trend_id,
        campaign_id: effectiveCampaignId,
        r2_mp4_url: params.state.r2_mp4_url,
        caption: params.state.caption,
        hashtags: params.state.hashtags,
        audio_tier: params.state.audio_tier,
        is_public: isPublicPublished,
        artist_pool_opt_in: params.state.artist_pool_opt_in,
        burn_into_video: false
      });
      stageBuddyVideoId = res.video_id;
    } else if (step.target === "tiktok") {
      if (!cachedLocalFileUri) {
        cachedLocalFileUri = await params.adapters.ensureLocalMediaFile(
          params.state.r2_mp4_url,
          params.state.job_id
        );
      }
      await params.adapters.copyCaptionToClipboard(clipboardText);
      clipboardCopiedCount += 1;
      params.adapters.onToast?.("clipboardCopied", "positive");

      const directResult = params.adapters.postToTikTokDirect
        ? await params.adapters.postToTikTokDirect({
            localFileUri: cachedLocalFileUri,
            caption: clipboardText,
            privacy_level: params.state.privacy_level ?? "SELF_ONLY",
            allow_comment: params.state.allow_comment,
            allow_duet: params.state.allow_duet,
            allow_stitch: params.state.allow_stitch,
            brand_content_toggle: params.state.brand_content_toggle,
            your_brand_toggle: params.state.your_brand_toggle,
            music_usage_confirmed: params.state.music_usage_confirmed
          })
        : { published: false };

      if (!directResult.published) {
        await openShareSequentially(cachedLocalFileUri, "tiktok", "TikTok");
      }
    } else if (step.target === "meta") {
      if (!cachedLocalFileUri) {
        cachedLocalFileUri = await params.adapters.ensureLocalMediaFile(
          params.state.r2_mp4_url,
          params.state.job_id
        );
      }
      await params.adapters.copyCaptionToClipboard(clipboardText);
      clipboardCopiedCount += 1;
      params.adapters.onToast?.("clipboardCopied", "positive");

      await openShareSequentially(cachedLocalFileUri, "meta", "Instagram / Facebook");
    }

    executedOrder.push(step.target);
    completedSteps.push(step);
    params.adapters.onStepProgress?.(step, "completed");
  }

  return {
    completedSteps,
    stageBuddyVideoId,
    isPublicPublished,
    clipboardCopiedCount,
    shareSheetOpenCount,
    maxConcurrentShareSheets,
    executedOrder
  };
}
