/**
 * Shared Tier 4 creator-sync & auth helpers reused by both sandbox-store and
 * supabase-adapter so zero business logic is duplicated across adapters.
 */

import { readEnvVar } from "../_shared/backend.ts";
import { EdgeHttpError } from "../_shared/types.ts";
import {
  extractHashtagsFromCaption,
  resolveFestivalWindow,
  runFiveLayerAntiFraud,
} from "./anti-fraud.ts";
import { classifyPollTier } from "./scoring.ts";
import type {
  AntiFraudReport,
  CreatorSyncInput,
  LeaderboardSnapshotRecord,
  MilestoneNotificationPayload,
  VideoPlatformId,
} from "./types.ts";

export interface YouTubeChannelSummary {
  channelId: string;
  subscribers: number;
  views: number;
  live: boolean;
}

export interface LinkedVideoSource {
  id: string;
  user_id: string;
  caption: string;
  hashtags: string[];
  perceptual_hash: string | null;
  campaign_id: string | null;
  views_count: number;
  likes_count: number;
  created_at: string;
}

export interface PreparedClipSync {
  externalClipId: string;
  resolvedCaption: string;
  resolvedHashtags: string[];
  resolvedTmkHash: string | null;
  resolvedPdqThumb: string | null;
  resolvedPublishedAt: string;
  resolvedViews: number | null;
  resolvedLikes: number | null;
  isSponsored: boolean;
  antiFraud: AntiFraudReport;
}

export function decodeJwtPayloadUnsafe(token: string): Record<string, unknown> | null {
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

export function hasClipSubmissionFields(input: CreatorSyncInput): boolean {
  return (
    input.external_video_id !== undefined ||
    input.video_id !== undefined ||
    input.caption !== undefined ||
    input.hashtags !== undefined ||
    input.published_at !== undefined ||
    input.views_count !== undefined ||
    input.likes_count !== undefined ||
    input.tmk_pdqf_hash !== undefined ||
    input.pdq_thumbnail_hash !== undefined ||
    input.z_score !== undefined ||
    input.has_watermark !== undefined ||
    input.is_sponsored !== undefined ||
    input.campaign_id !== undefined ||
    input.is_18_plus_alcohol !== undefined
  );
}

export async function fetchYouTubeChannelMetadata(params: {
  handle: string;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<YouTubeChannelSummary> {
  const ytKey = readEnvVar("YOUTUBE_API_KEY", params.env);
  if (!ytKey) {
    return {
      channelId: `UC_SANDBOX_${params.handle.slice(1).toUpperCase()}`,
      subscribers: 12500,
      views: 24500,
      live: false,
    };
  }

  const fetchFn = params.fetchImpl ?? fetch;
  const url =
    `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics` +
    `&forHandle=${encodeURIComponent(params.handle)}&key=${encodeURIComponent(ytKey)}`;
  const response = await fetchFn(url, { method: "GET" });
  if (!response.ok) {
    throw new EdgeHttpError(502, "YOUTUBE_API_ERROR", `YouTube Data API v3 returned ${response.status}`);
  }
  const payload = (await response.json()) as {
    items?: Array<{ id?: string; statistics?: { subscriberCount?: string; viewCount?: string } }>;
  };
  const channel = payload.items?.[0];
  if (!channel?.id) {
    throw new EdgeHttpError(404, "YOUTUBE_CHANNEL_NOT_FOUND", `No YouTube channel found for ${params.handle}`);
  }
  return {
    channelId: channel.id,
    subscribers: Number.parseInt(channel.statistics?.subscriberCount ?? "0", 10) || 0,
    views: Number.parseInt(channel.statistics?.viewCount ?? "0", 10) || 0,
    live: true,
  };
}

export function buildAccountOnlyAntiFraudReport(
  input: CreatorSyncInput,
  env?: Record<string, string | undefined>,
  festivalOverride?: { openIso?: string; closeIso?: string },
): AntiFraudReport {
  const festivalWindow = resolveFestivalWindow(env, festivalOverride);
  return runFiveLayerAntiFraud({
    hasValidTicket: true,
    handleOwnedByOtherUser: false,
    publishedAtIso: festivalWindow.openIso,
    festivalWindow,
    venueAttested: input.venue_attested ?? true,
    caption: "#stagebuddy",
    hashtags: ["#stagebuddy"],
    hasWatermark: false,
    requiresAdDisclosure: false,
    prizeEligible: false,
    tmkPdqfHash: null,
    pdqThumbnailHash: null,
    duplicateLineageOwnerMismatch: false,
    duplicateThumbnailMismatch: false,
    viewsCount: null,
    likesCount: null,
    zScore: null,
  });
}

export function prepareAndEvaluateClipSync(params: {
  viewerUserId: string;
  viewerIsAdult18Plus?: boolean;
  input: CreatorSyncInput;
  linkedVideo: LinkedVideoSource | null;
  ytInfo: YouTubeChannelSummary | null;
  existingSnapshots: readonly LeaderboardSnapshotRecord[];
  env?: Record<string, string | undefined>;
  festivalOverride?: { openIso?: string; closeIso?: string };
}): PreparedClipSync {
  const { viewerUserId, viewerIsAdult18Plus, input, linkedVideo, ytInfo, existingSnapshots, env, festivalOverride } =
    params;

  if (input.is_18_plus_alcohol && viewerIsAdult18Plus === false) {
    throw new EdgeHttpError(403, "AGE_RESTRICTED_18_PLUS", "18+ alcohol clips require 18_PLUS_VERIFIED status");
  }

  if (input.video_id && linkedVideo && linkedVideo.user_id !== viewerUserId) {
    throw new EdgeHttpError(403, "VIDEO_OWNERSHIP_MISMATCH", "Cannot claim lineage for another user's video");
  }

  const festivalWindow = resolveFestivalWindow(env, festivalOverride);
  const resolvedCaption = input.caption ?? linkedVideo?.caption ?? "";
  const resolvedHashtags = extractHashtagsFromCaption(
    resolvedCaption,
    input.hashtags ?? linkedVideo?.hashtags ?? [],
  );
  const resolvedTmkHash =
    input.tmk_pdqf_hash !== undefined ? input.tmk_pdqf_hash : (linkedVideo?.perceptual_hash ?? null);
  const resolvedPdqThumb = input.pdq_thumbnail_hash ?? null;
  const resolvedPublishedAt =
    input.published_at ?? linkedVideo?.created_at ?? "2026-07-10T20:30:00.000Z";
  const resolvedViews =
    input.views_count !== undefined
      ? input.views_count
      : linkedVideo
        ? linkedVideo.views_count
        : ytInfo?.live
          ? ytInfo.views
          : null;
  const resolvedLikes =
    input.likes_count !== undefined ? input.likes_count : linkedVideo ? linkedVideo.likes_count : null;
  const isSponsored = Boolean(input.is_sponsored || input.campaign_id || linkedVideo?.campaign_id);

  const externalClipId = input.external_video_id ?? `${input.platform}-${input.handle.slice(1)}-latest`;
  const duplicateLineage = Boolean(
    resolvedTmkHash &&
      existingSnapshots.some((entry) => entry.tmk_pdqf_hash === resolvedTmkHash && entry.user_id !== viewerUserId),
  );
  const duplicateThumb = Boolean(
    resolvedPdqThumb &&
      existingSnapshots.some(
        (entry) => entry.pdq_thumbnail_hash === resolvedPdqThumb && entry.user_id !== viewerUserId,
      ),
  );

  const antiFraud = runFiveLayerAntiFraud({
    hasValidTicket: true,
    handleOwnedByOtherUser: false,
    publishedAtIso: resolvedPublishedAt,
    festivalWindow,
    venueAttested: input.venue_attested ?? true,
    caption: resolvedCaption,
    hashtags: resolvedHashtags,
    hasWatermark: input.has_watermark ?? false,
    requiresAdDisclosure: isSponsored,
    prizeEligible: input.prize_eligible ?? true,
    tmkPdqfHash: resolvedTmkHash,
    pdqThumbnailHash: resolvedPdqThumb,
    duplicateLineageOwnerMismatch: duplicateLineage,
    duplicateThumbnailMismatch: duplicateThumb,
    viewsCount: resolvedViews,
    likesCount: resolvedLikes,
    zScore: input.z_score ?? null,
  });

  return {
    externalClipId,
    resolvedCaption,
    resolvedHashtags,
    resolvedTmkHash,
    resolvedPdqThumb,
    resolvedPublishedAt,
    resolvedViews,
    resolvedLikes,
    isSponsored,
    antiFraud,
  };
}

export function buildTop3MilestoneNotification(params: {
  id: string;
  userId: string;
  rank: number;
  platform: VideoPlatformId;
  nowIso: string;
}): MilestoneNotificationPayload {
  return {
    id: params.id,
    user_id: params.userId,
    category: "leaderboard",
    required_tier: 4,
    deep_link_path: "/(tabs)/ranks",
    title_i18n: {
      ro: `Ai intrat în Top ${params.rank} la Clasament!`,
      en: `You entered Top ${params.rank} on Rankings!`,
    },
    body_i18n: {
      ro: `Clipul tău de pe ${params.platform} a ajuns pe locul #${params.rank}.`,
      en: `Your ${params.platform} clip reached rank #${params.rank}.`,
    },
    rank: params.rank,
    platform: params.platform,
    created_at: params.nowIso,
  };
}

export function computeNextPollMeta(params: {
  rank: number | null;
  createdAtIso: string;
  now: Date;
}): {
  poll_tier: "HOT" | "WARM" | "COLD";
  poll_interval_minutes: 10 | 30 | 240;
  nextPollIso: string;
} {
  const classified = classifyPollTier({
    rank: params.rank,
    createdAtIso: params.createdAtIso,
    now: params.now,
  });
  return {
    ...classified,
    nextPollIso: new Date(params.now.getTime() + classified.poll_interval_minutes * 60_000).toISOString(),
  };
}
