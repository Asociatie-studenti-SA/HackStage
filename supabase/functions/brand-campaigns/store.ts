/**
 * Deterministic offline sandbox store for Tier 6 "Colaborări"
 * (docs/SPEC.md Sections 6 & 11).
 *
 * Pre-seeds:
 *  - Page 4 campaigns: Coca-Cola, Fanta, Banca Transilvania, eMAG, Lidl,
 *    Ursus (alcohol — strictly hidden from <18 callers), and Festival Micro-Perk.
 *  - Adult verified creator, Stretch creator, <1k adult attendee, <18 minor
 *    attendee, and low-engagement bot profile for testing every gate offline.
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

export const CAMP_COCA_COLA_ID = "bc100000-0000-4000-8000-000000000001";
export const CAMP_FANTA_ID = "bc100000-0000-4000-8000-000000000002";
export const CAMP_BT_ID = "bc100000-0000-4000-8000-000000000003";
export const CAMP_EMAG_ID = "bc100000-0000-4000-8000-000000000004";
export const CAMP_LIDL_ID = "bc100000-0000-4000-8000-000000000005";
export const CAMP_URSUS_ID = "bc100000-0000-4000-8000-000000000006";
export const CAMP_MICRO_PERK_ID = "bc100000-0000-4000-8000-000000000007";

export const USER_ADULT_CREATOR = "seed-adult-creator";
export const USER_STRETCH_CREATOR = "seed-stretch-creator";
export const USER_CASUAL_ADULT = "seed-casual-18";
export const USER_MINOR_16 = "seed-minor-16";
export const USER_UNVERIFIED = "seed-unverified";
export const USER_BOT_CREATOR = "seed-bot-creator";

interface SandboxChannelRecord {
  channelId: string;
  handle: string;
  description: string;
  followers: number;
  medianViews10: number;
  engagementRate: number;
  postsLast90d: number;
}

export interface PartnersSandboxOptions {
  now?: () => Date;
  youtubeApiKey?: string;
  fetchImpl?: typeof fetch;
}

const DEFAULT_NOW = () => new Date("2026-12-12T20:00:00.000Z");

const ALCOHOL_WARNING_I18N = {
  ro: "Consumul excesiv de alcool dăunează grav sănătății. Interzis persoanelor sub 18 ani.",
  en: "Excessive alcohol consumption seriously harms health. Strictly 18+ only.",
};

function seedCampaigns(): BrandCampaignRow[] {
  return [
    {
      id: CAMP_COCA_COLA_ID,
      slug: "coca-cola-tiktok-nibiru",
      brand_name: "Coca-Cola",
      brand_handle: "@cocacolaro",
      platform: "tiktok",
      logo_plate_bg: "#FFFFFF",
      logo_url: "https://cdn.stagebuddy.ro/brands/coca-cola.webp",
      payout_rate_eur_cents: 2000,
      payout_label_i18n: { ro: "până la 20 € / 10K vizualizări", en: "up to €20 / 10K views" },
      total_budget_bani: 500_000,
      budget_remaining_bani: 500_000,
      payout_reserve_bani: 25_000,
      slots_total: 20,
      slots_remaining: 14,
      min_followers: 100_000,
      min_median_views: 5_000,
      min_engagement_rate: 3.0,
      min_posts_90d: 3,
      target_age_range: "23-35",
      is_alcohol: false,
      requires_18_plus: true,
      is_micro_perk: false,
      required_hashtag: "#NIBIRU",
      licensed_track_label: "Coca-Cola Summer Beat (TIER_A_BRAND_AD)",
      competitor_exclusions: ["pepsi", "mirinda", "7up"],
      cerinte_summary_i18n: {
        ro: "Public țintă: 23–35 ani · Minimum 100K urmăritori · Reel 15–30s · #publicitate",
        en: "Target audience: 23–35 · Min 100K followers · 15–30s Reel · #publicitate",
      },
      alcohol_warning_i18n: null,
      sponsor_cui_vat: "RO474152",
      niche_tags: ["music", "festival", "lifestyle"],
      is_active: true,
    },
    {
      id: CAMP_FANTA_ID,
      slug: "fanta-youtube-beach",
      brand_name: "Fanta",
      brand_handle: "@fantaro",
      platform: "youtube",
      logo_plate_bg: "#FFFFFF",
      logo_url: "https://cdn.stagebuddy.ro/brands/fanta.webp",
      payout_rate_eur_cents: 1500,
      payout_label_i18n: { ro: "până la 15 € / 10K vizualizări", en: "up to €15 / 10K views" },
      total_budget_bani: 300_000,
      budget_remaining_bani: 300_000,
      payout_reserve_bani: 15_000,
      slots_total: 20,
      slots_remaining: 12,
      min_followers: 10_000,
      min_median_views: 1_500,
      min_engagement_rate: 3.0,
      min_posts_90d: 3,
      target_age_range: "18-28",
      is_alcohol: false,
      requires_18_plus: true,
      is_micro_perk: false,
      required_hashtag: "#FantaCostinesti",
      licensed_track_label: "Fanta Orange Pulse (TIER_A_BRAND_AD)",
      competitor_exclusions: ["pepsi", "mirinda"],
      cerinte_summary_i18n: {
        ro: "YouTube Shorts · Minimum 10K abonați · #publicitate #FantaCostinesti",
        en: "YouTube Shorts · Min 10K subscribers · #publicitate #FantaCostinesti",
      },
      alcohol_warning_i18n: null,
      sponsor_cui_vat: "RO474152",
      niche_tags: ["festival", "vlog", "comedy"],
      is_active: true,
    },
    {
      id: CAMP_BT_ID,
      slug: "bt-instagram-cashless",
      brand_name: "Banca Transilvania",
      brand_handle: "@bancatransilvania",
      platform: "instagram",
      logo_plate_bg: "#F4F7FA",
      logo_url: "https://cdn.stagebuddy.ro/brands/bt.webp",
      payout_rate_eur_cents: 1800,
      payout_label_i18n: { ro: "până la 18 € / 10K vizualizări", en: "up to €18 / 10K views" },
      total_budget_bani: 400_000,
      budget_remaining_bani: 400_000,
      payout_reserve_bani: 20_000,
      slots_total: 15,
      slots_remaining: 10,
      min_followers: 25_000,
      min_median_views: 2_500,
      min_engagement_rate: 3.2,
      min_posts_90d: 3,
      target_age_range: "18-35",
      is_alcohol: false,
      requires_18_plus: true,
      is_micro_perk: false,
      required_hashtag: "#BTPayFestival",
      licensed_track_label: "BT Festival Groove (TIER_A_BRAND_AD)",
      competitor_exclusions: ["revolut", "ing", "bcr", "raiffeisen"],
      cerinte_summary_i18n: {
        ro: "Instagram Reels · Arată plata instant cu brățara · #publicitate #BTPayFestival",
        en: "Instagram Reels · Show instant wristband pay · #publicitate #BTPayFestival",
      },
      alcohol_warning_i18n: null,
      sponsor_cui_vat: "RO5022670",
      niche_tags: ["lifestyle", "tech", "festival"],
      is_active: true,
    },
    {
      id: CAMP_EMAG_ID,
      slug: "emag-youtube-gear",
      brand_name: "eMAG",
      brand_handle: "@emag",
      platform: "youtube",
      logo_plate_bg: "#FFFFFF",
      logo_url: "https://cdn.stagebuddy.ro/brands/emag.webp",
      payout_rate_eur_cents: 1600,
      payout_label_i18n: { ro: "până la 16 € / 10K vizualizări", en: "up to €16 / 10K views" },
      total_budget_bani: 320_000,
      budget_remaining_bani: 320_000,
      payout_reserve_bani: 16_000,
      slots_total: 16,
      slots_remaining: 9,
      min_followers: 5_000,
      min_median_views: 800,
      min_engagement_rate: 3.0,
      min_posts_90d: 3,
      target_age_range: "18-34",
      is_alcohol: false,
      requires_18_plus: true,
      is_micro_perk: false,
      required_hashtag: "#eMAGLaMare",
      licensed_track_label: "StageBuddy Sun Synth (TIER_A_BRAND_AD)",
      competitor_exclusions: ["altex", "flanco", "amazon"],
      cerinte_summary_i18n: {
        ro: "YouTube Shorts · Kit de festival · #publicitate #eMAGLaMare",
        en: "YouTube Shorts · Festival survival kit · #publicitate #eMAGLaMare",
      },
      alcohol_warning_i18n: null,
      sponsor_cui_vat: "RO14399840",
      niche_tags: ["tech", "festival", "vlog"],
      is_active: true,
    },
    {
      id: CAMP_LIDL_ID,
      slug: "lidl-tiktok-fresh",
      brand_name: "Lidl",
      brand_handle: "@lidlromania",
      platform: "tiktok",
      logo_plate_bg: "#0050AA",
      logo_url: "https://cdn.stagebuddy.ro/brands/lidl.webp",
      payout_rate_eur_cents: 1400,
      payout_label_i18n: { ro: "până la 14 € / 10K vizualizări", en: "up to €14 / 10K views" },
      total_budget_bani: 280_000,
      budget_remaining_bani: 280_000,
      payout_reserve_bani: 14_000,
      slots_total: 20,
      slots_remaining: 11,
      min_followers: 15_000,
      min_median_views: 2_000,
      min_engagement_rate: 3.0,
      min_posts_90d: 3,
      target_age_range: "18-35",
      is_alcohol: false,
      requires_18_plus: true,
      is_micro_perk: false,
      required_hashtag: "#LidlCostinesti",
      licensed_track_label: "Costinești Sunset Beat (TIER_A_BRAND_AD)",
      competitor_exclusions: ["kaufland", "carrefour", "megaimage"],
      cerinte_summary_i18n: {
        ro: "TikTok · Gustări de plajă · #publicitate #LidlCostinesti",
        en: "TikTok · Beach snack haul · #publicitate #LidlCostinesti",
      },
      alcohol_warning_i18n: null,
      sponsor_cui_vat: "RO22891860",
      niche_tags: ["food", "festival", "lifestyle"],
      is_active: true,
    },
    {
      id: CAMP_URSUS_ID,
      slug: "ursus-instagram-18plus",
      brand_name: "Ursus",
      brand_handle: "@ursusro",
      platform: "instagram",
      logo_plate_bg: "#F8F5EE",
      logo_url: "https://cdn.stagebuddy.ro/brands/ursus.webp",
      payout_rate_eur_cents: 2200,
      payout_label_i18n: { ro: "până la 22 € / 10K vizualizări", en: "up to €22 / 10K views" },
      total_budget_bani: 440_000,
      budget_remaining_bani: 440_000,
      payout_reserve_bani: 22_000,
      slots_total: 10,
      slots_remaining: 6,
      min_followers: 10_000,
      min_median_views: 1_500,
      min_engagement_rate: 3.5,
      min_posts_90d: 3,
      target_age_range: "18-35",
      is_alcohol: true,
      requires_18_plus: true,
      is_micro_perk: false,
      required_hashtag: "#UrsusStage",
      licensed_track_label: "Ursus Golden Hour (TIER_A_BRAND_AD)",
      competitor_exclusions: ["heineken", "tuborg", "bergenbier", "timisoreana"],
      cerinte_summary_i18n: {
        ro: "Strict 18+ · Instagram Reels · Fără branduri concurente · #publicitate",
        en: "Strictly 18+ · Instagram Reels · No rival beer logos · #publicitate",
      },
      alcohol_warning_i18n: ALCOHOL_WARNING_I18N,
      sponsor_cui_vat: "RO199095",
      niche_tags: ["music", "festival", "nightlife"],
      is_active: true,
    },
    {
      id: CAMP_MICRO_PERK_ID,
      slug: "stagebuddy-micro-perk-merch",
      brand_name: "StageBuddy Merch",
      brand_handle: "@stagebuddyro",
      platform: "youtube",
      logo_plate_bg: "#FFFFFF",
      logo_url: "https://cdn.stagebuddy.ro/brands/stagebuddy.webp",
      payout_rate_eur_cents: 0,
      payout_label_i18n: { ro: "Voucher Apă + Bandană Festival", en: "Water + Festival Bandana Perk" },
      total_budget_bani: 100_000,
      budget_remaining_bani: 88_000,
      payout_reserve_bani: 1_000,
      slots_total: 100,
      slots_remaining: 88,
      min_followers: 0,
      min_median_views: 0,
      min_engagement_rate: 0,
      min_posts_90d: 0,
      target_age_range: "14-35",
      is_alcohol: false,
      requires_18_plus: false,
      is_micro_perk: true,
      required_hashtag: "#StageBuddyVibe",
      licensed_track_label: "StageBuddy Anthem (TIER_A_BRAND_AD)",
      competitor_exclusions: [],
      cerinte_summary_i18n: {
        ro: "Micro-Misiune Festival (<1k & <18) · Clip de 15s cu prietenii · #publicitate",
        en: "Festival Micro-Quest (<1k & <18) · 15s clip with friends · #publicitate",
      },
      alcohol_warning_i18n: null,
      sponsor_cui_vat: "RO99000111",
      niche_tags: ["festival", "friends"],
      is_active: true,
    },
  ];
}

function seedTickets(): Map<string, { ticketId: string; isAdult18Plus: boolean; ageTier: AgeTier }> {
  return new Map([
    [USER_ADULT_CREATOR, { ticketId: "tk-adult-01", isAdult18Plus: true, ageTier: "18_PLUS_VERIFIED" }],
    [USER_STRETCH_CREATOR, { ticketId: "tk-adult-02", isAdult18Plus: true, ageTier: "18_PLUS_VERIFIED" }],
    [USER_CASUAL_ADULT, { ticketId: "tk-adult-03", isAdult18Plus: true, ageTier: "18_PLUS_VERIFIED" }],
    [USER_BOT_CREATOR, { ticketId: "tk-adult-04", isAdult18Plus: true, ageTier: "18_PLUS_VERIFIED" }],
    [USER_MINOR_16, { ticketId: "tk-minor-16", isAdult18Plus: false, ageTier: "MINOR_OR_UNVERIFIED" }],
  ]);
}

function seedCreators(): Map<string, CreatorMetricsSnapshot> {
  return new Map([
    [
      USER_ADULT_CREATOR,
      {
        user_id: USER_ADULT_CREATOR,
        verified_platforms: ["tiktok", "instagram", "youtube"],
        youtube_handle: "@andrei.vibe",
        followers: 125_000,
        median_views_10: 18_400,
        engagement_rate: 5.4,
        posts_last_90d: 14,
        completion_rate_eb: 0.94,
        niche_tags: ["music", "festival", "lifestyle", "vlog"],
      },
    ],
    [
      USER_STRETCH_CREATOR,
      {
        user_id: USER_STRETCH_CREATOR,
        verified_platforms: ["tiktok", "youtube"],
        youtube_handle: "@stretch.creator",
        followers: 72_000, // qualifies for <=72k campaigns, stretch (within 40%) for 100k Coca-Cola!
        median_views_10: 4_500, // within 40% of 5,000
        engagement_rate: 3.6,
        posts_last_90d: 6,
        completion_rate_eb: 0.86,
        niche_tags: ["festival", "lifestyle"],
      },
    ],
    [
      USER_CASUAL_ADULT,
      {
        user_id: USER_CASUAL_ADULT,
        verified_platforms: ["youtube"],
        youtube_handle: "@casual.fan",
        followers: 450,
        median_views_10: 120,
        engagement_rate: 4.1,
        posts_last_90d: 2,
        completion_rate_eb: 0.72,
        niche_tags: ["festival"],
      },
    ],
    [
      USER_BOT_CREATOR,
      {
        user_id: USER_BOT_CREATOR,
        verified_platforms: ["youtube", "tiktok", "instagram"],
        youtube_handle: "@bot.farm",
        followers: 50_000,
        median_views_10: 120, // < 300 baseline & 0.0024 ratio (< 0.05)
        engagement_rate: 0.4, // < 3.0% baseline
        posts_last_90d: 1, // < 3 baseline
        completion_rate_eb: 0.3,
        niche_tags: ["festival"],
      },
    ],
    [
      USER_MINOR_16,
      {
        user_id: USER_MINOR_16,
        verified_platforms: ["tiktok", "youtube"],
        youtube_handle: "@minor.vlogger",
        followers: 15_000,
        median_views_10: 2_100,
        engagement_rate: 4.8,
        posts_last_90d: 8,
        completion_rate_eb: 0.88,
        niche_tags: ["festival", "friends"],
      },
    ],
  ]);
}

function seedYouTubeChannels(): Map<string, SandboxChannelRecord> {
  return new Map([
    [
      "@andrei.vibe",
      {
        channelId: "UC_ANDREI_VIBE_01",
        handle: "@andrei.vibe",
        description: "Beach, Please! Costinești creator · SB-7F4K",
        followers: 125_000,
        medianViews10: 18_400,
        engagementRate: 5.4,
        postsLast90d: 14,
      },
    ],
    [
      "@festcrew",
      {
        channelId: "UC_FESTCREW_02",
        handle: "@festcrew",
        description: "Official Costinești vibe check · SB-9A2C",
        followers: 48_000,
        medianViews10: 7_200,
        engagementRate: 4.8,
        postsLast90d: 9,
      },
    ],
    [
      "@stretch.creator",
      {
        channelId: "UC_STRETCH_03",
        handle: "@stretch.creator",
        description: "Music & festival edits · SB-4M8P",
        followers: 72_000,
        medianViews10: 4_500,
        engagementRate: 3.6,
        postsLast90d: 6,
      },
    ],
    [
      "@bot.farm",
      {
        channelId: "UC_BOTFARM_04",
        handle: "@bot.farm",
        description: "Channel SB-1B0T",
        followers: 50_000,
        medianViews10: 120,
        engagementRate: 0.4,
        postsLast90d: 1,
      },
    ],
    [
      "@nomatch.channel",
      {
        channelId: "UC_NOMATCH_05",
        handle: "@nomatch.channel",
        description: "No verification tag in bio yet",
        followers: 22_000,
        medianViews10: 3_100,
        engagementRate: 4.0,
        postsLast90d: 5,
      },
    ],
  ]);
}

const DETERMINISTIC_SANDBOX_CODES: Readonly<Record<string, string>> = {
  "@andrei.vibe": "SB-7F4K",
  "@festcrew": "SB-9A2C",
  "@stretch.creator": "SB-4M8P",
  "@bot.farm": "SB-1B0T",
  "@nomatch.channel": "SB-8X3Q",
};

export class PartnersSandboxStore implements PartnersBackend {
  readonly mode = "sandbox" as const;

  private readonly now: () => Date;
  private readonly youtubeApiKey?: string;
  private readonly fetchImpl?: typeof fetch;
  private readonly campaigns: Map<string, BrandCampaignRow>;
  private readonly tickets: Map<string, { ticketId: string; isAdult18Plus: boolean; ageTier: AgeTier }>;
  private readonly creators: Map<string, CreatorMetricsSnapshot>;
  private readonly youtubeChannels: Map<string, SandboxChannelRecord>;
  private readonly savedByUser: Map<string, Set<string>> = new Map();
  private readonly verifications: Map<string, CreatorVerificationRow> = new Map();
  private readonly claims: Map<string, CampaignClaimRow> = new Map();
  private readonly escrowEntries: Map<string, CampaignEscrowEntryRow> = new Map();
  private readonly wristbandCreditsBani: Map<string, number> = new Map();
  private seqCounter = 1;

  constructor(options: PartnersSandboxOptions = {}) {
    this.now = options.now ?? DEFAULT_NOW;
    this.youtubeApiKey = options.youtubeApiKey;
    this.fetchImpl = options.fetchImpl;
    this.campaigns = new Map(seedCampaigns().map((c) => [c.id, c]));
    this.tickets = seedTickets();
    this.creators = seedCreators();
    this.youtubeChannels = seedYouTubeChannels();
  }

  private nextId(prefix: string): string {
    const id = `${prefix}-${String(this.seqCounter).padStart(4, "0")}`;
    this.seqCounter += 1;
    return id;
  }

  /** Test helper to update a sandbox YouTube channel bio offline. */
  simulateYouTubeBioUpdate(handle: string, description: string): void {
    const normalized = handle.trim().toLowerCase().startsWith("@")
      ? handle.trim().toLowerCase()
      : `@${handle.trim().toLowerCase()}`;
    const existing = this.youtubeChannels.get(normalized);
    if (existing) {
      existing.description = description;
    } else {
      this.youtubeChannels.set(normalized, {
        channelId: `UC_SANDBOX_${normalized.slice(1).toUpperCase()}`,
        handle: normalized,
        description,
        followers: 15_000,
        medianViews10: 2_400,
        engagementRate: 4.5,
        postsLast90d: 7,
      });
    }
  }

  getWristbandBalanceBani(userId: string): number {
    return this.wristbandCreditsBani.get(userId) ?? 0;
  }

  getCampaignSnapshot(campaignId: string): BrandCampaignRow | null {
    this.expireStaleClaims();
    const row = this.campaigns.get(campaignId);
    return row ? { ...row } : null;
  }

  expireStaleClaims(): number {
    const nowMs = this.now().getTime();
    let expiredCount = 0;
    for (const claim of this.claims.values()) {
      if (claim.status === "ACTIVE" && Date.parse(claim.expires_at) <= nowMs) {
        claim.status = "EXPIRED";
        const campaign = this.campaigns.get(claim.campaign_id);
        if (campaign) {
          campaign.slots_remaining = Math.min(campaign.slots_total, campaign.slots_remaining + 1);
          campaign.budget_remaining_bani = Math.min(
            campaign.total_budget_bani,
            campaign.budget_remaining_bani + campaign.payout_reserve_bani,
          );
        }
        expiredCount += 1;
      }
    }
    return expiredCount;
  }

  async resolveAuth(request: Request, options: { required: boolean }): Promise<PartnerAuthContext | null> {
    const authHeader = request.headers.get("authorization");
    let userId: string | null = null;
    let jwtAdult = false;
    let jwtAgeTier: AgeTier = "MINOR_OR_UNVERIFIED";
    let jwtTicketId: string | null = null;

    if (authHeader) {
      const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
      if (!match || !match[1].trim()) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      const claims = decodeJwtClaimsUnsafe(match[1].trim());
      if (!claims || typeof claims.sub !== "string" || !claims.sub.trim()) {
        if (claims && claims.role === "anon" && !options.required) {
          return null;
        }
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      userId = claims.sub.trim();
      const appMeta =
        typeof claims.app_metadata === "object" && claims.app_metadata !== null
          ? (claims.app_metadata as Record<string, unknown>)
          : {};
      jwtAdult = appMeta.is_adult_18_plus === true && appMeta.age_tier === "18_PLUS_VERIFIED";
      jwtAgeTier = jwtAdult ? "18_PLUS_VERIFIED" : "MINOR_OR_UNVERIFIED";
      jwtTicketId = typeof appMeta.ticket_id === "string" ? appMeta.ticket_id : null;
    } else {
      const headerUser = request.headers.get("x-user-id")?.trim();
      if (headerUser && headerUser.toLowerCase() !== "anon") {
        userId = headerUser;
      }
    }

    if (!userId) {
      if (options.required) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      return null;
    }

    const seededTicket = this.tickets.get(userId);
    if (seededTicket) {
      return {
        userId,
        ticketId: seededTicket.ticketId,
        isAdult18Plus: seededTicket.isAdult18Plus,
        ageTier: seededTicket.ageTier,
        ticketLinked: true,
      };
    }

    if (authHeader) {
      return {
        userId,
        ticketId: jwtTicketId,
        isAdult18Plus: jwtAdult,
        ageTier: jwtAgeTier,
        ticketLinked: jwtTicketId !== null,
      };
    }

    const headerAgeTier = request.headers.get("x-age-tier")?.trim();
    const ticketLinked = request.headers.get("x-ticket-linked") === "true";
    const isAdult = headerAgeTier === "18_PLUS_VERIFIED" && ticketLinked;
    return {
      userId,
      ticketId: ticketLinked ? `tk-${userId}` : null,
      isAdult18Plus: isAdult,
      ageTier: isAdult ? "18_PLUS_VERIFIED" : "MINOR_OR_UNVERIFIED",
      ticketLinked,
    };
  }

  async listBrandCampaigns(params: {
    auth: PartnerAuthContext | null;
    platform: CampaignPlatformFilter;
    savedOnly: boolean;
  }): Promise<BrandCampaignsResponse> {
    this.expireStaleClaims();

    const ageTier: AgeTier = params.auth?.ageTier ?? "MINOR_OR_UNVERIFIED";
    const alcoholAllowed = ageTier === "18_PLUS_VERIFIED";
    const creator = params.auth ? (this.creators.get(params.auth.userId) ?? null) : null;
    const savedSet = params.auth ? (this.savedByUser.get(params.auth.userId) ?? new Set<string>()) : new Set<string>();

    const visibleCampaigns = [...this.campaigns.values()].filter((c) => {
      if (!c.is_active) return false;
      if (c.is_alcohol && !alcoholAllowed) return false;
      if (params.platform !== "all" && c.platform !== params.platform) return false;
      if (params.savedOnly && !savedSet.has(c.id)) return false;
      return true;
    });

    const ranked = visibleCampaigns
      .map((campaign) =>
        rankBrandCampaign({
          campaign,
          ageTier,
          creator,
          saved: savedSet.has(campaign.id),
        }),
      )
      .sort((a, b) => b.rank_score - a.rank_score || a.brand_name.localeCompare(b.brand_name));

    const visibleSavedIds = ranked.filter((c) => c.saved).map((c) => c.id);

    return {
      mode: "sandbox",
      age_tier: ageTier,
      platform_filter: params.platform,
      campaigns: ranked,
      tiers: {
        tier1_qualified: ranked.filter((c) => c.tier === 1),
        tier2_stretch: ranked.filter((c) => c.tier === 2),
        tier3_locked: ranked.filter((c) => c.tier === 3 && !c.is_micro_perk),
        micro_perks: ranked.filter((c) => c.is_micro_perk),
      },
      saved_campaign_ids: visibleSavedIds,
      alcohol_excluded: !alcoholAllowed,
      creator_profile: creator,
    };
  }

  async toggleBookmark(params: {
    auth: PartnerAuthContext;
    campaignId: string;
    action: BookmarkAction;
  }): Promise<BookmarkToggleResponse> {
    const campaign = this.campaigns.get(params.campaignId);
    if (!campaign || !campaign.is_active) {
      throw new EdgeHttpError(404, "CAMPAIGN_NOT_FOUND");
    }
    if (campaign.is_alcohol && params.auth.ageTier !== "18_PLUS_VERIFIED") {
      throw new EdgeHttpError(404, "CAMPAIGN_NOT_FOUND");
    }

    let savedSet = this.savedByUser.get(params.auth.userId);
    if (!savedSet) {
      savedSet = new Set<string>();
      this.savedByUser.set(params.auth.userId, savedSet);
    }

    if (params.action === "save") {
      savedSet.add(params.campaignId);
    } else if (params.action === "unsave") {
      savedSet.delete(params.campaignId);
    } else if (savedSet.has(params.campaignId)) {
      savedSet.delete(params.campaignId);
    } else {
      savedSet.add(params.campaignId);
    }

    return {
      campaign_id: params.campaignId,
      saved: savedSet.has(params.campaignId),
      saved_campaign_ids: [...savedSet],
    };
  }

  async handleYouTubeVerify(params: {
    auth: PartnerAuthContext;
    action: "challenge" | "verify";
    handle: string;
    bioCode?: string;
    challengeId?: string;
  }): Promise<YouTubeChallengeResponse | YouTubeVerifyResponse> {
    const startMs = Date.now();
    const nowDate = this.now();

    if (params.action === "challenge") {
      const code =
        DETERMINISTIC_SANDBOX_CODES[params.handle] ??
        `SB-${Math.abs(hashString(`${params.auth.userId}:${params.handle}`))
          .toString(36)
          .toUpperCase()
          .padStart(4, "0")
          .slice(0, 4)}`;
      const challengeId = this.nextId("ytc");
      const expiresAt = new Date(nowDate.getTime() + 15 * 60 * 1000).toISOString();
      const row: CreatorVerificationRow = {
        id: challengeId,
        user_id: params.auth.userId,
        platform: "youtube",
        handle: params.handle,
        bio_code: code,
        status: "PENDING",
        external_channel_id: null,
        followers_count: 0,
        median_views_10: 0,
        engagement_rate: 0,
        posts_last_90d: 0,
        issued_at: nowDate.toISOString(),
        expires_at: expiresAt,
        verified_at: null,
      };
      this.verifications.set(`${params.auth.userId}::${params.handle}`, row);
      return {
        action: "challenge",
        challenge_id: challengeId,
        platform: "youtube",
        handle: params.handle,
        bio_code: code,
        status: "PENDING",
        expires_at: expiresAt,
        latency_ms: Math.max(1, Date.now() - startMs),
      };
    }

    const stored = this.verifications.get(`${params.auth.userId}::${params.handle}`);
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

    if (this.youtubeApiKey) {
      const yt = await lookupYouTubeChannelByHandle({
        handle: params.handle,
        apiKey: this.youtubeApiKey,
        fetchImpl: this.fetchImpl,
      });
      if (!yt.description.toUpperCase().includes(expectedCode)) {
        stored.status = "FAILED";
        throw new EdgeHttpError(422, "BIO_CODE_NOT_FOUND", "SB-XXXX code missing from YouTube channel description");
      }
      stored.status = "VERIFIED";
      stored.external_channel_id = yt.channelId;
      stored.followers_count = yt.followersCount;
      stored.median_views_10 = yt.medianViews10;
      stored.engagement_rate = yt.engagementRate;
      stored.posts_last_90d = yt.postsLast90d;
      stored.verified_at = nowDate.toISOString();
      this.upsertCreatorMetrics(params.auth.userId, params.handle, yt);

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
    }

    const channel = this.youtubeChannels.get(params.handle);
    if (!channel) {
      throw new EdgeHttpError(404, "YOUTUBE_CHANNEL_NOT_FOUND");
    }
    if (!channel.description.toUpperCase().includes(expectedCode)) {
      stored.status = "FAILED";
      throw new EdgeHttpError(422, "BIO_CODE_NOT_FOUND", "SB-XXXX code missing from YouTube channel description");
    }

    const antiFake = evaluateAntiFakeBaselines({
      followers: channel.followers,
      median_views_10: channel.medianViews10,
      engagement_rate: channel.engagementRate,
      posts_last_90d: channel.postsLast90d,
    });

    stored.status = "VERIFIED";
    stored.external_channel_id = channel.channelId;
    stored.followers_count = channel.followers;
    stored.median_views_10 = channel.medianViews10;
    stored.engagement_rate = channel.engagementRate;
    stored.posts_last_90d = channel.postsLast90d;
    stored.verified_at = nowDate.toISOString();

    this.upsertCreatorMetrics(params.auth.userId, params.handle, {
      followersCount: channel.followers,
      medianViews10: channel.medianViews10,
      engagementRate: channel.engagementRate,
      postsLast90d: channel.postsLast90d,
    });

    return {
      action: "verify",
      verified: true,
      challenge_id: stored.id,
      platform: "youtube",
      handle: params.handle,
      channel_id: channel.channelId,
      bio_code: expectedCode,
      followers_count: channel.followers,
      anti_fake: antiFake,
      source: "sandbox",
      latency_ms: Math.max(1, Date.now() - startMs),
    };
  }

  private upsertCreatorMetrics(
    userId: string,
    handle: string,
    stats: {
      followersCount: number;
      medianViews10: number;
      engagementRate: number;
      postsLast90d: number;
    },
  ): void {
    const existing = this.creators.get(userId);
    if (existing) {
      if (!existing.verified_platforms.includes("youtube")) {
        existing.verified_platforms.push("youtube");
      }
      existing.youtube_handle = handle;
      existing.followers = Math.max(existing.followers, stats.followersCount);
      existing.median_views_10 = Math.max(existing.median_views_10, stats.medianViews10);
      existing.engagement_rate = Math.max(existing.engagement_rate, stats.engagementRate);
      existing.posts_last_90d = Math.max(existing.posts_last_90d, stats.postsLast90d);
      return;
    }
    this.creators.set(userId, {
      user_id: userId,
      verified_platforms: ["youtube"],
      youtube_handle: handle,
      followers: stats.followersCount,
      median_views_10: stats.medianViews10,
      engagement_rate: stats.engagementRate,
      posts_last_90d: stats.postsLast90d,
      completion_rate_eb: 0.85,
      niche_tags: ["festival"],
    });
  }

  async claimCampaign(params: {
    auth: PartnerAuthContext;
    campaignId: string;
    audioChoice: AudioChoice;
    videoId?: string;
  }): Promise<CampaignClaimResponse> {
    this.expireStaleClaims();

    const campaign = this.campaigns.get(params.campaignId);
    if (!campaign || !campaign.is_active) {
      throw new EdgeHttpError(404, "CAMPAIGN_NOT_FOUND");
    }

    if ((campaign.is_alcohol || campaign.requires_18_plus) && params.auth.ageTier !== "18_PLUS_VERIFIED") {
      throw new EdgeHttpError(
        403,
        "AGE_18_VERIFIED_REQUIRED",
        "EU DSA Art. 28 & Legea 148/2000 require verified 18+ ticket claims",
      );
    }

    const creator = this.creators.get(params.auth.userId) ?? null;
    if (!campaign.is_micro_perk) {
      if (!creator || !creator.verified_platforms.includes(campaign.platform)) {
        throw new EdgeHttpError(403, "PLATFORM_NOT_VERIFIED", `Verify ${campaign.platform} account first`);
      }
      const antiFake = evaluateAntiFakeBaselines(creator);
      if (!antiFake.passed) {
        throw new EdgeHttpError(403, "ANTI_FAKE_BASELINE_FAILED", "Anti-fake creator baselines not met", {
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

    const duplicate = [...this.claims.values()].find(
      (c) => c.user_id === params.auth.userId && c.campaign_id === campaign.id && c.status === "ACTIVE",
    );
    if (duplicate) {
      throw new EdgeHttpError(409, "ALREADY_CLAIMED");
    }

    if (campaign.slots_remaining <= 0 || campaign.budget_remaining_bani < campaign.payout_reserve_bani) {
      throw new EdgeHttpError(409, "CAMPAIGN_SLOTS_EXHAUSTED");
    }

    // Atomic slot & budget decrement
    campaign.slots_remaining -= 1;
    campaign.budget_remaining_bani -= campaign.payout_reserve_bani;

    const nowMs = this.now().getTime();
    const claimedAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + CLAIM_TTL_MS).toISOString();
    const mandatoryHashtags = ["#publicitate", "#ad", campaign.required_hashtag];
    const audioTier = params.audioChoice === "ORIGINAL_MIC_VOICE_ONLY" ? "TIER_B_ORGANIC" : "TIER_A_BRAND_AD";
    const audioLabel =
      params.audioChoice === "ORIGINAL_MIC_VOICE_ONLY"
        ? "Original Mic / Voice Only"
        : campaign.licensed_track_label;

    const claim: CampaignClaimRow = {
      id: this.nextId("clm"),
      campaign_id: campaign.id,
      user_id: params.auth.userId,
      status: "ACTIVE",
      audio_choice: params.audioChoice,
      audio_tier: audioTier,
      audio_label: audioLabel,
      disclosure_locked: true,
      mandatory_hashtags: mandatoryHashtags,
      brand_handle: campaign.brand_handle,
      video_id: params.videoId ?? null,
      claimed_at: claimedAt,
      expires_at: expiresAt,
      completed_at: null,
    };
    this.claims.set(claim.id, claim);

    return {
      claim,
      campaign_slots_remaining: campaign.slots_remaining,
      budget_remaining_bani: campaign.budget_remaining_bani,
      ttl_hours: 24,
      deep_link: `stagebuddy://create?campaign_id=${campaign.id}`,
      handoff_lock: {
        campaign_id: campaign.id,
        brand_handle: campaign.brand_handle,
        mandatory_hashtags: mandatoryHashtags,
        disclosure_locked: true,
        burn_into_video: false,
        audio_choice: params.audioChoice,
        audio_tier: audioTier,
        audio_label: audioLabel,
        cna_116_2026_notice_required: (creator?.followers ?? 0) >= CNA_116_2026_FOLLOWERS_THRESHOLD,
      },
    };
  }

  async getEscrowLedger(params: {
    auth: PartnerAuthContext;
    claimId?: string;
  }): Promise<EscrowLedgerResponse> {
    this.expireStaleClaims();
    const entries = [...this.escrowEntries.values()].filter((e) => {
      if (e.user_id !== params.auth.userId) return false;
      if (params.claimId && e.claim_id !== params.claimId) return false;
      return true;
    });
    return { mode: "sandbox", entries };
  }

  async transitionEscrow(params: {
    auth: PartnerAuthContext;
    input: ValidatedEscrowAction;
  }): Promise<Record<string, unknown>> {
    this.expireStaleClaims();
    const { input } = params;
    const claim = this.claims.get(input.claimId);
    if (!claim || claim.user_id !== params.auth.userId) {
      throw new EdgeHttpError(404, "CLAIM_NOT_FOUND");
    }
    const campaign = this.campaigns.get(claim.campaign_id);
    if (!campaign) {
      throw new EdgeHttpError(404, "CAMPAIGN_NOT_FOUND");
    }

    const nowDate = this.now();
    const nowIso = nowDate.toISOString();

    if (input.action === "submit_deliverable") {
      if (claim.status === "EXPIRED") {
        throw new EdgeHttpError(409, "CLAIM_EXPIRED");
      }
      if (!input.brandContentToggle || !hasDisclosureHashtags(input.caption, input.hashtags)) {
        throw new EdgeHttpError(
          422,
          "DISCLOSURE_MISSING",
          "Legea 363/2007 requires upfront #publicitate/#ad and brand_content_toggle=true",
        );
      }
      if (hasGreenwashingClaim(input.caption)) {
        throw new EdgeHttpError(
          422,
          "GREENWASHING_BLOCKED",
          "OUG 18/2026 blocks unsubstantiated greenwashing claims",
        );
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
        const blockedEntry: CampaignEscrowEntryRow = {
          id: this.nextId("esc"),
          claim_id: claim.id,
          campaign_id: campaign.id,
          user_id: params.auth.userId,
          status: "BLOCKED_COMPETITOR",
          caption: input.caption,
          hashtags: input.hashtags,
          brand_content_toggle: input.brandContentToggle,
          tag_snapshot_sha256: snapshotHash,
          vision_competitor_clear: false,
          detected_competitors: competitorConflicts,
          t0_locked_at: nowIso,
          t24_checked_at: null,
          t48_checked_at: null,
          t72_verified_at: null,
          settled_at: null,
          payout_rail: null,
          tax_regime: null,
          gross_amount_bani: campaign.payout_reserve_bani,
          platform_fee_bani: 0,
          tax_withheld_bani: 0,
          net_payout_bani: 0,
          invoice_required: false,
          sponsor_cui_vat: campaign.sponsor_cui_vat,
        };
        this.escrowEntries.set(claim.id, blockedEntry);
        throw new EdgeHttpError(422, "VISION_COMPETITOR_DETECTED", "Competitor brand detected in video frames", {
          detected_competitors: competitorConflicts,
          escrow: blockedEntry,
        });
      }

      if (input.videoId) {
        claim.video_id = input.videoId;
      }

      const entry: CampaignEscrowEntryRow = {
        id: this.nextId("esc"),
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
        t24_checked_at: null,
        t48_checked_at: null,
        t72_verified_at: null,
        settled_at: null,
        payout_rail: null,
        tax_regime: null,
        gross_amount_bani: campaign.payout_reserve_bani,
        platform_fee_bani: 0,
        tax_withheld_bani: 0,
        net_payout_bani: campaign.payout_reserve_bani,
        invoice_required: false,
        sponsor_cui_vat: campaign.sponsor_cui_vat,
      };
      this.escrowEntries.set(claim.id, entry);
      return { escrow: entry };
    }

    const entry = this.escrowEntries.get(claim.id);
    if (!entry) {
      throw new EdgeHttpError(404, "ESCROW_NOT_FOUND", "Submit deliverable at T+0h first");
    }

    if (input.action === "checkpoint") {
      if (!input.tagStillPresent) {
        entry.status = "DISPUTED_TAG_REMOVED";
        throw new EdgeHttpError(409, "DISCLOSURE_TAG_REMOVED", "Paid partnership disclosure was removed before T+72h", {
          escrow: entry,
        });
      }

      const elapsedMs = nowDate.getTime() - Date.parse(entry.t0_locked_at);
      if (input.checkpoint === "T24") {
        if (entry.status !== "BLOCAT") {
          throw new EdgeHttpError(409, "INVALID_ESCROW_TRANSITION");
        }
        if (elapsedMs < HOURS_24_MS) {
          throw new EdgeHttpError(409, "CHECKPOINT_TOO_EARLY", "T+24h has not elapsed yet");
        }
        entry.status = "T24_OK";
        entry.t24_checked_at = nowIso;
        return { escrow: entry };
      }

      if (input.checkpoint === "T48") {
        if (entry.status !== "T24_OK") {
          throw new EdgeHttpError(409, "INVALID_ESCROW_TRANSITION");
        }
        if (elapsedMs < HOURS_48_MS) {
          throw new EdgeHttpError(409, "CHECKPOINT_TOO_EARLY", "T+48h has not elapsed yet");
        }
        entry.status = "T48_OK";
        entry.t48_checked_at = nowIso;
        return { escrow: entry };
      }

      if (entry.status !== "T48_OK") {
        throw new EdgeHttpError(409, "INVALID_ESCROW_TRANSITION");
      }
      if (elapsedMs < HOURS_72_MS) {
        throw new EdgeHttpError(409, "CHECKPOINT_TOO_EARLY", "T+72h has not elapsed yet");
      }
      entry.status = "T72_VERIFIED";
      entry.t72_verified_at = nowIso;
      return { escrow: entry };
    }

    // settle
    if (entry.status !== "T72_VERIFIED") {
      throw new EdgeHttpError(409, "ESCROW_NOT_READY_FOR_SETTLEMENT", "Escrow must reach T72_VERIFIED before settlement");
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

    entry.status = "ELIBERAT";
    entry.settled_at = nowIso;
    entry.payout_rail = breakdown.payout_rail;
    entry.tax_regime = breakdown.tax_regime;
    entry.gross_amount_bani = breakdown.gross_amount_bani;
    entry.platform_fee_bani = breakdown.platform_fee_bani;
    entry.tax_withheld_bani = breakdown.tax_withheld_bani;
    entry.net_payout_bani = breakdown.net_payout_bani;
    entry.invoice_required = breakdown.invoice_required;

    claim.status = "COMPLETED";
    claim.completed_at = nowIso;

    if (breakdown.payout_rail === "wristband") {
      const currentBalance = this.wristbandCreditsBani.get(params.auth.userId) ?? 0;
      this.wristbandCreditsBani.set(params.auth.userId, currentBalance + breakdown.net_payout_bani);
    }

    return {
      escrow: entry,
      settlement: breakdown,
      wristband_balance_bani: this.getWristbandBalanceBani(params.auth.userId),
    };
  }
}

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash;
}

let defaultPartnersSandboxStore: PartnersSandboxStore | null = null;

export function getDefaultPartnersSandboxStore(): PartnersSandboxStore {
  if (!defaultPartnersSandboxStore) {
    defaultPartnersSandboxStore = new PartnersSandboxStore();
  }
  return defaultPartnersSandboxStore;
}

export function resetDefaultPartnersSandboxStore(options: PartnersSandboxOptions = {}): PartnersSandboxStore {
  defaultPartnersSandboxStore = new PartnersSandboxStore(options);
  return defaultPartnersSandboxStore;
}
