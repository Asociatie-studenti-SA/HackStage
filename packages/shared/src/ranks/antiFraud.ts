/**
 * Tier 4 5-layer anti-fraud pipeline (docs/SPEC.md Section 9.2).
 *
 * Layers:
 *   1. `ticket_ownership`: 1:1 VALID ticket + Creator Pro/Page account check
 *   2. `festival_window`: `[festivalOpenAt, festivalCloseAt + 72h]` + venue attestation
 *   3. `hashtag_attribution`: caption/hashtags attribution + #publicitate disclosure + no watermarks
 *   4. `export_lineage`: StageBuddy Tab 1 `TMK+PDQF` hash (+ PDQ thumbnail secondary guard)
 *   5. `anomaly_check`: likes/views ratio `> 35%` OR `< 0.1%` on `> 50,000` views spike (+ Z-score)
 *
 * All flagged entries route calmly to `QUARANTINED_REVIEW` with zero shaming copy.
 */

import type { I18nText } from "../i18n/index.ts";

export const FRAUD_STATUSES = ["VERIFIED", "QUARANTINED_REVIEW", "REJECTED"] as const;
export type FraudStatus = (typeof FRAUD_STATUSES)[number];

export const ANTI_FRAUD_LAYERS = [
  "ticket_ownership",
  "festival_window",
  "hashtag_attribution",
  "export_lineage",
  "anomaly_check",
] as const;
export type AntiFraudLayerId = (typeof ANTI_FRAUD_LAYERS)[number];

export const ANTI_FRAUD_REASONS = [
  "missing_valid_ticket",
  "unverified_external_ownership",
  "creator_pro_required",
  "outside_festival_window",
  "missing_venue_attestation",
  "missing_hashtag_attribution",
  "missing_sponsored_disclosure",
  "watermark_detected",
  "missing_export_lineage",
  "pdq_thumbnail_mismatch",
  "likes_ratio_above_35pct",
  "views_spike_low_engagement",
  "z_score_spike",
] as const;
export type AntiFraudFailureReason = (typeof ANTI_FRAUD_REASONS)[number];

export const ANTI_FRAUD_THRESHOLDS = Object.freeze({
  postFestivalGraceHours: 72,
  maxLikesViewsRatio: 0.35,
  minLikesViewsRatioOnSpike: 0.001,
  spikeViewsThreshold: 50_000,
  maxZScore: 3.5,
  minLineageHashLength: 8,
} as const);

export const DEFAULT_FESTIVAL_HASHTAGS: readonly string[] = Object.freeze([
  "#stagebuddy",
  "#beachplease",
  "#costinesti",
  "#festival",
]);

export const CALM_REVIEW_NOTICE: I18nText = Object.freeze({
  ro: "Verificare automată în curs",
  en: "Automated review in progress",
});

export const CALM_REVIEW_DETAIL: I18nText = Object.freeze({
  ro: "Clipul tău este în verificare automată și va reveni în clasament imediat ce confirmăm datele.",
  en: "Your clip is undergoing an automated check and will appear in rankings once verified.",
});

export type AntiFraudPlatform = "inapp" | "tiktok" | "instagram" | "youtube" | "facebook";

export interface EngagementAnomalyInput {
  readonly views: number;
  readonly likes: number;
  readonly zScore?: number | null;
  readonly maxZScore?: number;
}

export interface EngagementAnomalyResult {
  readonly passed: boolean;
  readonly status: Extract<FraudStatus, "VERIFIED" | "QUARANTINED_REVIEW">;
  readonly likesViewsRatio: number;
  readonly reasons: readonly AntiFraudFailureReason[];
}

export interface ClipAntiFraudInput {
  readonly platform: AntiFraudPlatform;
  readonly prizeEligible?: boolean;
  // Layer 1: 1:1 ticket-bound OAuth ownership
  readonly hasValidTicket: boolean;
  readonly ticketBoundExternalAccount: boolean;
  readonly creatorProEligible?: boolean;
  // Layer 2: [festivalOpenAt, festivalCloseAt + 72h] + venue attestation
  readonly createdAtIso: string;
  readonly festivalOpenAtIso: string;
  readonly festivalCloseAtIso: string;
  readonly venueAttested: boolean;
  // Layer 3: caption #hashtag attribution + disclosure + watermark guard
  readonly caption: string;
  readonly hashtags?: readonly string[];
  readonly requiredHashtags?: readonly string[];
  readonly isSponsored?: boolean;
  readonly hasVideoWatermark?: boolean;
  // Layer 4: Tab 1 Export Lineage (TMK+PDQF + secondary PDQ thumbnail guard)
  readonly stagebuddyVideoId?: string | null;
  readonly tmkPdqfHash?: string | null;
  readonly pdqThumbnailHash?: string | null;
  readonly pdqThumbnailMismatch?: boolean;
  // Layer 5: Ratio & Z-score spike metrics
  readonly views: number;
  readonly likes: number;
  readonly zScore?: number | null;
  readonly maxZScore?: number;
}

export interface LayerCheckOutcome {
  readonly passed: boolean;
  readonly reasons: readonly AntiFraudFailureReason[];
}

export interface ClipAntiFraudResult {
  readonly status: Extract<FraudStatus, "VERIFIED" | "QUARANTINED_REVIEW">;
  readonly passed: boolean;
  readonly failedLayers: readonly AntiFraudLayerId[];
  readonly reasons: readonly AntiFraudFailureReason[];
  readonly layers: Readonly<Record<AntiFraudLayerId, LayerCheckOutcome>>;
  readonly metrics: {
    readonly views: number;
    readonly likes: number;
    readonly likesViewsRatio: number;
    readonly zScore: number | null;
  };
  readonly calmNotice: I18nText | null;
  readonly calmDetail: I18nText | null;
}

function assertNonNegativeFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} must be a finite non-negative number`);
  }
}

function parseTimestampMs(iso: string, label: string): number {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) {
    throw new RangeError(`Invalid ${label} timestamp: ${iso}`);
  }
  return ms;
}

function normalizeTag(tag: string): string {
  const trimmed = tag.trim().toLowerCase();
  return trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
}

function extractNormalizedHashtags(caption: string, hashtags: readonly string[] = []): Set<string> {
  const result = new Set<string>();
  for (const tag of hashtags) {
    if (tag.trim().length > 0) result.add(normalizeTag(tag));
  }
  for (const match of caption.matchAll(/#[\p{L}\p{N}_]+/gu)) {
    result.add(match[0].toLowerCase());
  }
  return result;
}

function hasValidLineageHash(hash: string | null | undefined): boolean {
  return typeof hash === "string" && hash.trim().length >= ANTI_FRAUD_THRESHOLDS.minLineageHashLength;
}

/**
 * Layer 5: SMM-panel engagement ratio & Z-score check.
 * Routes `likes / views > 0.35` OR (`views > 50_000` AND `likes / views < 0.001`)
 * OR `zScore > maxZScore` calmly to `QUARANTINED_REVIEW`.
 */
export function evaluateEngagementAnomaly(input: EngagementAnomalyInput): EngagementAnomalyResult {
  assertNonNegativeFinite(input.views, "views");
  assertNonNegativeFinite(input.likes, "likes");

  const reasons: AntiFraudFailureReason[] = [];
  let likesViewsRatio = 0;

  if (input.views === 0) {
    if (input.likes > 0) {
      likesViewsRatio = Number.POSITIVE_INFINITY;
      reasons.push("likes_ratio_above_35pct");
    }
  } else {
    likesViewsRatio = input.likes / input.views;
    if (likesViewsRatio > ANTI_FRAUD_THRESHOLDS.maxLikesViewsRatio) {
      reasons.push("likes_ratio_above_35pct");
    }
    if (
      input.views > ANTI_FRAUD_THRESHOLDS.spikeViewsThreshold &&
      likesViewsRatio < ANTI_FRAUD_THRESHOLDS.minLikesViewsRatioOnSpike
    ) {
      reasons.push("views_spike_low_engagement");
    }
  }

  const maxZScore = input.maxZScore ?? ANTI_FRAUD_THRESHOLDS.maxZScore;
  if (input.zScore !== undefined && input.zScore !== null) {
    if (!Number.isFinite(input.zScore)) {
      throw new RangeError("zScore must be a finite number");
    }
    if (input.zScore > maxZScore) {
      reasons.push("z_score_spike");
    }
  }

  const passed = reasons.length === 0;
  return {
    passed,
    status: passed ? "VERIFIED" : "QUARANTINED_REVIEW",
    likesViewsRatio,
    reasons,
  };
}

function checkLayer1Ownership(input: ClipAntiFraudInput): LayerCheckOutcome {
  const reasons: AntiFraudFailureReason[] = [];
  if (!input.hasValidTicket) reasons.push("missing_valid_ticket");
  if (input.platform !== "inapp" && !input.ticketBoundExternalAccount) {
    reasons.push("unverified_external_ownership");
  }
  const requiresCreatorPro = input.platform === "instagram" || input.platform === "facebook";
  if (requiresCreatorPro && input.creatorProEligible === false) {
    reasons.push("creator_pro_required");
  }
  return { passed: reasons.length === 0, reasons };
}

function checkLayer2Window(input: ClipAntiFraudInput): LayerCheckOutcome {
  const reasons: AntiFraudFailureReason[] = [];
  const createdMs = parseTimestampMs(input.createdAtIso, "createdAtIso");
  const openMs = parseTimestampMs(input.festivalOpenAtIso, "festivalOpenAtIso");
  const closeMs = parseTimestampMs(input.festivalCloseAtIso, "festivalCloseAtIso");
  if (closeMs < openMs) {
    throw new RangeError("festivalCloseAtIso must not precede festivalOpenAtIso");
  }
  const graceEndMs = closeMs + ANTI_FRAUD_THRESHOLDS.postFestivalGraceHours * 60 * 60 * 1000;
  if (createdMs < openMs || createdMs > graceEndMs) {
    reasons.push("outside_festival_window");
  }
  if (!input.venueAttested) {
    reasons.push("missing_venue_attestation");
  }
  return { passed: reasons.length === 0, reasons };
}

function checkLayer3Attribution(input: ClipAntiFraudInput): LayerCheckOutcome {
  const reasons: AntiFraudFailureReason[] = [];
  const tags = extractNormalizedHashtags(input.caption, input.hashtags);
  const acceptedTags = (input.requiredHashtags ?? DEFAULT_FESTIVAL_HASHTAGS).map(normalizeTag);
  const hasAttribution = acceptedTags.some((tag) => tags.has(tag));
  if (!hasAttribution) {
    reasons.push("missing_hashtag_attribution");
  }
  if (input.isSponsored && (!tags.has("#publicitate") || !tags.has("#ad"))) {
    reasons.push("missing_sponsored_disclosure");
  }
  if (input.hasVideoWatermark === true) {
    reasons.push("watermark_detected");
  }
  return { passed: reasons.length === 0, reasons };
}

function checkLayer4Lineage(input: ClipAntiFraudInput): LayerCheckOutcome {
  const reasons: AntiFraudFailureReason[] = [];
  const prizeEligible = input.prizeEligible ?? true;
  if (input.platform === "inapp") {
    if (!input.stagebuddyVideoId && !hasValidLineageHash(input.tmkPdqfHash)) {
      reasons.push("missing_export_lineage");
    }
  } else if (prizeEligible) {
    const hasTmk = hasValidLineageHash(input.tmkPdqfHash);
    if (!hasTmk) {
      reasons.push("missing_export_lineage");
    }
  }
  if (input.pdqThumbnailMismatch === true) {
    reasons.push("pdq_thumbnail_mismatch");
  }
  return { passed: reasons.length === 0, reasons };
}

/**
 * Evaluates all 5 anti-fraud layers for a StageBuddy or external leaderboard clip.
 * Never returns shaming language; anomalies route cleanly to `QUARANTINED_REVIEW`.
 */
export function evaluateClipAntiFraud(input: ClipAntiFraudInput): ClipAntiFraudResult {
  const layer1 = checkLayer1Ownership(input);
  const layer2 = checkLayer2Window(input);
  const layer3 = checkLayer3Attribution(input);
  const layer4 = checkLayer4Lineage(input);
  const anomaly = evaluateEngagementAnomaly({
    views: input.views,
    likes: input.likes,
    zScore: input.zScore,
    maxZScore: input.maxZScore,
  });
  const layer5: LayerCheckOutcome = { passed: anomaly.passed, reasons: anomaly.reasons };

  const layers: Record<AntiFraudLayerId, LayerCheckOutcome> = {
    ticket_ownership: layer1,
    festival_window: layer2,
    hashtag_attribution: layer3,
    export_lineage: layer4,
    anomaly_check: layer5,
  };

  const failedLayers = ANTI_FRAUD_LAYERS.filter((layer) => !layers[layer].passed);
  const reasons = failedLayers.flatMap((layer) => layers[layer].reasons);
  const passed = failedLayers.length === 0;

  return {
    status: passed ? "VERIFIED" : "QUARANTINED_REVIEW",
    passed,
    failedLayers,
    reasons,
    layers,
    metrics: {
      views: input.views,
      likes: input.likes,
      likesViewsRatio: anomaly.likesViewsRatio,
      zScore: input.zScore ?? null,
    },
    calmNotice: passed ? null : CALM_REVIEW_NOTICE,
    calmDetail: passed ? null : CALM_REVIEW_DETAIL,
  };
}
