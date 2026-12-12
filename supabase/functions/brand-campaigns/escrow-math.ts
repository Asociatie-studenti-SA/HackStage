/**
 * Shared Tier 6 escrow settlement math, SHA-256 snapshot hashing, and
 * YouTube Data API v3 Bio-Code lookup (used by both sandbox & Supabase modes).
 */

import { EdgeHttpError } from "./http.ts";
import { evaluateAntiFakeBaselines } from "./ranking.ts";
import type {
  AntiFakeBaselineResult,
  EscrowSettlementBreakdown,
  PayoutRail,
  TaxRegime,
} from "./types.ts";

export const CLAIM_TTL_MS = 24 * 60 * 60 * 1000;
export const HOURS_24_MS = 24 * 60 * 60 * 1000;
export const HOURS_48_MS = 48 * 60 * 60 * 1000;
export const HOURS_72_MS = 72 * 60 * 60 * 1000;
export const ART_114_TAX_RATE_BPS = 1000; // 10% Romanian Fiscal Code Art. 114
export const YOUTUBE_TIMEOUT_MS = 450;

export function computeEscrowSettlement(params: {
  payoutRail: PayoutRail;
  taxRegime: TaxRegime;
  grossAmountBani: number;
}): EscrowSettlementBreakdown {
  const { payoutRail, taxRegime, grossAmountBani } = params;

  if (payoutRail === "wristband") {
    return {
      payout_rail: "wristband",
      tax_regime: taxRegime,
      gross_amount_bani: grossAmountBani,
      platform_fee_bani: 0,
      tax_withheld_bani: 0,
      tax_rate_bps: 0,
      net_payout_bani: grossAmountBani,
      invoice_required: false,
      legal_basis: "CASHLESS_WRISTBAND_0_RON_FEE",
    };
  }

  if (taxRegime === "pfa_srl") {
    return {
      payout_rail: payoutRail,
      tax_regime: "pfa_srl",
      gross_amount_bani: grossAmountBani,
      platform_fee_bani: 0,
      tax_withheld_bani: 0,
      tax_rate_bps: 0,
      net_payout_bani: grossAmountBani,
      invoice_required: true,
      legal_basis: "B2B_PFA_SRL_INVOICE",
    };
  }

  const taxWithheldBani = Math.round((grossAmountBani * ART_114_TAX_RATE_BPS) / 10_000);
  return {
    payout_rail: payoutRail,
    tax_regime: "individual",
    gross_amount_bani: grossAmountBani,
    platform_fee_bani: 0,
    tax_withheld_bani: taxWithheldBani,
    tax_rate_bps: ART_114_TAX_RATE_BPS,
    net_payout_bani: grossAmountBani - taxWithheldBani,
    invoice_required: false,
    legal_basis: "COD_FISCAL_ART_114_10PCT",
  };
}

export async function computeTagSnapshotSha256(payload: {
  campaignId: string;
  claimId: string;
  caption: string;
  hashtags: readonly string[];
  brandContentToggle: boolean;
  audioTier: string;
  capturedAt: string;
}): Promise<string> {
  const canonical = JSON.stringify({
    campaign_id: payload.campaignId,
    claim_id: payload.claimId,
    caption: payload.caption,
    hashtags: [...payload.hashtags].sort(),
    brand_content_toggle: payload.brandContentToggle,
    audio_tier: payload.audioTier,
    captured_at: payload.capturedAt,
  });
  const encoded = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface YouTubeChannelLookupResult {
  channelId: string;
  handle: string;
  description: string;
  followersCount: number;
  medianViews10: number;
  engagementRate: number;
  postsLast90d: number;
  antiFake: AntiFakeBaselineResult;
}

interface YouTubeChannelsListJson {
  items?: Array<{
    id?: string;
    snippet?: {
      description?: string;
      customUrl?: string;
    };
    statistics?: {
      subscriberCount?: string;
      viewCount?: string;
      videoCount?: string;
    };
  }>;
}

export async function lookupYouTubeChannelByHandle(params: {
  handle: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<YouTubeChannelLookupResult> {
  const fetchFn = params.fetchImpl ?? fetch;
  const cleanForHandle = params.handle.replace(/^@+/, "");
  const endpoint =
    `https://www.googleapis.com/youtube/v3/channels?part=snippet%2Cstatistics` +
    `&forHandle=${encodeURIComponent(cleanForHandle)}` +
    `&key=${encodeURIComponent(params.apiKey)}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), params.timeoutMs ?? YOUTUBE_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetchFn(endpoint, { method: "GET", signal: controller.signal });
  } catch {
    throw new EdgeHttpError(504, "YOUTUBE_API_TIMEOUT", "YouTube verification timed out");
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    throw new EdgeHttpError(502, "YOUTUBE_API_ERROR", `YouTube API returned ${response.status}`);
  }

  const data = (await response.json()) as YouTubeChannelsListJson;
  const item = data.items?.[0];
  if (!item?.id) {
    throw new EdgeHttpError(404, "YOUTUBE_CHANNEL_NOT_FOUND");
  }

  const followersCount = Number.parseInt(item.statistics?.subscriberCount ?? "0", 10) || 0;
  const totalViews = Number.parseInt(item.statistics?.viewCount ?? "0", 10) || 0;
  const videoCount = Math.max(1, Number.parseInt(item.statistics?.videoCount ?? "1", 10) || 1);
  const medianViews10 = Math.round(totalViews / videoCount);
  const engagementRate = followersCount > 0 ? Math.min(12, Math.max(3.5, (medianViews10 / followersCount) * 18)) : 0;
  const postsLast90d = Math.min(30, videoCount);

  return {
    channelId: item.id,
    handle: params.handle,
    description: item.snippet?.description ?? "",
    followersCount,
    medianViews10,
    engagementRate: Math.round(engagementRate * 100) / 100,
    postsLast90d,
    antiFake: evaluateAntiFakeBaselines({
      followers: followersCount,
      median_views_10: medianViews10,
      engagement_rate: engagementRate,
      posts_last_90d: postsLast90d,
    }),
  };
}
