/**
 * Supabase REST / PostgREST + YouTube Data API v3 adapter for Tier 6 "Colaborări"
 * (docs/SPEC.md Section 11.2):
 *   brand_campaigns, saved_brand_campaigns, creator_verifications,
 *   campaign_claims, campaign_escrow_ledger, tickets, wristband_wallets.
 *
 * Used when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SERVICE_ROLE_KEY)
 * are configured. Never leaks service-role keys or YOUTUBE_API_KEY in responses.
 */

import type { PartnersBackend } from "./contract.ts";
import {
  CLAIM_TTL_MS,
  HOURS_24_MS,
  HOURS_48_MS,
  HOURS_72_MS,
  computeEscrowSettlement,
  computeTagSnapshotSha256,
  lookupYouTubeChannelByHandle,
} from "./escrow-math.ts";
import { EdgeHttpError } from "./http.ts";
import {
  CNA_116_2026_FOLLOWERS_THRESHOLD,
  evaluateAntiFakeBaselines,
  rankBrandCampaign,
} from "./ranking.ts";
import type {
  AgeTier,
  AudioChoice,
  BookmarkAction,
  BookmarkToggleResponse,
  BrandCampaignRow,
  BrandCampaignsResponse,
  CampaignClaimResponse,
  CampaignClaimRow,
  CampaignEscrowEntryRow,
  CampaignPlatform,
  CampaignPlatformFilter,
  CreatorMetricsSnapshot,
  CreatorVerificationRow,
  EscrowLedgerResponse,
  PartnerAuthContext,
  YouTubeChallengeResponse,
  YouTubeVerifyResponse,
} from "./types.ts";
import {
  decodeJwtClaimsUnsafe,
  findCompetitorConflicts,
  hasDisclosureHashtags,
  hasGreenwashingClaim,
  type ValidatedEscrowAction,
} from "./validation.ts";

export interface PartnersSupabaseConfig {
  supabaseUrl: string;
  serviceRoleKey: string;
  anonKey?: string;
  youtubeApiKey?: string;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

interface AuthUserPayload {
  id?: unknown;
  app_metadata?: {
    ticket_id?: unknown;
    is_adult_18_plus?: unknown;
    age_tier?: unknown;
  };
}

interface TicketVerificationRow {
  id: string;
  ticket_status: string;
  is_adult_18_plus: boolean;
  age_tier: AgeTier;
}

export function createPartnersSupabaseAdapter(config: PartnersSupabaseConfig): PartnersBackend {
  const baseUrl = config.supabaseUrl.replace(/\/+$/, "");
  const fetchFn = config.fetchImpl ?? fetch;
  const nowFn = config.now ?? (() => new Date());

  async function rest<T>(
    pathAndQuery: string,
    init: { method?: string; body?: unknown; prefer?: string; allowEmpty?: boolean } = {},
  ): Promise<T> {
    const headers: Record<string, string> = {
      apikey: config.serviceRoleKey,
      Authorization: `Bearer ${config.serviceRoleKey}`,
      Accept: "application/json",
    };
    if (init.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    if (init.prefer) {
      headers.Prefer = init.prefer;
    }
    const response = await fetchFn(`${baseUrl}/rest/v1/${pathAndQuery}`, {
      method: init.method ?? "GET",
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    if (!response.ok) {
      throw new EdgeHttpError(502, "SUPABASE_REST_ERROR", `PostgREST ${response.status}`);
    }
    const text = await response.text();
    if (!text.trim()) {
      return (init.allowEmpty ? undefined : []) as T;
    }
    return JSON.parse(text) as T;
  }

  async function resolveAuth(request: Request, options: { required: boolean }): Promise<PartnerAuthContext | null> {
    const authHeader = request.headers.get("authorization");
    if (!authHeader) {
      if (options.required) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      return null;
    }

    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (!match || !match[1].trim()) {
      throw new EdgeHttpError(401, "UNAUTHORIZED");
    }
    const token = match[1].trim();

    if (!options.required) {
      const claims = decodeJwtClaimsUnsafe(token);
      if (claims && claims.role === "anon" && !claims.sub) {
        return null;
      }
    }

    const authResponse = await fetchFn(`${baseUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: config.anonKey || config.serviceRoleKey,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!authResponse.ok) {
      if (authResponse.status === 401 || authResponse.status === 403) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      throw new EdgeHttpError(502, "SUPABASE_AUTH_ERROR");
    }

    const user = (await authResponse.json()) as AuthUserPayload;
    if (typeof user?.id !== "string" || !user.id.trim()) {
      throw new EdgeHttpError(401, "UNAUTHORIZED");
    }
    const userId = user.id.trim();

    // Double-check live VALID ticket in public.tickets (mirrors Tier 4 viewer_is_adult_18_plus)
    const tickets = await rest<TicketVerificationRow[]>(
      `tickets?user_id=eq.${encodeURIComponent(userId)}&ticket_status=eq.VALID&order=linked_at.desc&limit=1`,
    );
    const ticket = tickets[0];
    const jwtAdult =
      user.app_metadata?.is_adult_18_plus === true && user.app_metadata?.age_tier === "18_PLUS_VERIFIED";
    const ticketAdult = Boolean(ticket && ticket.is_adult_18_plus && ticket.age_tier === "18_PLUS_VERIFIED");
    const isAdult = jwtAdult && ticketAdult;

    return {
      userId,
      ticketId: ticket?.id ?? null,
      isAdult18Plus: isAdult,
      ageTier: isAdult ? "18_PLUS_VERIFIED" : "MINOR_OR_UNVERIFIED",
      ticketLinked: Boolean(ticket),
    };
  }

  async function expireStaleClaims(): Promise<void> {
    const nowIso = nowFn().toISOString();
    const expired = await rest<CampaignClaimRow[]>(
      `campaign_claims?status=eq.ACTIVE&expires_at=lte.${encodeURIComponent(nowIso)}&select=*`,
    );
    for (const claim of expired) {
      const transitioned = await rest<CampaignClaimRow[]>(
        `campaign_claims?id=eq.${encodeURIComponent(claim.id)}&status=eq.ACTIVE`,
        {
          method: "PATCH",
          prefer: "return=representation",
          body: { status: "EXPIRED" },
        },
      );
      if (transitioned.length > 0) {
        const camps = await rest<BrandCampaignRow[]>(
          `brand_campaigns?id=eq.${encodeURIComponent(claim.campaign_id)}&limit=1`,
        );
        const camp = camps[0];
        if (camp) {
          await rest(`brand_campaigns?id=eq.${encodeURIComponent(camp.id)}`, {
            method: "PATCH",
            prefer: "return=minimal",
            body: {
              slots_remaining: Math.min(camp.slots_total, camp.slots_remaining + 1),
              budget_remaining_bani: Math.min(
                camp.total_budget_bani,
                camp.budget_remaining_bani + camp.payout_reserve_bani,
              ),
            },
            allowEmpty: true,
          });
        }
      }
    }
  }

  async function fetchCreatorMetrics(userId: string): Promise<CreatorMetricsSnapshot | null> {
    const verifications = await rest<CreatorVerificationRow[]>(
      `creator_verifications?user_id=eq.${encodeURIComponent(userId)}&status=eq.VERIFIED`,
    );
    if (verifications.length === 0) {
      return null;
    }
    const yt = verifications.find((v) => v.platform === "youtube") ?? verifications[0];
    const verifiedPlatforms = [...new Set(verifications.map((v) => v.platform as CampaignPlatform))];
    return {
      user_id: userId,
      verified_platforms: verifiedPlatforms,
      youtube_handle: yt.handle,
      followers: Math.max(...verifications.map((v) => v.followers_count)),
      median_views_10: Math.max(...verifications.map((v) => v.median_views_10)),
      engagement_rate: Math.max(...verifications.map((v) => v.engagement_rate)),
      posts_last_90d: Math.max(...verifications.map((v) => v.posts_last_90d)),
      completion_rate_eb: 0.88,
      niche_tags: ["festival"],
    };
  }

  return {
    mode: "supabase",
    resolveAuth,

    async listBrandCampaigns(params): Promise<BrandCampaignsResponse> {
      await expireStaleClaims();
      const ageTier: AgeTier = params.auth?.ageTier ?? "MINOR_OR_UNVERIFIED";
      const alcoholAllowed = ageTier === "18_PLUS_VERIFIED";

      const queryParts = ["select=*", "is_active=eq.true"];
      if (!alcoholAllowed) {
        queryParts.push("is_alcohol=eq.false");
      }
      if (params.platform !== "all") {
        queryParts.push(`platform=eq.${encodeURIComponent(params.platform)}`);
      }

      const [campaigns, savedRows, creator] = await Promise.all([
        rest<BrandCampaignRow[]>(`brand_campaigns?${queryParts.join("&")}`),
        params.auth
          ? rest<Array<{ campaign_id: string }>>(
              `saved_brand_campaigns?user_id=eq.${encodeURIComponent(params.auth.userId)}&select=campaign_id`,
            )
          : Promise.resolve([]),
        params.auth ? fetchCreatorMetrics(params.auth.userId) : Promise.resolve(null),
      ]);

      const savedSet = new Set(savedRows.map((s) => s.campaign_id));
      const filtered = campaigns.filter((c) => {
        if (c.is_alcohol && !alcoholAllowed) return false;
        if (params.savedOnly && !savedSet.has(c.id)) return false;
        return true;
      });

      const ranked = filtered
        .map((campaign) =>
          rankBrandCampaign({
            campaign,
            ageTier,
            creator,
            saved: savedSet.has(campaign.id),
          }),
        )
        .sort((a, b) => b.rank_score - a.rank_score || a.brand_name.localeCompare(b.brand_name));

      return {
        mode: "supabase",
        age_tier: ageTier,
        platform_filter: params.platform,
        campaigns: ranked,
        tiers: {
          tier1_qualified: ranked.filter((c) => c.tier === 1),
          tier2_stretch: ranked.filter((c) => c.tier === 2),
          tier3_locked: ranked.filter((c) => c.tier === 3 && !c.is_micro_perk),
          micro_perks: ranked.filter((c) => c.is_micro_perk),
        },
        saved_campaign_ids: ranked.filter((c) => c.saved).map((c) => c.id),
        alcohol_excluded: !alcoholAllowed,
        creator_profile: creator,
      };
    },

    async toggleBookmark(params): Promise<BookmarkToggleResponse> {
      const camps = await rest<BrandCampaignRow[]>(
        `brand_campaigns?id=eq.${encodeURIComponent(params.campaignId)}&is_active=eq.true&limit=1`,
      );
      const campaign = camps[0];
      if (!campaign || (campaign.is_alcohol && params.auth.ageTier !== "18_PLUS_VERIFIED")) {
        throw new EdgeHttpError(404, "CAMPAIGN_NOT_FOUND");
      }

      const existing = await rest<Array<{ campaign_id: string }>>(
        `saved_brand_campaigns?user_id=eq.${encodeURIComponent(params.auth.userId)}&campaign_id=eq.${encodeURIComponent(
          params.campaignId,
        )}&limit=1`,
      );
      const currentlySaved = existing.length > 0;
      const shouldSave =
        params.action === "save" ? true : params.action === "unsave" ? false : !currentlySaved;

      if (shouldSave && !currentlySaved) {
        await rest("saved_brand_campaigns", {
          method: "POST",
          prefer: "resolution=ignore-duplicates,return=minimal",
          body: { user_id: params.auth.userId, campaign_id: params.campaignId },
          allowEmpty: true,
        });
      } else if (!shouldSave && currentlySaved) {
        await rest(
          `saved_brand_campaigns?user_id=eq.${encodeURIComponent(params.auth.userId)}&campaign_id=eq.${encodeURIComponent(
            params.campaignId,
          )}`,
          { method: "DELETE", allowEmpty: true },
        );
      }

      const allSaved = await rest<Array<{ campaign_id: string }>>(
        `saved_brand_campaigns?user_id=eq.${encodeURIComponent(params.auth.userId)}&select=campaign_id`,
      );
      return {
        campaign_id: params.campaignId,
        saved: shouldSave,
        saved_campaign_ids: allSaved.map((s) => s.campaign_id),
      };
    },

    async handleYouTubeVerify(params): Promise<YouTubeChallengeResponse | YouTubeVerifyResponse> {
      const startMs = Date.now();
      const nowDate = nowFn();

      if (params.action === "challenge") {
        const randomBytes = crypto.getRandomValues(new Uint8Array(4));
        const suffix = [...randomBytes].map((b) => (b % 36).toString(36).toUpperCase()).join("");
        const bioCode = `SB-${suffix}`;
        const expiresAt = new Date(nowDate.getTime() + 15 * 60 * 1000).toISOString();
        const rows = await rest<CreatorVerificationRow[]>("creator_verifications", {
          method: "POST",
          prefer: "resolution=merge-duplicates,return=representation",
          body: {
            user_id: params.auth.userId,
            platform: "youtube",
            handle: params.handle,
            bio_code: bioCode,
            status: "PENDING",
            issued_at: nowDate.toISOString(),
            expires_at: expiresAt,
          },
        });
        const created = rows[0];
        return {
          action: "challenge",
          challenge_id: created.id,
          platform: "youtube",
          handle: params.handle,
          bio_code: bioCode,
          status: "PENDING",
          expires_at: expiresAt,
          latency_ms: Math.max(1, Date.now() - startMs),
        };
      }

      const storedRows = await rest<CreatorVerificationRow[]>(
        `creator_verifications?user_id=eq.${encodeURIComponent(params.auth.userId)}&handle=eq.${encodeURIComponent(
          params.handle,
        )}&platform=eq.youtube&limit=1`,
      );
      const stored = storedRows[0];
      if (!stored) {
        throw new EdgeHttpError(404, "CHALLENGE_NOT_FOUND", "Issue a Bio-Code challenge first");
      }
      if (params.challengeId && stored.id !== params.challengeId) {
        throw new EdgeHttpError(400, "CHALLENGE_ID_MISMATCH");
      }
      if (Date.parse(stored.expires_at) <= nowDate.getTime()) {
        throw new EdgeHttpError(410, "CHALLENGE_EXPIRED");
      }
      const expectedCode = params.bioCode ?? stored.bio_code;
      if (expectedCode !== stored.bio_code) {
        throw new EdgeHttpError(422, "BIO_CODE_MISMATCH");
      }
      if (!config.youtubeApiKey) {
        throw new EdgeHttpError(503, "YOUTUBE_API_KEY_NOT_CONFIGURED");
      }

      const yt = await lookupYouTubeChannelByHandle({
        handle: params.handle,
        apiKey: config.youtubeApiKey,
        fetchImpl: fetchFn,
      });
      if (!yt.description.toUpperCase().includes(expectedCode)) {
        await rest(`creator_verifications?id=eq.${encodeURIComponent(stored.id)}`, {
          method: "PATCH",
          prefer: "return=minimal",
          body: { status: "FAILED" },
          allowEmpty: true,
        });
        throw new EdgeHttpError(422, "BIO_CODE_NOT_FOUND", "SB-XXXX code missing from YouTube channel description");
      }

      await rest(`creator_verifications?id=eq.${encodeURIComponent(stored.id)}`, {
        method: "PATCH",
        prefer: "return=minimal",
        body: {
          status: "VERIFIED",
          external_channel_id: yt.channelId,
          followers_count: yt.followersCount,
          median_views_10: yt.medianViews10,
          engagement_rate: yt.engagementRate,
          posts_last_90d: yt.postsLast90d,
          verified_at: nowDate.toISOString(),
        },
        allowEmpty: true,
      });

      return {
        action: "verify",
        verified: true,
        challenge_id: stored.id,
        platform: "youtube",
        handle: params.handle,
        channel_id: yt.channelId,
        bio_code: expectedCode,
        followers_count: yt.followersCount,
        anti_fake: yt.antiFake,
        source: "youtube_api",
        latency_ms: Math.max(1, Date.now() - startMs),
      };
    },

    async claimCampaign(params): Promise<CampaignClaimResponse> {
      await expireStaleClaims();

      const camps = await rest<BrandCampaignRow[]>(
        `brand_campaigns?id=eq.${encodeURIComponent(params.campaignId)}&is_active=eq.true&limit=1`,
      );
      const campaign = camps[0];
      if (!campaign) {
        throw new EdgeHttpError(404, "CAMPAIGN_NOT_FOUND");
      }

      if ((campaign.is_alcohol || campaign.requires_18_plus) && params.auth.ageTier !== "18_PLUS_VERIFIED") {
        throw new EdgeHttpError(403, "AGE_18_VERIFIED_REQUIRED");
      }

      const creator = await fetchCreatorMetrics(params.auth.userId);
      if (!campaign.is_micro_perk) {
        if (!creator || !creator.verified_platforms.includes(campaign.platform)) {
          throw new EdgeHttpError(403, "PLATFORM_NOT_VERIFIED");
        }
        const antiFake = evaluateAntiFakeBaselines(creator);
        if (!antiFake.passed) {
          throw new EdgeHttpError(403, "ANTI_FAKE_BASELINE_FAILED", "Anti-fake baselines not met", {
            failed_gates: antiFake.failed_gates,
          });
        }
        if (
          creator.followers < campaign.min_followers ||
          creator.median_views_10 < campaign.min_median_views ||
          creator.engagement_rate < campaign.min_engagement_rate ||
          creator.posts_last_90d < campaign.min_posts_90d
        ) {
          throw new EdgeHttpError(403, "CAMPAIGN_THRESHOLD_NOT_MET");
        }
      }

      const existingClaims = await rest<CampaignClaimRow[]>(
        `campaign_claims?user_id=eq.${encodeURIComponent(params.auth.userId)}&campaign_id=eq.${encodeURIComponent(
          campaign.id,
        )}&status=eq.ACTIVE&limit=1`,
      );
      if (existingClaims.length > 0) {
        throw new EdgeHttpError(409, "ALREADY_CLAIMED");
      }

      // Optimistic CAS atomic slot & budget decrement
      let updatedCampaign: BrandCampaignRow | null = null;
      let current = campaign;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        if (current.slots_remaining <= 0 || current.budget_remaining_bani < current.payout_reserve_bani) {
          throw new EdgeHttpError(409, "CAMPAIGN_SLOTS_EXHAUSTED");
        }
        const patched = await rest<BrandCampaignRow[]>(
          `brand_campaigns?id=eq.${encodeURIComponent(current.id)}&slots_remaining=eq.${current.slots_remaining}&slots_remaining=gt.0`,
          {
            method: "PATCH",
            prefer: "return=representation",
            body: {
              slots_remaining: current.slots_remaining - 1,
              budget_remaining_bani: current.budget_remaining_bani - current.payout_reserve_bani,
            },
          },
        );
        if (patched.length > 0) {
          updatedCampaign = patched[0];
          break;
        }
        const refreshed = await rest<BrandCampaignRow[]>(
          `brand_campaigns?id=eq.${encodeURIComponent(current.id)}&limit=1`,
        );
        if (!refreshed[0]) {
          throw new EdgeHttpError(404, "CAMPAIGN_NOT_FOUND");
        }
        current = refreshed[0];
      }
      if (!updatedCampaign) {
        throw new EdgeHttpError(409, "CAMPAIGN_SLOTS_EXHAUSTED");
      }

      const nowMs = nowFn().getTime();
      const claimedAt = new Date(nowMs).toISOString();
      const expiresAt = new Date(nowMs + CLAIM_TTL_MS).toISOString();
      const mandatoryHashtags = ["#publicitate", "#ad", updatedCampaign.required_hashtag];
      const audioTier = params.audioChoice === "ORIGINAL_MIC_VOICE_ONLY" ? "TIER_B_ORGANIC" : "TIER_A_BRAND_AD";
      const audioLabel =
        params.audioChoice === "ORIGINAL_MIC_VOICE_ONLY"
          ? "Original Mic / Voice Only"
          : updatedCampaign.licensed_track_label;

      const inserted = await rest<CampaignClaimRow[]>("campaign_claims", {
        method: "POST",
        prefer: "return=representation",
        body: {
          campaign_id: updatedCampaign.id,
          user_id: params.auth.userId,
          status: "ACTIVE",
          audio_choice: params.audioChoice,
          audio_tier: audioTier,
          audio_label: audioLabel,
          disclosure_locked: true,
          mandatory_hashtags: mandatoryHashtags,
          brand_handle: updatedCampaign.brand_handle,
          video_id: params.videoId ?? null,
          claimed_at: claimedAt,
          expires_at: expiresAt,
        },
      });

      const claim = inserted[0];
      return {
        claim,
        campaign_slots_remaining: updatedCampaign.slots_remaining,
        budget_remaining_bani: updatedCampaign.budget_remaining_bani,
        ttl_hours: 24,
        deep_link: `stagebuddy://create?campaign_id=${updatedCampaign.id}`,
        handoff_lock: {
          campaign_id: updatedCampaign.id,
          brand_handle: updatedCampaign.brand_handle,
          mandatory_hashtags: mandatoryHashtags,
          disclosure_locked: true,
          burn_into_video: false,
          audio_choice: params.audioChoice,
          audio_tier: audioTier,
          audio_label: audioLabel,
          cna_116_2026_notice_required: (creator?.followers ?? 0) >= CNA_116_2026_FOLLOWERS_THRESHOLD,
        },
      };
    },

    async getEscrowLedger(params): Promise<EscrowLedgerResponse> {
      await expireStaleClaims();
      const filters = [`user_id=eq.${encodeURIComponent(params.auth.userId)}`, "order=t0_locked_at.desc"];
      if (params.claimId) {
        filters.push(`claim_id=eq.${encodeURIComponent(params.claimId)}`);
      }
      const entries = await rest<CampaignEscrowEntryRow[]>(`campaign_escrow_ledger?${filters.join("&")}`);
      return { mode: "supabase", entries };
    },

    async transitionEscrow(params): Promise<Record<string, unknown>> {
      await expireStaleClaims();
      const { input } = params;
      const claims = await rest<CampaignClaimRow[]>(
        `campaign_claims?id=eq.${encodeURIComponent(input.claimId)}&user_id=eq.${encodeURIComponent(
          params.auth.userId,
        )}&limit=1`,
      );
      const claim = claims[0];
      if (!claim) {
        throw new EdgeHttpError(404, "CLAIM_NOT_FOUND");
      }
      const camps = await rest<BrandCampaignRow[]>(
        `brand_campaigns?id=eq.${encodeURIComponent(claim.campaign_id)}&limit=1`,
      );
      const campaign = camps[0];
      if (!campaign) {
        throw new EdgeHttpError(404, "CAMPAIGN_NOT_FOUND");
      }

      const nowDate = nowFn();
      const nowIso = nowDate.toISOString();

      if (input.action === "submit_deliverable") {
        if (claim.status === "EXPIRED") {
          throw new EdgeHttpError(409, "CLAIM_EXPIRED");
        }
        if (!input.brandContentToggle || !hasDisclosureHashtags(input.caption, input.hashtags)) {
          throw new EdgeHttpError(422, "DISCLOSURE_MISSING");
        }
        if (hasGreenwashingClaim(input.caption)) {
          throw new EdgeHttpError(422, "GREENWASHING_BLOCKED");
        }
        const competitorConflicts = findCompetitorConflicts(input.detectedBrands, campaign.competitor_exclusions);
        const snapshotHash = await computeTagSnapshotSha256({
          campaignId: campaign.id,
          claimId: claim.id,
          caption: input.caption,
          hashtags: input.hashtags,
          brandContentToggle: input.brandContentToggle,
          audioTier: claim.audio_tier,
          capturedAt: nowIso,
        });
        if (competitorConflicts.length > 0) {
          throw new EdgeHttpError(422, "VISION_COMPETITOR_DETECTED", "Competitor brand detected", {
            detected_competitors: competitorConflicts,
          });
        }

        const inserted = await rest<CampaignEscrowEntryRow[]>("campaign_escrow_ledger", {
          method: "POST",
          prefer: "return=representation",
          body: {
            claim_id: claim.id,
            campaign_id: campaign.id,
            user_id: params.auth.userId,
            status: "BLOCAT",
            caption: input.caption,
            hashtags: input.hashtags,
            brand_content_toggle: input.brandContentToggle,
            tag_snapshot_sha256: snapshotHash,
            vision_competitor_clear: true,
            detected_competitors: [],
            t0_locked_at: nowIso,
            gross_amount_bani: campaign.payout_reserve_bani,
            platform_fee_bani: 0,
            tax_withheld_bani: 0,
            net_payout_bani: campaign.payout_reserve_bani,
            invoice_required: false,
            sponsor_cui_vat: campaign.sponsor_cui_vat,
          },
        });
        return { escrow: inserted[0] };
      }

      const entries = await rest<CampaignEscrowEntryRow[]>(
        `campaign_escrow_ledger?claim_id=eq.${encodeURIComponent(claim.id)}&limit=1`,
      );
      const entry = entries[0];
      if (!entry) {
        throw new EdgeHttpError(404, "ESCROW_NOT_FOUND");
      }

      if (input.action === "checkpoint") {
        if (!input.tagStillPresent) {
          await rest(`campaign_escrow_ledger?id=eq.${encodeURIComponent(entry.id)}`, {
            method: "PATCH",
            prefer: "return=minimal",
            body: { status: "DISPUTED_TAG_REMOVED" },
            allowEmpty: true,
          });
          throw new EdgeHttpError(409, "DISCLOSURE_TAG_REMOVED");
        }
        const elapsedMs = nowDate.getTime() - Date.parse(entry.t0_locked_at);
        const transitions: Record<string, { expectedStatus: string; minMs: number; nextStatus: string; field: string }> = {
          T24: { expectedStatus: "BLOCAT", minMs: HOURS_24_MS, nextStatus: "T24_OK", field: "t24_checked_at" },
          T48: { expectedStatus: "T24_OK", minMs: HOURS_48_MS, nextStatus: "T48_OK", field: "t48_checked_at" },
          T72: { expectedStatus: "T48_OK", minMs: HOURS_72_MS, nextStatus: "T72_VERIFIED", field: "t72_verified_at" },
        };
        const rule = transitions[input.checkpoint];
        if (entry.status !== rule.expectedStatus) {
          throw new EdgeHttpError(409, "INVALID_ESCROW_TRANSITION");
        }
        if (elapsedMs < rule.minMs) {
          throw new EdgeHttpError(409, "CHECKPOINT_TOO_EARLY");
        }
        const updated = await rest<CampaignEscrowEntryRow[]>(
          `campaign_escrow_ledger?id=eq.${encodeURIComponent(entry.id)}`,
          {
            method: "PATCH",
            prefer: "return=representation",
            body: { status: rule.nextStatus, [rule.field]: nowIso },
          },
        );
        return { escrow: updated[0] };
      }

      if (entry.status !== "T72_VERIFIED") {
        throw new EdgeHttpError(409, "ESCROW_NOT_READY_FOR_SETTLEMENT");
      }

      const grossAmountBani =
        input.grossAmountBani ??
        (input.viewsVerified !== undefined && campaign.payout_rate_eur_cents > 0
          ? Math.max(100, Math.round((input.viewsVerified / 10_000) * campaign.payout_rate_eur_cents * 5))
          : entry.gross_amount_bani);
      const breakdown = computeEscrowSettlement({
        payoutRail: input.payoutRail,
        taxRegime: input.taxRegime,
        grossAmountBani,
      });

      const settled = await rest<CampaignEscrowEntryRow[]>(
        `campaign_escrow_ledger?id=eq.${encodeURIComponent(entry.id)}`,
        {
          method: "PATCH",
          prefer: "return=representation",
          body: {
            status: "ELIBERAT",
            settled_at: nowIso,
            payout_rail: breakdown.payout_rail,
            tax_regime: breakdown.tax_regime,
            gross_amount_bani: breakdown.gross_amount_bani,
            platform_fee_bani: breakdown.platform_fee_bani,
            tax_withheld_bani: breakdown.tax_withheld_bani,
            net_payout_bani: breakdown.net_payout_bani,
            invoice_required: breakdown.invoice_required,
          },
        },
      );

      await rest(`campaign_claims?id=eq.${encodeURIComponent(claim.id)}`, {
        method: "PATCH",
        prefer: "return=minimal",
        body: { status: "COMPLETED", completed_at: nowIso },
        allowEmpty: true,
      });

      return { escrow: settled[0], settlement: breakdown };
    },
  };
}
