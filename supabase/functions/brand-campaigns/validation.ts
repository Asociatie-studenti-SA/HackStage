/**
 * Strict request-body & compliance validators for the Tier 6 "Colaborări"
 * Edge Functions (docs/SPEC.md Section 11).
 */

import { EdgeHttpError } from "./http.ts";
import type {
  AudioChoice,
  BookmarkAction,
  CampaignPlatformFilter,
  EscrowCheckpoint,
  PayoutRail,
  TaxRegime,
} from "./types.ts";

const ID_PATTERN = /^[a-z0-9_-]{4,64}$/i;
const HANDLE_PATTERN = /^@?[a-z0-9._-]{2,64}$/i;
const BIO_CODE_PATTERN = /^SB-[A-Z0-9]{4}$/;

const FORBIDDEN_SELF_DECLARED_AGE_KEYS = new Set([
  "is_adult",
  "is_18_plus",
  "am_18_ani",
  "self_declared_18_plus",
  "age_confirmed",
  "confirm_18",
]);

const GREENWASHING_PATTERNS: readonly RegExp[] = [
  /\b100%\s*(?:eco|ecologic|green|verde|carbon\s*neutral|sustenabil)\b/i,
  /\bzero\s*emisii\s*garantat\b/i,
  /\bclimate\s*positive\s*certified\b/i,
  /\bcompletely\s*plastic\s*free\b/i,
];

function assertSafeBodyKeys(obj: Record<string, unknown>, allowed: ReadonlySet<string>): void {
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_SELF_DECLARED_AGE_KEYS.has(key)) {
      throw new EdgeHttpError(
        400,
        "SELF_DECLARED_AGE_FORBIDDEN",
        "EU DSA Art. 28 forbids self-declared 18+ flags; double-blind age_tier from linked ticket is required",
      );
    }
    if (!allowed.has(key)) {
      throw new EdgeHttpError(400, "UNKNOWN_FIELD", `Unknown field: ${key}`, { field: key });
    }
  }
}

export function requireEntityId(value: unknown, field = "id"): string {
  if (typeof value !== "string" || !ID_PATTERN.test(value.trim())) {
    throw new EdgeHttpError(400, `INVALID_${field.toUpperCase()}`);
  }
  return value.trim();
}

export function normalizePlatformFilter(raw: string | null): CampaignPlatformFilter {
  if (!raw || !raw.trim()) {
    return "all";
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === "all" || normalized === "toate") {
    return "all";
  }
  if (normalized === "tiktok" || normalized === "instagram" || normalized === "youtube") {
    return normalized;
  }
  throw new EdgeHttpError(400, "INVALID_PLATFORM_FILTER", "Supported: all|toate|tiktok|instagram|youtube");
}

export function normalizeYouTubeHandle(raw: unknown): string {
  if (typeof raw !== "string" || !HANDLE_PATTERN.test(raw.trim())) {
    throw new EdgeHttpError(400, "INVALID_YOUTUBE_HANDLE", "Handle must look like @creator");
  }
  const trimmed = raw.trim().toLowerCase();
  return trimmed.startsWith("@") ? trimmed : `@${trimmed}`;
}

const BOOKMARK_KEYS = new Set(["campaign_id", "action"]);

export function validateBookmarkBody(body: Record<string, unknown>): {
  campaignId: string;
  action: BookmarkAction;
} {
  assertSafeBodyKeys(body, BOOKMARK_KEYS);
  const campaignId = requireEntityId(body.campaign_id, "campaign_id");
  const rawAction = body.action ?? "toggle";
  if (rawAction !== "save" && rawAction !== "unsave" && rawAction !== "toggle") {
    throw new EdgeHttpError(400, "INVALID_ACTION", "action must be save, unsave, or toggle");
  }
  return { campaignId, action: rawAction };
}

const YOUTUBE_KEYS = new Set(["action", "handle", "bio_code", "challenge_id"]);

export function validateYouTubeVerifyBody(body: Record<string, unknown>): {
  action: "challenge" | "verify";
  handle: string;
  bioCode?: string;
  challengeId?: string;
} {
  assertSafeBodyKeys(body, YOUTUBE_KEYS);
  const action = body.action ?? "challenge";
  if (action !== "challenge" && action !== "verify") {
    throw new EdgeHttpError(400, "INVALID_ACTION", "action must be challenge or verify");
  }
  const handle = normalizeYouTubeHandle(body.handle);

  let bioCode: string | undefined;
  if (body.bio_code !== undefined) {
    if (typeof body.bio_code !== "string" || !BIO_CODE_PATTERN.test(body.bio_code.trim().toUpperCase())) {
      throw new EdgeHttpError(400, "INVALID_BIO_CODE", "bio_code must match SB-XXXX");
    }
    bioCode = body.bio_code.trim().toUpperCase();
  }

  let challengeId: string | undefined;
  if (body.challenge_id !== undefined) {
    challengeId = requireEntityId(body.challenge_id, "challenge_id");
  }

  return { action, handle, bioCode, challengeId };
}

const CLAIM_KEYS = new Set(["campaign_id", "audio_choice", "audio_tier", "video_id"]);

export function validateCampaignClaimBody(body: Record<string, unknown>): {
  campaignId: string;
  audioChoice: AudioChoice;
  videoId?: string;
} {
  assertSafeBodyKeys(body, CLAIM_KEYS);
  const campaignId = requireEntityId(body.campaign_id, "campaign_id");

  if (body.audio_tier !== undefined) {
    if (body.audio_tier !== "TIER_A_BRAND_AD" && body.audio_tier !== "ORIGINAL_MIC_VOICE_ONLY") {
      throw new EdgeHttpError(
        400,
        "INVALID_COMMERCIAL_AUDIO",
        "Commercial campaigns only allow TIER_A_BRAND_AD or Original Mic / Voice Only",
      );
    }
  }

  const rawAudio = body.audio_choice ?? body.audio_tier ?? "TIER_A_BRAND_AD";
  if (rawAudio !== "TIER_A_BRAND_AD" && rawAudio !== "ORIGINAL_MIC_VOICE_ONLY") {
    throw new EdgeHttpError(
      400,
      "INVALID_COMMERCIAL_AUDIO",
      "Commercial campaigns only allow TIER_A_BRAND_AD or ORIGINAL_MIC_VOICE_ONLY",
    );
  }

  let videoId: string | undefined;
  if (body.video_id !== undefined && body.video_id !== null) {
    videoId = requireEntityId(body.video_id, "video_id");
  }

  return { campaignId, audioChoice: rawAudio, videoId };
}

const ESCROW_KEYS = new Set([
  "action",
  "claim_id",
  "caption",
  "hashtags",
  "brand_content_toggle",
  "detected_brands",
  "video_id",
  "checkpoint",
  "tag_still_present",
  "payout_rail",
  "tax_regime",
  "views_verified",
  "gross_amount_bani",
]);

export type ValidatedEscrowAction =
  | {
      action: "submit_deliverable";
      claimId: string;
      caption: string;
      hashtags: string[];
      brandContentToggle: boolean;
      detectedBrands: string[];
      videoId?: string;
    }
  | {
      action: "checkpoint";
      claimId: string;
      checkpoint: EscrowCheckpoint;
      tagStillPresent: boolean;
    }
  | {
      action: "settle";
      claimId: string;
      payoutRail: PayoutRail;
      taxRegime: TaxRegime;
      viewsVerified?: number;
      grossAmountBani?: number;
    };

export function validateEscrowBody(body: Record<string, unknown>): ValidatedEscrowAction {
  assertSafeBodyKeys(body, ESCROW_KEYS);
  const claimId = requireEntityId(body.claim_id, "claim_id");
  const action = body.action;

  if (action === "submit_deliverable") {
    if (typeof body.caption !== "string" || !body.caption.trim()) {
      throw new EdgeHttpError(400, "INVALID_CAPTION");
    }
    const hashtags = Array.isArray(body.hashtags)
      ? body.hashtags.filter((t): t is string => typeof t === "string" && t.trim().length > 0).map((t) => t.trim())
      : [];
    const brandContentToggle = body.brand_content_toggle === true;
    const detectedBrands = Array.isArray(body.detected_brands)
      ? body.detected_brands
          .filter((b): b is string => typeof b === "string" && b.trim().length > 0)
          .map((b) => b.trim().toLowerCase())
      : [];
    const videoId =
      typeof body.video_id === "string" && body.video_id.trim()
        ? requireEntityId(body.video_id, "video_id")
        : undefined;
    return {
      action: "submit_deliverable",
      claimId,
      caption: body.caption.trim(),
      hashtags,
      brandContentToggle,
      detectedBrands,
      videoId,
    };
  }

  if (action === "checkpoint") {
    if (body.checkpoint !== "T24" && body.checkpoint !== "T48" && body.checkpoint !== "T72") {
      throw new EdgeHttpError(400, "INVALID_CHECKPOINT", "checkpoint must be T24, T48, or T72");
    }
    const tagStillPresent = body.tag_still_present !== false;
    return { action: "checkpoint", claimId, checkpoint: body.checkpoint, tagStillPresent };
  }

  if (action === "settle") {
    if (body.payout_rail !== "wristband" && body.payout_rail !== "stripe" && body.payout_rail !== "iban") {
      throw new EdgeHttpError(400, "INVALID_PAYOUT_RAIL", "payout_rail must be wristband, stripe, or iban");
    }
    const taxRegime = body.tax_regime ?? "individual";
    if (taxRegime !== "individual" && taxRegime !== "pfa_srl") {
      throw new EdgeHttpError(400, "INVALID_TAX_REGIME", "tax_regime must be individual or pfa_srl");
    }
    let viewsVerified: number | undefined;
    if (body.views_verified !== undefined) {
      if (typeof body.views_verified !== "number" || !Number.isFinite(body.views_verified) || body.views_verified < 0) {
        throw new EdgeHttpError(400, "INVALID_VIEWS_VERIFIED");
      }
      viewsVerified = Math.floor(body.views_verified);
    }
    let grossAmountBani: number | undefined;
    if (body.gross_amount_bani !== undefined) {
      if (
        typeof body.gross_amount_bani !== "number" ||
        !Number.isInteger(body.gross_amount_bani) ||
        body.gross_amount_bani <= 0
      ) {
        throw new EdgeHttpError(400, "INVALID_GROSS_AMOUNT");
      }
      grossAmountBani = body.gross_amount_bani;
    }
    return {
      action: "settle",
      claimId,
      payoutRail: body.payout_rail,
      taxRegime,
      viewsVerified,
      grossAmountBani,
    };
  }

  throw new EdgeHttpError(400, "INVALID_ACTION", "action must be submit_deliverable, checkpoint, or settle");
}

export function hasDisclosureHashtags(caption: string, hashtags: readonly string[]): boolean {
  const combined = `${caption} ${hashtags.join(" ")}`.toLowerCase();
  return combined.includes("#publicitate") || combined.includes("#ad");
}

export function hasGreenwashingClaim(caption: string): boolean {
  return GREENWASHING_PATTERNS.some((pattern) => pattern.test(caption));
}

export function findCompetitorConflicts(
  detectedBrands: readonly string[],
  competitorExclusions: readonly string[],
): string[] {
  const exclusionSet = new Set(competitorExclusions.map((c) => c.trim().toLowerCase()).filter(Boolean));
  const conflicts: string[] = [];
  for (const detected of detectedBrands) {
    const normalized = detected.trim().toLowerCase();
    if (exclusionSet.has(normalized)) {
      conflicts.push(normalized);
    }
  }
  return conflicts;
}

export function decodeJwtClaimsUnsafe(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/") + "===".slice((parts[1].length + 3) % 4);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
