/**
 * Pure TypeScript WBT & Artist Manager Swipe Engine.
 * Zero runtime dependencies: runs identically in Next.js and `node --test`.
 */

import {
  ALLOWED_STUDIO_ROLES,
  CONTENT_LIMITS,
  ENABLED_TIERS,
  type AppRole,
  type EditVideoResponse,
  type RecutVibeRequest,
  type StudioRole,
  type StudioVideoClip,
  type SwipeDirection,
  type SwipeStatus,
} from "./types.ts";

export const MIN_SWIPE_USABILITY_SCORE = 78;

export const SWIPE_DIRECTION_TO_STATUS: Readonly<Record<SwipeDirection, SwipeStatus>> = Object.freeze({
  right: "APPROVED_ARTIST_QUEUE",
  up: "RECUT_REQUESTED",
  left: "ARCHIVED",
});

export const ALLOWED_SWIPE_TRANSITIONS: Readonly<Record<SwipeStatus, readonly SwipeStatus[]>> =
  Object.freeze({
    PENDING: ["APPROVED_ARTIST_QUEUE", "RECUT_REQUESTED", "ARCHIVED"],
    APPROVED_ARTIST_QUEUE: [],
    RECUT_REQUESTED: ["PENDING"],
    ARCHIVED: [],
  });

export type EligibilityRejectionReason =
  | "SCORE_BELOW_THRESHOLD"
  | "OPT_IN_REQUIRED"
  | "PR_SAFETY_FLAGGED"
  | "VIDEO_NOT_READY";

export interface EligibilityResult {
  readonly eligible: boolean;
  readonly reasons: readonly EligibilityRejectionReason[];
}

export type ClipEligibilityInput = Pick<
  StudioVideoClip,
  "usability_score" | "artist_pool_opt_in" | "pr_safety_flag" | "status"
>;

export function canAccessStudio(role: unknown): role is StudioRole {
  return (
    typeof role === "string" &&
    (ALLOWED_STUDIO_ROLES as readonly string[]).includes(role)
  );
}

/**
 * Strictly enforces docs/SPEC.md & WBT Swipe Deck rules:
 * `usability_score >= 78 && artist_pool_opt_in && !pr_safety_flag`
 * (and `status === "READY"` whenever `status` is supplied).
 */
export function evaluateClipEligibility(clip: ClipEligibilityInput): EligibilityResult {
  const reasons: EligibilityRejectionReason[] = [];

  if (
    typeof clip.usability_score !== "number" ||
    !Number.isFinite(clip.usability_score) ||
    clip.usability_score < MIN_SWIPE_USABILITY_SCORE
  ) {
    reasons.push("SCORE_BELOW_THRESHOLD");
  }

  if (clip.artist_pool_opt_in !== true) {
    reasons.push("OPT_IN_REQUIRED");
  }

  if (clip.pr_safety_flag !== false) {
    reasons.push("PR_SAFETY_FLAGGED");
  }

  if (clip.status !== undefined && clip.status !== "READY") {
    reasons.push("VIDEO_NOT_READY");
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}

export function isClipEligible(clip: ClipEligibilityInput): boolean {
  return evaluateClipEligibility(clip).eligible;
}

export function filterEligibleClips<T extends ClipEligibilityInput>(clips: readonly T[]): T[] {
  return clips.filter((clip) => isClipEligible(clip));
}

export function getPendingSwipeDeck(clips: readonly StudioVideoClip[]): StudioVideoClip[] {
  return clips
    .filter((clip) => isClipEligible(clip) && clip.swipe_status === "PENDING")
    .sort((a, b) => {
      if (b.usability_score !== a.usability_score) {
        return b.usability_score - a.usability_score;
      }
      return Date.parse(b.created_at) - Date.parse(a.created_at);
    });
}

export function getApprovedArtistQueue(clips: readonly StudioVideoClip[]): StudioVideoClip[] {
  return clips.filter(
    (clip) => isClipEligible(clip) && clip.swipe_status === "APPROVED_ARTIST_QUEUE",
  );
}

export function getRecutRequestedClips(clips: readonly StudioVideoClip[]): StudioVideoClip[] {
  return clips.filter((clip) => clip.swipe_status === "RECUT_REQUESTED");
}

export function getArchivedClips(clips: readonly StudioVideoClip[]): StudioVideoClip[] {
  return clips.filter((clip) => clip.swipe_status === "ARCHIVED");
}

export interface ExcludedClipDiagnostic {
  readonly clip: StudioVideoClip;
  readonly reasons: readonly EligibilityRejectionReason[];
}

export function getExcludedClipDiagnostics(
  clips: readonly StudioVideoClip[],
): ExcludedClipDiagnostic[] {
  const excluded: ExcludedClipDiagnostic[] = [];
  for (const clip of clips) {
    const check = evaluateClipEligibility(clip);
    if (!check.eligible) {
      excluded.push({ clip, reasons: check.reasons });
    }
  }
  return excluded;
}

export function formatFanCreditHandle(authorHandle: string): string {
  const trimmed = authorHandle.trim().replace(/^@+/, "");
  return trimmed.length > 0 ? `@${trimmed}` : "@stagebuddy.fan";
}

export function resolveCampaignIdForTiers(
  campaignId: string | null | undefined,
  enabledTiers: readonly number[] = ENABLED_TIERS,
): string | null {
  return enabledTiers.includes(6) && campaignId ? campaignId : null;
}

export function canTransitionSwipeStatus(from: SwipeStatus, to: SwipeStatus): boolean {
  return ALLOWED_SWIPE_TRANSITIONS[from].includes(to);
}

export function buildRecutVibeRequest(
  clip: Pick<StudioVideoClip, "raw_storage_path" | "trend_id" | "campaign_id">,
  targetTrendId?: string,
  enabledTiers: readonly number[] = ENABLED_TIERS,
): RecutVibeRequest {
  const rawPath = clip.raw_storage_path.trim();
  if (!rawPath) {
    throw new Error("raw_storage_path is required to invoke /v1/recut-vibe");
  }
  const resolvedTrend = (targetTrendId ?? "").trim() || pickAlternativeTrendId(clip.trend_id);
  return {
    raw_storage_path: rawPath,
    target_trend_id: resolvedTrend,
    campaign_id: resolveCampaignIdForTiers(clip.campaign_id, enabledTiers),
  };
}

const KNOWN_TREND_IDS = [
  "trend-squad-01",
  "trend-dance-02",
  "trend-food-03",
  "trend-night-04",
  "trend-recap-05",
] as const;

export function pickAlternativeTrendId(currentTrendId: string): string {
  const idx = (KNOWN_TREND_IDS as readonly string[]).indexOf(currentTrendId);
  if (idx === -1) return KNOWN_TREND_IDS[0];
  return KNOWN_TREND_IDS[(idx + 1) % KNOWN_TREND_IDS.length] ?? KNOWN_TREND_IDS[0];
}

export function buildSandboxRecutResponse(
  request: RecutVibeRequest,
  clip?: Pick<StudioVideoClip, "audio_tier" | "usability_score" | "caption" | "hashtags">,
): EditVideoResponse {
  const slug = request.target_trend_id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "recut";
  const pathToken =
    request.raw_storage_path
      .split("/")
      .pop()
      ?.replace(/[^a-zA-Z0-9_-]/g, "")
      .slice(0, 18) || "clip";
  const jobId = `job_recut_${pathToken}_${slug}`;
  const disclosureLocked = Boolean(request.campaign_id);
  const baseTags = (clip?.hashtags ?? ["#stagebuddy", "#beachplease"]).slice(
    0,
    CONTENT_LIMITS.maxHashtags,
  );
  const hashtags = disclosureLocked
    ? Array.from(new Set([...CONTENT_LIMITS.disclosureHashtags, ...baseTags])).slice(
        0,
        CONTENT_LIMITS.maxHashtags,
      )
    : baseTags;

  return {
    job_id: jobId,
    status: "READY",
    r2_mp4_url: `https://cdn.stagebuddy.ro/edited/${jobId}.mp4`,
    preview_3s_window: { start_sec: 0, end_sec: CONTENT_LIMITS.previewLoopSec },
    usability_score: Math.max(clip?.usability_score ?? 84, MIN_SWIPE_USABILITY_SCORE),
    pr_safety_flag: false,
    audio_tier: disclosureLocked ? "TIER_A_BRAND_AD" : (clip?.audio_tier ?? "TIER_A_GLOBAL"),
    sidecar_json: {
      caption: clip?.caption || `Re-cut pe ${request.target_trend_id} la Costinești`,
      hashtags,
      burn_into_video: false,
      disclosure_locked: disclosureLocked,
    },
    render_plan: {
      real_footage_ratio: 0.72,
      broll_ratio: 0.28,
      safe_box: CONTENT_LIMITS.safeBox,
      lufs_target: CONTENT_LIMITS.lufsTarget,
      cuts: [
        { start_sec: 0.0, end_sec: 1.5, source: "user", beat_offset_ms: -45 },
        { start_sec: 1.5, end_sec: 3.0, source: "user", beat_offset_ms: -33 },
        { start_sec: 3.0, end_sec: 5.5, source: "broll", beat_offset_ms: -50 },
        { start_sec: 5.5, end_sec: 10.0, source: "user", beat_offset_ms: -40 },
      ],
    },
    latency_ms: 8400,
  };
}

export interface SwipeCommand {
  readonly clipId: string;
  readonly direction: SwipeDirection;
  readonly actorRole: AppRole | string | null | undefined;
  readonly targetTrendId?: string;
  readonly decidedAt?: string;
  readonly enabledTiers?: readonly number[];
  readonly recutResult?: EditVideoResponse | null;
}

export interface SwipeHistoryEntry {
  readonly clipId: string;
  readonly direction: SwipeDirection;
  readonly previousStatus: SwipeStatus;
  readonly nextStatus: SwipeStatus;
  readonly fanCreditHandle: string | null;
  readonly targetTrendId: string | null;
  readonly decidedByRole: StudioRole;
  readonly decidedAt: string;
}

export type SwipeEngineErrorCode =
  | "FORBIDDEN_ROLE"
  | "CLIP_NOT_FOUND"
  | "INELIGIBLE_CLIP"
  | "INVALID_TRANSITION";

export type SwipeTransitionResult =
  | {
      readonly ok: true;
      readonly clip: StudioVideoClip;
      readonly clips: readonly StudioVideoClip[];
      readonly previousStatus: SwipeStatus;
      readonly nextStatus: SwipeStatus;
      readonly fanCreditHandle: string | null;
      readonly recutRequest: RecutVibeRequest | null;
      readonly historyEntry: SwipeHistoryEntry;
    }
  | {
      readonly ok: false;
      readonly status: 403 | 404 | 409 | 422;
      readonly errorCode: SwipeEngineErrorCode;
      readonly message: string;
      readonly reasons?: readonly EligibilityRejectionReason[];
    };

export function applySwipeAction(
  clips: readonly StudioVideoClip[],
  command: SwipeCommand,
): SwipeTransitionResult {
  if (!canAccessStudio(command.actorRole)) {
    return {
      ok: false,
      status: 403,
      errorCode: "FORBIDDEN_ROLE",
      message: "Role must be artist_manager, wbt_ops, or admin to mutate the WBT Swipe Deck.",
    };
  }

  const index = clips.findIndex((item) => item.id === command.clipId);
  if (index === -1) {
    return {
      ok: false,
      status: 404,
      errorCode: "CLIP_NOT_FOUND",
      message: `Clip "${command.clipId}" was not found.`,
    };
  }

  const clip = clips[index];
  if (!clip) {
    return {
      ok: false,
      status: 404,
      errorCode: "CLIP_NOT_FOUND",
      message: `Clip "${command.clipId}" was not found.`,
    };
  }

  const eligibility = evaluateClipEligibility(clip);
  if (!eligibility.eligible) {
    return {
      ok: false,
      status: 422,
      errorCode: "INELIGIBLE_CLIP",
      message: `Clip "${clip.id}" does not meet WBT eligibility: ${eligibility.reasons.join(", ")}.`,
      reasons: eligibility.reasons,
    };
  }

  const nextStatus = SWIPE_DIRECTION_TO_STATUS[command.direction];
  if (!canTransitionSwipeStatus(clip.swipe_status, nextStatus)) {
    return {
      ok: false,
      status: 409,
      errorCode: "INVALID_TRANSITION",
      message: `Cannot transition clip "${clip.id}" from ${clip.swipe_status} to ${nextStatus}.`,
    };
  }

  const decidedAt = command.decidedAt ?? new Date().toISOString();
  let updatedClip: StudioVideoClip;
  let fanCreditHandle: string | null = null;
  let recutRequest: RecutVibeRequest | null = null;
  let targetTrendId: string | null = null;

  if (command.direction === "right") {
    fanCreditHandle = formatFanCreditHandle(clip.author_handle);
    updatedClip = {
      ...clip,
      swipe_status: "APPROVED_ARTIST_QUEUE",
      fan_credit_handle: fanCreditHandle,
      approved_at: decidedAt,
      approved_by_role: command.actorRole,
    };
  } else if (command.direction === "up") {
    recutRequest = buildRecutVibeRequest(
      clip,
      command.targetTrendId,
      command.enabledTiers ?? ENABLED_TIERS,
    );
    targetTrendId = recutRequest.target_trend_id;
    const recutEdit =
      command.recutResult ?? buildSandboxRecutResponse(recutRequest, clip);
    updatedClip = {
      ...clip,
      swipe_status: "RECUT_REQUESTED",
      recut_target_trend_id: targetTrendId,
      recut_job_id: recutEdit.job_id,
      last_edit_response: recutEdit,
    };
  } else {
    updatedClip = {
      ...clip,
      swipe_status: "ARCHIVED",
    };
  }

  const nextClips = clips.map((item, itemIdx) => (itemIdx === index ? updatedClip : item));

  return {
    ok: true,
    clip: updatedClip,
    clips: nextClips,
    previousStatus: clip.swipe_status,
    nextStatus,
    fanCreditHandle,
    recutRequest,
    historyEntry: {
      clipId: clip.id,
      direction: command.direction,
      previousStatus: clip.swipe_status,
      nextStatus,
      fanCreditHandle,
      targetTrendId,
      decidedByRole: command.actorRole,
      decidedAt,
    },
  };
}

export function undoSwipeAction(
  clips: readonly StudioVideoClip[],
  entry: SwipeHistoryEntry,
  actorRole: AppRole | string | null | undefined,
): { readonly ok: true; readonly clips: readonly StudioVideoClip[] } | { readonly ok: false; readonly status: 403 | 404 } {
  if (!canAccessStudio(actorRole)) {
    return { ok: false, status: 403 };
  }
  const exists = clips.some((item) => item.id === entry.clipId);
  if (!exists) {
    return { ok: false, status: 404 };
  }
  const nextClips = clips.map((item) => {
    if (item.id !== entry.clipId) return item;
    return {
      ...item,
      swipe_status: entry.previousStatus,
      fan_credit_handle: entry.previousStatus === "PENDING" ? null : item.fan_credit_handle,
      approved_at: entry.previousStatus === "PENDING" ? null : item.approved_at,
      approved_by_role: entry.previousStatus === "PENDING" ? null : item.approved_by_role,
      recut_target_trend_id:
        entry.previousStatus === "PENDING" ? null : item.recut_target_trend_id,
      recut_job_id: entry.previousStatus === "PENDING" ? null : item.recut_job_id,
    };
  });
  return { ok: true, clips: nextClips };
}

export function requeueRecutClip(
  clips: readonly StudioVideoClip[],
  clipId: string,
  actorRole: AppRole | string | null | undefined,
):
  | { readonly ok: true; readonly clip: StudioVideoClip; readonly clips: readonly StudioVideoClip[] }
  | { readonly ok: false; readonly status: 403 | 404 | 409 } {
  if (!canAccessStudio(actorRole)) {
    return { ok: false, status: 403 };
  }
  const current = clips.find((item) => item.id === clipId);
  if (!current) {
    return { ok: false, status: 404 };
  }
  if (!canTransitionSwipeStatus(current.swipe_status, "PENDING")) {
    return { ok: false, status: 409 };
  }
  const updated: StudioVideoClip = {
    ...current,
    swipe_status: "PENDING",
    trend_id: current.recut_target_trend_id ?? current.trend_id,
    r2_mp4_url: current.last_edit_response?.r2_mp4_url ?? current.r2_mp4_url,
    usability_score: current.last_edit_response?.usability_score ?? current.usability_score,
  };
  return {
    ok: true,
    clip: updated,
    clips: clips.map((item) => (item.id === clipId ? updated : item)),
  };
}
