/**
 * Platform handle validation, IG Pro / FB Page account-type enforcement,
 * and the 5-layer anti-fraud gate (docs/SPEC.md Section 9.2).
 */

import { readEnvVar } from "../_shared/backend.ts";
import { EdgeHttpError } from "../_shared/types.ts";
import type {
  AntiFraudLayerName,
  AntiFraudLayerResult,
  AntiFraudReport,
  CreatorAccountType,
  CreatorSyncInput,
  SyncPlatform,
} from "./types.ts";

export const DEFAULT_FESTIVAL_OPEN_ISO = "2026-07-08T00:00:00.000Z";
export const DEFAULT_FESTIVAL_CLOSE_ISO = "2026-07-12T23:59:59.999Z";
export const ATTESTATION_GRACE_HOURS = 72;
export const MAX_ALLOWED_LIKE_VIEW_RATIO = 0.35;
export const MIN_SPIKE_LIKE_VIEW_RATIO = 0.001;
export const SPIKE_VIEW_THRESHOLD = 50_000;
export const MAX_ABS_Z_SCORE = 3.5;

const SYNC_ALLOWED_KEYS = new Set<string>([
  "platform",
  "handle",
  "external_handle",
  "account_type",
  "account_kind",
  "external_video_id",
  "video_id",
  "caption",
  "hashtags",
  "published_at",
  "views_count",
  "likes_count",
  "z_score",
  "tmk_pdqf_hash",
  "pdq_thumbnail_hash",
  "has_watermark",
  "venue_attested",
  "campaign_id",
  "is_sponsored",
  "is_18_plus_alcohol",
  "thumbnail_url",
  "stage_label",
  "prize_eligible",
]);

const PLATFORM_MAP: Readonly<Record<string, SyncPlatform>> = {
  youtube: "youtube",
  yt: "youtube",
  tiktok: "tiktok",
  ig_pro: "ig_pro",
  "ig-pro": "ig_pro",
  instagram: "ig_pro",
  ig: "ig_pro",
  fb_pro: "fb_pro",
  "fb-pro": "fb_pro",
  facebook: "fb_pro",
  fb: "fb_pro",
};

const ACCOUNT_TYPES = new Set<string>([
  "CREATOR",
  "CREATOR_PRO",
  "BUSINESS",
  "PAGE",
  "PERSONAL",
  "PROFESSIONAL_MODE",
]);

const FESTIVAL_ATTRIBUTION_TAGS = new Set<string>([
  "#stagebuddy",
  "#beachplease",
  "#beachplease2026",
  "#costinesti",
]);

const AD_DISCLOSURE_TAGS = new Set<string>(["#publicitate", "#ad"]);

const TMK_PDQF_RE = /^(?:tmk[_:-]?pdqf[_:-]?)?[a-f0-9]{16,128}$/i;
const PDQ_THUMB_RE = /^(?:pdq[_:-]?)?[a-f0-9]{16,128}$/i;

export interface FestivalWindowConfig {
  openIso: string;
  closeIso: string;
  openMs: number;
  deadlineMs: number;
}

export function resolveFestivalWindow(
  env?: Record<string, string | undefined>,
  override?: { openIso?: string; closeIso?: string },
): FestivalWindowConfig {
  const openIso = override?.openIso ?? readEnvVar("FESTIVAL_OPEN_AT", env) ?? DEFAULT_FESTIVAL_OPEN_ISO;
  const closeIso = override?.closeIso ?? readEnvVar("FESTIVAL_CLOSE_AT", env) ?? DEFAULT_FESTIVAL_CLOSE_ISO;
  const openMs = Date.parse(openIso);
  const closeMs = Date.parse(closeIso);
  const safeOpenMs = Number.isFinite(openMs) ? openMs : Date.parse(DEFAULT_FESTIVAL_OPEN_ISO);
  const safeCloseMs = Number.isFinite(closeMs) ? closeMs : Date.parse(DEFAULT_FESTIVAL_CLOSE_ISO);
  return {
    openIso,
    closeIso,
    openMs: safeOpenMs,
    deadlineMs: safeCloseMs + ATTESTATION_GRACE_HOURS * 3_600_000,
  };
}

export function normalizeAndValidateHandle(platform: SyncPlatform, rawHandle: string): string {
  const trimmed = rawHandle.trim();
  if (!trimmed || /\s/.test(trimmed) || trimmed.includes("://")) {
    throw new EdgeHttpError(400, "INVALID_HANDLE", "Handle must be a non-empty @handle without spaces or URLs");
  }
  const withoutAt = trimmed.startsWith("@") ? trimmed.slice(1) : trimmed;
  if (!withoutAt || withoutAt.includes("@")) {
    throw new EdgeHttpError(400, "INVALID_HANDLE", "Handle must contain exactly one leading @");
  }

  if (platform === "youtube") {
    if (!/^[A-Za-z0-9._-]{3,30}$/.test(withoutAt) || withoutAt.includes("..") || /^[._-]|[._-]$/.test(withoutAt)) {
      throw new EdgeHttpError(400, "INVALID_HANDLE", "Invalid YouTube @handle format");
    }
  } else if (platform === "tiktok") {
    if (
      !/^[A-Za-z0-9._]{2,24}$/.test(withoutAt) ||
      withoutAt.includes("..") ||
      withoutAt.endsWith(".") ||
      !/[A-Za-z0-9]/.test(withoutAt)
    ) {
      throw new EdgeHttpError(400, "INVALID_HANDLE", "Invalid TikTok @handle format");
    }
  } else if (platform === "ig_pro") {
    if (
      !/^[A-Za-z0-9._]{2,30}$/.test(withoutAt) ||
      withoutAt.includes("..") ||
      withoutAt.startsWith(".") ||
      withoutAt.endsWith(".") ||
      !/[A-Za-z0-9]/.test(withoutAt)
    ) {
      throw new EdgeHttpError(400, "INVALID_HANDLE", "Invalid Instagram Pro @handle format");
    }
  } else if (platform === "fb_pro") {
    if (!/^[A-Za-z0-9._-]{3,50}$/.test(withoutAt) || withoutAt.includes("..") || !/[A-Za-z0-9]/.test(withoutAt)) {
      throw new EdgeHttpError(400, "INVALID_HANDLE", "Invalid Facebook Page handle format");
    }
  }

  return `@${withoutAt.toLowerCase()}`;
}

export function assertCreatorAccountEligible(
  platform: SyncPlatform,
  accountType: CreatorAccountType | undefined,
): CreatorAccountType {
  if (platform === "ig_pro") {
    if (accountType === "PERSONAL") {
      throw new EdgeHttpError(
        422,
        "IG_PRO_ACCOUNT_REQUIRED",
        "Personal Instagram accounts are unsupported (Basic Display API retired). Switch to a free Creator Pro account.",
        {
          platform: "ig_pro",
          guide_ro: "Setări Instagram -> Tip de cont și instrumente -> Comută la Cont Creator (20 secunde, gratuit).",
          guide_en: "Instagram Settings -> Account type and tools -> Switch to free Creator account (20s).",
        },
      );
    }
    return accountType ?? "CREATOR_PRO";
  }

  if (platform === "fb_pro") {
    if (accountType === "PERSONAL" || accountType === "PROFESSIONAL_MODE") {
      throw new EdgeHttpError(
        422,
        "FB_PAGE_REQUIRED",
        "Facebook Creator Board requires an Artist/Creator Page (personal and Professional Mode profiles are excluded).",
        {
          platform: "fb_pro",
          guide_ro: "Conectează o Pagină Facebook de Artist/Creator pentru Clasamentul FB Pro.",
          guide_en: "Connect a Facebook Creator/Artist Page for the FB Pro leaderboard.",
        },
      );
    }
    return accountType ?? "PAGE";
  }

  return accountType ?? "CREATOR";
}

function readOptionalFiniteNonNegInt(value: unknown, field: string): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || !Number.isInteger(value)) {
    throw new EdgeHttpError(400, "INVALID_REQUEST", `${field} must be a non-negative integer`, { field });
  }
  return value;
}

function readOptionalBoolean(value: unknown, field: string): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "boolean") {
    throw new EdgeHttpError(400, "INVALID_REQUEST", `${field} must be boolean`, { field });
  }
  return value;
}

function readOptionalString(value: unknown, field: string, maxLength = 500): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new EdgeHttpError(400, "INVALID_REQUEST", `${field} must be a string`, { field });
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new EdgeHttpError(400, "INVALID_REQUEST", `${field} exceeds max length`, { field });
  }
  return trimmed;
}

export function validateCreatorSyncBody(body: Record<string, unknown>): CreatorSyncInput {
  for (const key of Object.keys(body)) {
    if (!SYNC_ALLOWED_KEYS.has(key)) {
      throw new EdgeHttpError(400, "INVALID_REQUEST", `Unknown key: ${key}`, { field: key });
    }
  }

  if (typeof body.platform !== "string" || !body.platform.trim()) {
    throw new EdgeHttpError(400, "INVALID_PLATFORM", "platform is required");
  }
  const platform = PLATFORM_MAP[body.platform.trim().toLowerCase()];
  if (!platform) {
    throw new EdgeHttpError(400, "INVALID_PLATFORM", `Unsupported platform: ${body.platform}`);
  }

  const rawHandle = body.handle ?? body.external_handle;
  if (
    body.handle !== undefined &&
    body.external_handle !== undefined &&
    String(body.handle).trim().toLowerCase() !== String(body.external_handle).trim().toLowerCase()
  ) {
    throw new EdgeHttpError(400, "INVALID_HANDLE", "handle conflicts with external_handle");
  }
  if (typeof rawHandle !== "string") {
    throw new EdgeHttpError(400, "INVALID_HANDLE", "handle is required");
  }
  const handle = normalizeAndValidateHandle(platform, rawHandle);

  const ACCOUNT_KIND_MAP: Readonly<Record<string, CreatorAccountType>> = {
    personal: "PERSONAL",
    creator_pro: "CREATOR_PRO",
    business_page: "PAGE",
    business: "BUSINESS",
    creator: "CREATOR",
    page: "PAGE",
    professional_mode: "PROFESSIONAL_MODE",
  };

  let accountType: CreatorAccountType | undefined;
  if (body.account_type !== undefined) {
    if (typeof body.account_type !== "string" || !ACCOUNT_TYPES.has(body.account_type.trim().toUpperCase())) {
      throw new EdgeHttpError(400, "INVALID_ACCOUNT_TYPE", "Invalid account_type");
    }
    accountType = body.account_type.trim().toUpperCase() as CreatorAccountType;
  } else if (body.account_kind !== undefined) {
    if (typeof body.account_kind !== "string") {
      throw new EdgeHttpError(400, "INVALID_ACCOUNT_TYPE", "Invalid account_kind");
    }
    const mappedKind = ACCOUNT_KIND_MAP[body.account_kind.trim().toLowerCase()];
    if (!mappedKind) {
      throw new EdgeHttpError(400, "INVALID_ACCOUNT_TYPE", "Invalid account_kind");
    }
    accountType = mappedKind;
  }

  let hashtags: string[] | undefined;
  if (body.hashtags !== undefined) {
    if (!Array.isArray(body.hashtags) || body.hashtags.length > 20) {
      throw new EdgeHttpError(400, "INVALID_REQUEST", "hashtags must be an array of at most 20 strings");
    }
    hashtags = body.hashtags.map((tag) => {
      if (typeof tag !== "string" || !tag.trim()) {
        throw new EdgeHttpError(400, "INVALID_REQUEST", "Each hashtag must be a non-empty string");
      }
      const clean = tag.trim().toLowerCase();
      return clean.startsWith("#") ? clean : `#${clean}`;
    });
  }

  const publishedAt = readOptionalString(body.published_at, "published_at", 64);
  if (publishedAt !== undefined && (!publishedAt || Number.isNaN(Date.parse(publishedAt)))) {
    throw new EdgeHttpError(400, "INVALID_REQUEST", "published_at must be a valid ISO-8601 date");
  }

  let zScore: number | undefined;
  if (body.z_score !== undefined) {
    if (typeof body.z_score !== "number" || !Number.isFinite(body.z_score)) {
      throw new EdgeHttpError(400, "INVALID_REQUEST", "z_score must be a finite number");
    }
    zScore = body.z_score;
  }

  let tmkPdqfHash: string | null | undefined;
  if (body.tmk_pdqf_hash !== undefined) {
    if (body.tmk_pdqf_hash === null) {
      tmkPdqfHash = null;
    } else if (typeof body.tmk_pdqf_hash === "string") {
      tmkPdqfHash = body.tmk_pdqf_hash.trim() || null;
    } else {
      throw new EdgeHttpError(400, "INVALID_REQUEST", "tmk_pdqf_hash must be a string or null");
    }
  }

  let pdqThumbnailHash: string | null | undefined;
  if (body.pdq_thumbnail_hash !== undefined) {
    if (body.pdq_thumbnail_hash === null) {
      pdqThumbnailHash = null;
    } else if (typeof body.pdq_thumbnail_hash === "string") {
      pdqThumbnailHash = body.pdq_thumbnail_hash.trim() || null;
    } else {
      throw new EdgeHttpError(400, "INVALID_REQUEST", "pdq_thumbnail_hash must be a string or null");
    }
  }

  let campaignId: string | null | undefined;
  if (body.campaign_id !== undefined) {
    if (body.campaign_id === null) {
      campaignId = null;
    } else if (typeof body.campaign_id === "string" && body.campaign_id.trim()) {
      campaignId = body.campaign_id.trim();
    } else {
      throw new EdgeHttpError(400, "INVALID_REQUEST", "campaign_id must be a non-empty string or null");
    }
  }

  return {
    platform,
    handle,
    account_type: accountType,
    external_video_id: readOptionalString(body.external_video_id, "external_video_id", 128),
    video_id: readOptionalString(body.video_id, "video_id", 128),
    caption: readOptionalString(body.caption, "caption", 2200),
    hashtags,
    published_at: publishedAt,
    views_count: readOptionalFiniteNonNegInt(body.views_count, "views_count"),
    likes_count: readOptionalFiniteNonNegInt(body.likes_count, "likes_count"),
    z_score: zScore,
    tmk_pdqf_hash: tmkPdqfHash,
    pdq_thumbnail_hash: pdqThumbnailHash,
    has_watermark: readOptionalBoolean(body.has_watermark, "has_watermark"),
    venue_attested: readOptionalBoolean(body.venue_attested, "venue_attested"),
    campaign_id: campaignId,
    is_sponsored: readOptionalBoolean(body.is_sponsored, "is_sponsored"),
    is_18_plus_alcohol: readOptionalBoolean(body.is_18_plus_alcohol, "is_18_plus_alcohol"),
    thumbnail_url: readOptionalString(body.thumbnail_url, "thumbnail_url", 500),
    stage_label: readOptionalString(body.stage_label, "stage_label", 80),
    prize_eligible: readOptionalBoolean(body.prize_eligible, "prize_eligible"),
  };
}

export function extractHashtagsFromCaption(caption: string, extraHashtags: readonly string[] = []): string[] {
  const tags = new Set<string>();
  for (const tag of extraHashtags) {
    const clean = tag.trim().toLowerCase();
    if (clean) {
      tags.add(clean.startsWith("#") ? clean : `#${clean}`);
    }
  }
  const matches = caption.match(/#[A-Za-z0-9_\u00C0-\u024F]+/g) ?? [];
  for (const match of matches) {
    tags.add(match.toLowerCase());
  }
  return [...tags];
}

export interface FiveLayerGateParams {
  hasValidTicket: boolean;
  handleOwnedByOtherUser: boolean;
  publishedAtIso: string;
  festivalWindow: FestivalWindowConfig;
  venueAttested: boolean;
  caption: string;
  hashtags: readonly string[];
  hasWatermark: boolean;
  requiresAdDisclosure: boolean;
  prizeEligible: boolean;
  tmkPdqfHash: string | null;
  pdqThumbnailHash: string | null;
  duplicateLineageOwnerMismatch: boolean;
  duplicateThumbnailMismatch: boolean;
  viewsCount: number | null;
  likesCount: number | null;
  zScore: number | null;
}

/**
 * Evaluates all 5 anti-fraud layers (docs/SPEC.md Section 9.2):
 * 1. ticket_ownership
 * 2. festival_window ([festival_open, close + 72h] + venue attestation)
 * 3. caption_hashtag (attribution tag, zero watermarks, #publicitate if sponsored)
 * 4. export_lineage (TMK+PDQF hash + secondary PDQ thumbnail check)
 * 5. anomaly_check (> 35% ratio or < 0.1% on > 50k spike or |z_score| > 3.5)
 */
export function runFiveLayerAntiFraud(params: FiveLayerGateParams): AntiFraudReport {
  const layer1Passed = params.hasValidTicket && !params.handleOwnedByOtherUser;
  const ticketLayer: AntiFraudLayerResult = {
    layer: "ticket_ownership",
    passed: layer1Passed,
    code: !params.hasValidTicket
      ? "NO_VALID_LINKED_TICKET"
      : params.handleOwnedByOtherUser
        ? "HANDLE_BOUND_TO_ANOTHER_TICKET"
        : "OK",
    message: layer1Passed
      ? "1:1 festival ticket ownership verified."
      : !params.hasValidTicket
        ? "Valid linked festival ticket is required."
        : "External handle is already bound to another festival ticket.",
  };

  const publishedMs = Date.parse(params.publishedAtIso);
  const withinWindow =
    Number.isFinite(publishedMs) &&
    publishedMs >= params.festivalWindow.openMs &&
    publishedMs <= params.festivalWindow.deadlineMs;
  const layer2Passed = withinWindow && params.venueAttested;
  const windowLayer: AntiFraudLayerResult = {
    layer: "festival_window",
    passed: layer2Passed,
    code: !withinWindow ? "OUTSIDE_FESTIVAL_WINDOW" : !params.venueAttested ? "MISSING_VENUE_ATTESTATION" : "OK",
    message: layer2Passed
      ? "Timestamp within [festival_open, close + 72h] and venue attested."
      : !withinWindow
        ? "Clip timestamp falls outside [festival_open, close + 72h]."
        : "Festival venue attestation is missing.",
    details: {
      published_at: params.publishedAtIso,
      festival_open: params.festivalWindow.openIso,
      deadline_close_plus_72h: new Date(params.festivalWindow.deadlineMs).toISOString(),
    },
  };

  const normalizedTags = extractHashtagsFromCaption(params.caption, params.hashtags);
  const hasFestivalTag = normalizedTags.some((tag) => FESTIVAL_ATTRIBUTION_TAGS.has(tag));
  const hasAdTag = normalizedTags.some((tag) => AD_DISCLOSURE_TAGS.has(tag));
  const layer3Passed =
    !params.hasWatermark && hasFestivalTag && (!params.requiresAdDisclosure || hasAdTag);
  const captionLayer: AntiFraudLayerResult = {
    layer: "caption_hashtag",
    passed: layer3Passed,
    code: params.hasWatermark
      ? "EXTERNAL_WATERMARK_DETECTED"
      : !hasFestivalTag
        ? "MISSING_HASHTAG_ATTRIBUTION"
        : params.requiresAdDisclosure && !hasAdTag
          ? "MISSING_AD_DISCLOSURE"
          : "OK",
    message: layer3Passed
      ? "Caption hashtag attribution and clean no-watermark check passed."
      : params.hasWatermark
        ? "Video watermark detected."
        : !hasFestivalTag
          ? "Caption must include festival attribution (#stagebuddy, #beachplease, or #costinesti)."
          : "Sponsored clips must disclose #publicitate or #ad upfront.",
    details: { hashtags: normalizedTags },
  };

  const hasValidTmkPdqf =
    typeof params.tmkPdqfHash === "string" && TMK_PDQF_RE.test(params.tmkPdqfHash.trim());
  const hasValidPdqThumb =
    params.pdqThumbnailHash === null || PDQ_THUMB_RE.test(params.pdqThumbnailHash.trim());
  const layer4Passed =
    (!params.prizeEligible || hasValidTmkPdqf) &&
    hasValidPdqThumb &&
    !params.duplicateLineageOwnerMismatch &&
    !params.duplicateThumbnailMismatch;
  const lineageLayer: AntiFraudLayerResult = {
    layer: "export_lineage",
    passed: layer4Passed,
    code: params.duplicateLineageOwnerMismatch
      ? "DUPLICATE_CLIP_LINEAGE"
      : params.duplicateThumbnailMismatch
        ? "DUPLICATE_THUMBNAIL_LINEAGE"
        : !hasValidTmkPdqf && params.prizeEligible
          ? "MISSING_EXPORT_LINEAGE"
          : !hasValidPdqThumb
            ? "INVALID_PDQ_THUMBNAIL_HASH"
            : "OK",
    message: layer4Passed
      ? "Tab 1 TMK+PDQF export lineage verified."
      : params.duplicateLineageOwnerMismatch
        ? "TMK+PDQF hash already belongs to another creator."
        : params.duplicateThumbnailMismatch
          ? "Secondary PDQ thumbnail hash collides with an existing entry."
          : "Mandatory Tab 1 TMK+PDQF export lineage hash missing or invalid.",
  };

  let anomalyCode = "OK";
  let ratio: number | null = null;
  if (params.viewsCount !== null && params.likesCount !== null) {
    if (params.viewsCount === 0 && params.likesCount > 0) {
      anomalyCode = "LIKES_WITHOUT_VIEWS_ANOMALY";
      ratio = 1;
    } else if (params.viewsCount > 0) {
      ratio = params.likesCount / params.viewsCount;
      if (ratio > MAX_ALLOWED_LIKE_VIEW_RATIO) {
        anomalyCode = "HIGH_ENGAGEMENT_RATIO_ANOMALY";
      } else if (params.viewsCount > SPIKE_VIEW_THRESHOLD && ratio < MIN_SPIKE_LIKE_VIEW_RATIO) {
        anomalyCode = "VIEW_SPIKE_LOW_ENGAGEMENT_ANOMALY";
      }
    }
  }
  if (anomalyCode === "OK" && params.zScore !== null && Math.abs(params.zScore) > MAX_ABS_Z_SCORE) {
    anomalyCode = "SMM_Z_SCORE_ANOMALY";
  }

  const layer5Passed = anomalyCode === "OK";
  const anomalyLayer: AntiFraudLayerResult = {
    layer: "anomaly_check",
    passed: layer5Passed,
    code: anomalyCode,
    message: layer5Passed
      ? "Engagement ratio and velocity within organic bounds."
      : "Engagement anomaly detected; routed calmly to automated review.",
    details: {
      views_count: params.viewsCount,
      likes_count: params.likesCount,
      like_view_ratio: ratio !== null ? Number(ratio.toFixed(6)) : null,
      z_score: params.zScore,
    },
  };

  const layers: Record<AntiFraudLayerName, AntiFraudLayerResult> = {
    ticket_ownership: ticketLayer,
    festival_window: windowLayer,
    caption_hashtag: captionLayer,
    export_lineage: lineageLayer,
    anomaly_check: anomalyLayer,
  };

  const failedLayers = (Object.keys(layers) as AntiFraudLayerName[]).filter((name) => !layers[name].passed);
  const passed = failedLayers.length === 0;

  return {
    passed,
    status: passed ? "VERIFIED" : "QUARANTINED_REVIEW",
    status_label: passed
      ? { ro: "Verificat", en: "Verified" }
      : { ro: "Verificare automată în curs", en: "Under review" },
    shaming: false,
    failed_layers: failedLayers,
    layers,
  };
}
