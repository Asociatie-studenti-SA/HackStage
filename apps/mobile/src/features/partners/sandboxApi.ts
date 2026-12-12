import {
  generateBioCode,
  isValidBioCode,
  normalizeYouTubeHandle,
  verifyBioCodePresence,
  evaluateAntiFakeBaselines,
  evaluateCompetitorExclusion,
  evaluateDisclosureCompliance,
} from "../../../../../packages/shared/src/partners/index.ts";
import type {
  AgeTier,
  AudioChoice,
  CampaignClaimResult,
  CampaignPlatformFilter,
  CreatorMetricsSnapshot,
  EscrowCheckpoint,
  EscrowLedgerEntry,
  PartnerCampaign,
  PartnerCampaignFeedPayload,
  PartnerTicketClaims,
  PayoutRail,
  TaxRegime,
  YouTubeChallengeResult,
  YouTubeVerifyResult,
} from "./contracts.ts";
import {
  buildClaimCreateDeepLink,
  filterVisibleCampaignsForAgeTier,
  rankPartnerCampaign,
  resolveAuthoritativeAgeTier,
} from "./partnersLogic.ts";

export class PartnersApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message?: string) {
    super(message ?? code);
    this.status = status;
    this.code = code;
  }
}

export const CAMP_COCA_COLA_ID = "bc100000-0000-4000-8000-000000000001";
export const CAMP_FANTA_ID = "bc100000-0000-4000-8000-000000000002";
export const CAMP_BT_ID = "bc100000-0000-4000-8000-000000000003";
export const CAMP_EMAG_ID = "bc100000-0000-4000-8000-000000000004";
export const CAMP_LIDL_ID = "bc100000-0000-4000-8000-000000000005";
export const CAMP_URSUS_ID = "bc100000-0000-4000-8000-000000000006";
export const CAMP_MICRO_PERK_ID = "bc100000-0000-4000-8000-000000000007";

const ALCOHOL_WARNING_I18N = {
  ro: "Consumul excesiv de alcool dăunează grav sănătății. Interzis persoanelor sub 18 ani.",
  en: "Excessive alcohol consumption seriously harms health. Strictly 18+ only.",
} as const;

function createSeedCampaigns(): PartnerCampaign[] {
  return [
    {
      id: CAMP_COCA_COLA_ID,
      slug: "coca-cola-tiktok-nibiru",
      brand_id: "coca-cola",
      brand_name: "Coca-Cola",
      brand_handle: "@cocacolaro",
      brand_monogram: "CC",
      platform: "tiktok",
      logo_plate_variant: "white",
      logo_url: "https://cdn.stagebuddy.ro/brands/coca-cola.webp",
      payout_rate_eur_cents: 2000,
      payout_label_i18n: { ro: "până la 20 € / 10K vizualizări", en: "up to €20 / 10K views" },
      payout_reserve_bani: 25_000,
      slots_total: 20,
      slots_remaining: 14,
      claim_ttl_hours: 24,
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
        ro: "Clip creativ Coca-Cola · #publicitate #NIBIRU",
        en: "Creative Coca-Cola clip · #publicitate #NIBIRU",
      },
      deliverable_brief_i18n: {
        ro: "Reel 15–30s la apus cu produsul Coca-Cola în prim-plan.",
        en: "15–30s sunset Reel featuring Coca-Cola upfront.",
      },
      alcohol_warning_i18n: null,
      sponsor_cui_vat: "RO474152",
      niche_tags: ["music", "festival", "lifestyle"],
      projected_reach: 120_000,
      has_substantiated_green_proof: false,
      is_active: true,
    },
    {
      id: CAMP_FANTA_ID,
      slug: "fanta-youtube-beach",
      brand_id: "fanta",
      brand_name: "Fanta",
      brand_handle: "@fantaro",
      brand_monogram: "FN",
      platform: "youtube",
      logo_plate_variant: "white",
      logo_url: "https://cdn.stagebuddy.ro/brands/fanta.webp",
      payout_rate_eur_cents: 1500,
      payout_label_i18n: { ro: "până la 15 € / 10K vizualizări", en: "up to €15 / 10K views" },
      payout_reserve_bani: 15_000,
      slots_total: 20,
      slots_remaining: 12,
      claim_ttl_hours: 24,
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
        ro: "YouTube Shorts de pe plajă · #publicitate #FantaCostinesti",
        en: "Beach YouTube Shorts · #publicitate #FantaCostinesti",
      },
      deliverable_brief_i18n: {
        ro: "YouTube Short 15–25s în zona de plajă cu eticheta vizibilă.",
        en: "15–25s beach YouTube Short with clear product framing.",
      },
      alcohol_warning_i18n: null,
      sponsor_cui_vat: "RO474152",
      niche_tags: ["festival", "vlog", "comedy"],
      projected_reach: 45_000,
      has_substantiated_green_proof: false,
      is_active: true,
    },
    {
      id: CAMP_BT_ID,
      slug: "bt-instagram-cashless",
      brand_id: "bt",
      brand_name: "Banca Transilvania",
      brand_handle: "@bancatransilvania",
      brand_monogram: "BT",
      platform: "instagram",
      logo_plate_variant: "soft",
      logo_url: "https://cdn.stagebuddy.ro/brands/bt.webp",
      payout_rate_eur_cents: 1800,
      payout_label_i18n: { ro: "până la 18 € / 10K vizualizări", en: "up to €18 / 10K views" },
      payout_reserve_bani: 20_000,
      slots_total: 15,
      slots_remaining: 10,
      claim_ttl_hours: 24,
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
        ro: "Instagram Reels · Plata instant cu brățara · #publicitate",
        en: "Instagram Reels · Instant wristband pay · #publicitate",
      },
      deliverable_brief_i18n: {
        ro: "Arată plata rapidă cu brățara BT la standurile de mâncare.",
        en: "Showcase instant wristband payment at food stalls.",
      },
      alcohol_warning_i18n: null,
      sponsor_cui_vat: "RO5022670",
      niche_tags: ["lifestyle", "tech", "festival"],
      projected_reach: 65_000,
      has_substantiated_green_proof: false,
      is_active: true,
    },
    {
      id: CAMP_EMAG_ID,
      slug: "emag-youtube-gear",
      brand_id: "emag",
      brand_name: "eMAG",
      brand_handle: "@emag",
      brand_monogram: "eM",
      platform: "youtube",
      logo_plate_variant: "white",
      logo_url: "https://cdn.stagebuddy.ro/brands/emag.webp",
      payout_rate_eur_cents: 1600,
      payout_label_i18n: { ro: "până la 16 € / 10K vizualizări", en: "up to €16 / 10K views" },
      payout_reserve_bani: 16_000,
      slots_total: 16,
      slots_remaining: 9,
      claim_ttl_hours: 24,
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
      deliverable_brief_i18n: {
        ro: "Prezintă 3 accesorii esențiale de festival în 20 secunde.",
        en: "Showcase 3 festival must-have accessories in 20 seconds.",
      },
      alcohol_warning_i18n: null,
      sponsor_cui_vat: "RO14399840",
      niche_tags: ["tech", "festival", "vlog"],
      projected_reach: 35_000,
      has_substantiated_green_proof: false,
      is_active: true,
    },
    {
      id: CAMP_LIDL_ID,
      slug: "lidl-tiktok-fresh",
      brand_id: "lidl",
      brand_name: "Lidl",
      brand_handle: "@lidlromania",
      brand_monogram: "LD",
      platform: "tiktok",
      logo_plate_variant: "lidl_blue",
      logo_url: "https://cdn.stagebuddy.ro/brands/lidl.webp",
      payout_rate_eur_cents: 1400,
      payout_label_i18n: { ro: "până la 14 € / 10K vizualizări", en: "up to €14 / 10K views" },
      payout_reserve_bani: 14_000,
      slots_total: 20,
      slots_remaining: 11,
      claim_ttl_hours: 24,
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
      deliverable_brief_i18n: {
        ro: "Haul rapid cu gustări proaspete din zona Lidl Beach.",
        en: "Quick fresh beach snack haul from Lidl Beach.",
      },
      alcohol_warning_i18n: null,
      sponsor_cui_vat: "RO22891860",
      niche_tags: ["food", "festival", "lifestyle"],
      projected_reach: 42_000,
      has_substantiated_green_proof: false,
      is_active: true,
    },
    {
      id: CAMP_URSUS_ID,
      slug: "ursus-instagram-18plus",
      brand_id: "ursus",
      brand_name: "Ursus",
      brand_handle: "@ursusro",
      brand_monogram: "UR",
      platform: "instagram",
      logo_plate_variant: "ursus_cream",
      logo_url: "https://cdn.stagebuddy.ro/brands/ursus.webp",
      payout_rate_eur_cents: 2200,
      payout_label_i18n: { ro: "până la 22 € / 10K vizualizări", en: "up to €22 / 10K views" },
      payout_reserve_bani: 22_000,
      slots_total: 10,
      slots_remaining: 6,
      claim_ttl_hours: 24,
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
      deliverable_brief_i18n: {
        ro: "Reel 18+ la scena Ursus cu eticheta vizibilă și avertisment legal.",
        en: "18+ Reel at Ursus Stage with clear label and legal notice.",
      },
      alcohol_warning_i18n: ALCOHOL_WARNING_I18N,
      sponsor_cui_vat: "RO199095",
      niche_tags: ["music", "festival", "nightlife"],
      projected_reach: 55_000,
      has_substantiated_green_proof: false,
      is_active: true,
    },
    {
      id: CAMP_MICRO_PERK_ID,
      slug: "stagebuddy-micro-perk-merch",
      brand_id: "stagebuddy",
      brand_name: "StageBuddy Merch",
      brand_handle: "@stagebuddyro",
      brand_monogram: "SB",
      platform: "youtube",
      logo_plate_variant: "soft",
      logo_url: "https://cdn.stagebuddy.ro/brands/stagebuddy.webp",
      payout_rate_eur_cents: 0,
      payout_label_i18n: { ro: "Voucher Apă + Bandană Festival", en: "Water + Festival Bandana Perk" },
      payout_reserve_bani: 1_000,
      slots_total: 100,
      slots_remaining: 88,
      claim_ttl_hours: 24,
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
      deliverable_brief_i18n: {
        ro: "Clip de 15s cu gașca la răsărit pentru voucher gratuit de apă și bandană.",
        en: "15s sunrise clip with friends for a free water and bandana perk.",
      },
      alcohol_warning_i18n: null,
      sponsor_cui_vat: "RO99000111",
      niche_tags: ["festival", "friends"],
      projected_reach: 5_000,
      has_substantiated_green_proof: false,
      is_active: true,
    },
  ];
}

interface SandboxChannelEntry {
  readonly channelId: string;
  readonly handle: string;
  description: string;
  readonly followers: number;
  readonly medianViews10: number;
  readonly engagementRate: number;
  readonly postsLast90d: number;
}

const DETERMINISTIC_SANDBOX_CODES: Readonly<Record<string, string>> = {
  "@andrei.vibe": "SB-7F4K",
  "@festcrew": "SB-9A2C",
  "@stretch.creator": "SB-4M8P",
  "@bot.farm": "SB-1B0T",
  "@nomatch.channel": "SB-8X3Q",
};

function createSeedChannels(): Map<string, SandboxChannelEntry> {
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

function createSeedCreatorProfiles(): Map<string, CreatorMetricsSnapshot> {
  return new Map([
    [
      "usr_adult_creator",
      {
        user_id: "usr_adult_creator",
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
      "usr_stretch_creator",
      {
        user_id: "usr_stretch_creator",
        verified_platforms: ["tiktok", "instagram", "youtube"],
        youtube_handle: "@stretch.creator",
        followers: 72_000,
        median_views_10: 4_500,
        engagement_rate: 3.6,
        posts_last_90d: 6,
        completion_rate_eb: 0.86,
        niche_tags: ["festival", "lifestyle"],
      },
    ],
    [
      "usr_stagebuddy_guest",
      {
        user_id: "usr_stagebuddy_guest",
        verified_platforms: ["youtube"],
        youtube_handle: null,
        followers: 450,
        median_views_10: 120,
        engagement_rate: 4.1,
        posts_last_90d: 2,
        completion_rate_eb: 0.72,
        niche_tags: ["festival"],
      },
    ],
  ]);
}

export interface PartnersSandboxOptions {
  readonly now?: () => Date;
  readonly edgeBaseUrl?: string;
  readonly fetchImpl?: typeof fetch;
}

export class PartnersSandboxStore {
  private readonly now: () => Date;
  private readonly edgeBaseUrl?: string;
  private readonly fetchImpl?: typeof fetch;
  private readonly campaigns: Map<string, PartnerCampaign>;
  private readonly creators: Map<string, CreatorMetricsSnapshot>;
  private readonly channels: Map<string, SandboxChannelEntry>;
  private readonly savedByUser: Map<string, Set<string>> = new Map();
  private readonly challenges: Map<string, { challengeId: string; code: string; handle: string; expiresAtMs: number }> = new Map();
  private readonly claims: Map<string, CampaignClaimResult> = new Map();
  private readonly escrowByClaim: Map<string, EscrowLedgerEntry> = new Map();
  private seq = 1;

  constructor(options: PartnersSandboxOptions = {}) {
    this.now = options.now ?? (() => new Date("2026-12-12T20:00:00.000Z"));
    this.edgeBaseUrl = options.edgeBaseUrl;
    this.fetchImpl = options.fetchImpl;
    this.campaigns = new Map(createSeedCampaigns().map((c) => [c.id, c]));
    this.creators = createSeedCreatorProfiles();
    this.channels = createSeedChannels();
  }

  private nextId(prefix: string): string {
    const id = `${prefix}-${String(this.seq).padStart(4, "0")}`;
    this.seq += 1;
    return id;
  }

  setCreatorMetrics(userId: string, snapshot: CreatorMetricsSnapshot): void {
    this.creators.set(userId, snapshot);
  }

  simulateChannelBio(handle: string, description: string): void {
    const normalized = normalizeYouTubeHandle(handle).toLowerCase();
    const existing = this.channels.get(normalized);
    if (existing) {
      existing.description = description;
      return;
    }
    this.channels.set(normalized, {
      channelId: `UC_SANDBOX_${normalized.slice(1).toUpperCase()}`,
      handle: normalized,
      description,
      followers: 18_500,
      medianViews10: 2_800,
      engagementRate: 4.5,
      postsLast90d: 8,
    });
  }

  listCampaigns(params: {
    readonly userId: string;
    readonly ticketClaims: PartnerTicketClaims | null | undefined;
    readonly platform?: CampaignPlatformFilter;
    readonly savedOnly?: boolean;
  }): PartnerCampaignFeedPayload {
    const platform = params.platform ?? "all";
    const savedOnly = params.savedOnly ?? false;
    const ageTier: AgeTier = resolveAuthoritativeAgeTier(params.ticketClaims);
    const savedSet = this.savedByUser.get(params.userId) ?? new Set<string>();
    const creator = this.creators.get(params.userId) ?? null;

    const visible = filterVisibleCampaignsForAgeTier([...this.campaigns.values()], ageTier).filter(
      (campaign) => {
        if (platform !== "all" && campaign.platform !== platform) return false;
        if (savedOnly && !savedSet.has(campaign.id)) return false;
        return true;
      },
    );

    const ranked = visible
      .map((campaign) =>
        rankPartnerCampaign({
          campaign,
          ageTier,
          creator,
          saved: savedSet.has(campaign.id),
        }),
      )
      .sort((a, b) => b.rank_score - a.rank_score || a.brand_name.localeCompare(b.brand_name));

    return {
      mode: "sandbox",
      age_tier: ageTier,
      platform_filter: platform,
      campaigns: ranked,
      tiers: {
        tier1_qualified: ranked.filter((c) => c.tier === 1),
        tier2_stretch: ranked.filter((c) => c.tier === 2),
        tier3_locked: ranked.filter((c) => c.tier === 3 && !c.is_micro_perk),
        micro_perks: ranked.filter((c) => c.is_micro_perk),
      },
      saved_campaign_ids: ranked.filter((c) => c.saved).map((c) => c.id),
      alcohol_excluded: ageTier !== "18_PLUS_VERIFIED",
      creator_profile: creator,
    };
  }

  toggleBookmark(params: {
    readonly userId: string;
    readonly ticketClaims: PartnerTicketClaims | null | undefined;
    readonly campaignId: string;
  }): { readonly campaign_id: string; readonly saved: boolean; readonly saved_campaign_ids: readonly string[] } {
    const campaign = this.campaigns.get(params.campaignId);
    const ageTier = resolveAuthoritativeAgeTier(params.ticketClaims);
    if (!campaign || !campaign.is_active || (campaign.is_alcohol && ageTier !== "18_PLUS_VERIFIED")) {
      throw new PartnersApiError(404, "CAMPAIGN_NOT_FOUND");
    }
    let saved = this.savedByUser.get(params.userId);
    if (!saved) {
      saved = new Set<string>();
      this.savedByUser.set(params.userId, saved);
    }
    if (saved.has(params.campaignId)) {
      saved.delete(params.campaignId);
    } else {
      saved.add(params.campaignId);
    }
    return {
      campaign_id: params.campaignId,
      saved: saved.has(params.campaignId),
      saved_campaign_ids: [...saved],
    };
  }

  async issueYouTubeChallenge(params: {
    readonly userId: string;
    readonly handle: string;
    readonly authBearerToken?: string;
  }): Promise<YouTubeChallengeResult> {
    const normalized = normalizeYouTubeHandle(params.handle).toLowerCase();
    const startMs = Date.now();

    if (this.edgeBaseUrl && this.fetchImpl) {
      const response = await this.fetchImpl(`${this.edgeBaseUrl}/functions/v1/youtube-verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(params.authBearerToken ? { Authorization: `Bearer ${params.authBearerToken}` } : {}),
        },
        body: JSON.stringify({ action: "challenge", handle: normalized }),
      });
      if (!response.ok) {
        throw new PartnersApiError(response.status, "YOUTUBE_CHALLENGE_FAILED");
      }
      const data = (await response.json()) as YouTubeChallengeResult;
      return data;
    }

    const deterministicCode = DETERMINISTIC_SANDBOX_CODES[normalized];
    const code =
      deterministicCode && isValidBioCode(deterministicCode)
        ? deterministicCode
        : generateBioCode();
    const challengeId = this.nextId("ytc");
    const expiresAtMs = this.now().getTime() + 15 * 60 * 1000;
    this.challenges.set(`${params.userId}::${normalized}`, {
      challengeId,
      code,
      handle: normalized,
      expiresAtMs,
    });

    return {
      action: "challenge",
      challenge_id: challengeId,
      handle: normalized,
      bio_code: code,
      expires_at: new Date(expiresAtMs).toISOString(),
      latency_ms: Math.max(12, Date.now() - startMs),
    };
  }

  async verifyYouTubeBioCode(params: {
    readonly userId: string;
    readonly handle: string;
    readonly bioCode?: string;
    readonly challengeId?: string;
    readonly authBearerToken?: string;
  }): Promise<YouTubeVerifyResult> {
    const normalized = normalizeYouTubeHandle(params.handle).toLowerCase();
    const startMs = Date.now();

    if (this.edgeBaseUrl && this.fetchImpl) {
      const response = await this.fetchImpl(`${this.edgeBaseUrl}/functions/v1/youtube-verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(params.authBearerToken ? { Authorization: `Bearer ${params.authBearerToken}` } : {}),
        },
        body: JSON.stringify({
          action: "verify",
          handle: normalized,
          bio_code: params.bioCode,
          challenge_id: params.challengeId,
        }),
      });
      if (!response.ok) {
        throw new PartnersApiError(response.status, "BIO_CODE_NOT_FOUND");
      }
      const data = (await response.json()) as {
        challenge_id: string;
        handle: string;
        channel_id: string;
        bio_code: string;
        followers_count: number;
        anti_fake?: { passed: boolean; failed_gates: string[] };
        latency_ms: number;
      };
      return {
        action: "verify",
        verified: true,
        challenge_id: data.challenge_id,
        handle: data.handle,
        channel_id: data.channel_id,
        bio_code: data.bio_code,
        followers_count: data.followers_count,
        median_views_10: 0,
        engagement_rate: 0,
        posts_last_90d: 0,
        anti_fake_passed: data.anti_fake?.passed ?? true,
        anti_fake_reasons: data.anti_fake?.failed_gates ?? [],
        within_soft_target: data.latency_ms <= 500,
        latency_ms: data.latency_ms,
        source: "edge_function",
      };
    }

    const stored = this.challenges.get(`${params.userId}::${normalized}`);
    if (!stored) {
      throw new PartnersApiError(404, "CHALLENGE_NOT_FOUND");
    }
    if (this.now().getTime() >= stored.expiresAtMs) {
      throw new PartnersApiError(410, "CHALLENGE_EXPIRED");
    }
    const expectedCode = params.bioCode ?? stored.code;
    if (expectedCode !== stored.code) {
      throw new PartnersApiError(422, "BIO_CODE_MISMATCH");
    }

    const channel = this.channels.get(normalized);
    if (!channel) {
      throw new PartnersApiError(404, "YOUTUBE_CHANNEL_NOT_FOUND");
    }

    const elapsedMs = Math.max(42, Date.now() - startMs);
    const presence = verifyBioCodePresence({
      expectedCode,
      channelBio: channel.description,
      elapsedMs,
    });
    if (!presence.verified) {
      throw new PartnersApiError(422, "BIO_CODE_NOT_FOUND");
    }

    const antiFake = evaluateAntiFakeBaselines({
      followers: channel.followers,
      medianViews: channel.medianViews10,
      engagementRatePct: channel.engagementRate,
      postsLast90Days: channel.postsLast90d,
    });

    const existingCreator = this.creators.get(params.userId);
    const mergedPlatforms = new Set(existingCreator?.verified_platforms ?? []);
    mergedPlatforms.add("youtube");
    this.creators.set(params.userId, {
      user_id: params.userId,
      verified_platforms: [...mergedPlatforms],
      youtube_handle: normalized,
      followers: Math.max(existingCreator?.followers ?? 0, channel.followers),
      median_views_10: Math.max(existingCreator?.median_views_10 ?? 0, channel.medianViews10),
      engagement_rate: Math.max(existingCreator?.engagement_rate ?? 0, channel.engagementRate),
      posts_last_90d: Math.max(existingCreator?.posts_last_90d ?? 0, channel.postsLast90d),
      completion_rate_eb: existingCreator?.completion_rate_eb ?? 0.9,
      niche_tags: existingCreator?.niche_tags ?? ["festival", "vlog"],
    });

    return {
      action: "verify",
      verified: true,
      challenge_id: stored.challengeId,
      handle: normalized,
      channel_id: channel.channelId,
      bio_code: expectedCode,
      followers_count: channel.followers,
      median_views_10: channel.medianViews10,
      engagement_rate: channel.engagementRate,
      posts_last_90d: channel.postsLast90d,
      anti_fake_passed: antiFake.passed,
      anti_fake_reasons: antiFake.reasons,
      within_soft_target: presence.withinSoftTarget,
      latency_ms: presence.elapsedMs,
      source: "sandbox",
    };
  }

  claimCampaign(params: {
    readonly userId: string;
    readonly ticketClaims: PartnerTicketClaims | null | undefined;
    readonly campaignId: string;
    readonly audioChoice: AudioChoice;
  }): CampaignClaimResult {
    const campaign = this.campaigns.get(params.campaignId);
    if (!campaign || !campaign.is_active) {
      throw new PartnersApiError(404, "CAMPAIGN_NOT_FOUND");
    }

    const ageTier = resolveAuthoritativeAgeTier(params.ticketClaims);
    if ((campaign.is_alcohol || campaign.requires_18_plus) && ageTier !== "18_PLUS_VERIFIED") {
      throw new PartnersApiError(403, "AGE_18_VERIFIED_REQUIRED");
    }

    const creator = this.creators.get(params.userId) ?? null;
    if (!campaign.is_micro_perk) {
      if (!creator || !creator.verified_platforms.includes(campaign.platform)) {
        throw new PartnersApiError(403, "PLATFORM_NOT_VERIFIED");
      }
      const antiFake = evaluateAntiFakeBaselines({
        followers: creator.followers,
        medianViews: creator.median_views_10,
        engagementRatePct: creator.engagement_rate,
        postsLast90Days: creator.posts_last_90d,
      });
      if (!antiFake.passed) {
        throw new PartnersApiError(403, "ANTI_FAKE_BASELINE_FAILED");
      }
      if (
        creator.followers < campaign.min_followers ||
        creator.median_views_10 < campaign.min_median_views ||
        creator.engagement_rate < campaign.min_engagement_rate ||
        creator.posts_last_90d < campaign.min_posts_90d
      ) {
        throw new PartnersApiError(403, "CAMPAIGN_THRESHOLD_NOT_MET");
      }
    }

    const existingClaim = [...this.claims.values()].find(
      (c) => c.campaign_id === campaign.id && c.status === "ACTIVE",
    );
    if (existingClaim) {
      return existingClaim;
    }

    if (campaign.slots_remaining <= 0) {
      throw new PartnersApiError(409, "CAMPAIGN_SLOTS_EXHAUSTED");
    }

    const updatedCampaign: PartnerCampaign = {
      ...campaign,
      slots_remaining: campaign.slots_remaining - 1,
    };
    this.campaigns.set(campaign.id, updatedCampaign);

    const nowMs = this.now().getTime();
    const claimedAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + 24 * 60 * 60 * 1000).toISOString();
    const deepLinkPayload = buildClaimCreateDeepLink(updatedCampaign, params.audioChoice);
    const audioLabel =
      params.audioChoice === "ORIGINAL_MIC_VOICE_ONLY"
        ? "Original Mic / Voice Only"
        : updatedCampaign.licensed_track_label;

    const claim: CampaignClaimResult = {
      claim_id: this.nextId("clm"),
      campaign_id: updatedCampaign.id,
      status: "ACTIVE",
      audio_choice: params.audioChoice,
      audio_tier: deepLinkPayload.params.audio_tier,
      audio_label: audioLabel,
      brand_handle: updatedCampaign.brand_handle,
      mandatory_hashtags: ["#publicitate", "#ad", updatedCampaign.required_hashtag],
      disclosure_locked: true,
      burn_into_video: false,
      ttl_hours: 24,
      claimed_at: claimedAt,
      expires_at: expiresAt,
      campaign_slots_remaining: updatedCampaign.slots_remaining,
      deep_link: deepLinkPayload.deepLink,
      cna_116_2026_notice_required:
        (creator?.followers ?? 0) >= 100_000 || updatedCampaign.projected_reach >= 100_000,
    };
    this.claims.set(claim.claim_id, claim);

    const escrowEntry: EscrowLedgerEntry = {
      id: this.nextId("esc"),
      claim_id: claim.claim_id,
      campaign_id: updatedCampaign.id,
      status: "BLOCAT",
      caption: `${updatedCampaign.brand_handle} ${claim.mandatory_hashtags.join(" ")}`,
      hashtags: claim.mandatory_hashtags,
      brand_content_toggle: true,
      tag_snapshot_sha256: `sha256-${claim.claim_id}-t0`,
      vision_competitor_clear: true,
      detected_competitors: [],
      t0_locked_at: claimedAt,
      t24_checked_at: null,
      t48_checked_at: null,
      t72_verified_at: null,
      settled_at: null,
      payout_rail: null,
      tax_regime: null,
      gross_amount_bani: updatedCampaign.payout_reserve_bani,
      tax_withheld_bani: 0,
      net_payout_bani: updatedCampaign.payout_reserve_bani,
      invoice_required: false,
      sponsor_cui_vat: updatedCampaign.sponsor_cui_vat,
    };
    this.escrowByClaim.set(claim.claim_id, escrowEntry);

    return claim;
  }

  getClaimForCampaign(campaignId: string): CampaignClaimResult | null {
    for (const claim of this.claims.values()) {
      if (claim.campaign_id === campaignId && claim.status === "ACTIVE") {
        return claim;
      }
    }
    return null;
  }

  getEscrowForClaim(claimId: string): EscrowLedgerEntry | null {
    return this.escrowByClaim.get(claimId) ?? null;
  }

  evaluateDeliverableEscrow(params: {
    readonly claimId: string;
    readonly caption: string;
    readonly hashtags: readonly string[];
    readonly detectedBrands: readonly string[];
  }): EscrowLedgerEntry {
    const claim = this.claims.get(params.claimId);
    if (!claim) {
      throw new PartnersApiError(404, "CLAIM_NOT_FOUND");
    }
    const campaign = this.campaigns.get(claim.campaign_id);
    const existing = this.escrowByClaim.get(params.claimId);
    if (!campaign || !existing) {
      throw new PartnersApiError(404, "ESCROW_NOT_FOUND");
    }

    const disclosure = evaluateDisclosureCompliance({
      caption: params.caption,
      hashtags: params.hashtags,
      isPaid: !campaign.is_micro_perk,
      hasSubstantiatedGreenProof: campaign.has_substantiated_green_proof,
    });
    if (!disclosure.compliant) {
      throw new PartnersApiError(422, disclosure.reasons[0] ?? "DISCLOSURE_MISSING");
    }

    const vision = evaluateCompetitorExclusion({
      campaignBrand: campaign.brand_name,
      excludedBrands: campaign.competitor_exclusions,
      detectedBrands: params.detectedBrands,
    });

    const nextEntry: EscrowLedgerEntry = {
      ...existing,
      caption: params.caption,
      hashtags: [...params.hashtags],
      status: vision.passed ? "BLOCAT" : "BLOCKED_COMPETITOR",
      vision_competitor_clear: vision.passed,
      detected_competitors: [...vision.violations],
    };
    this.escrowByClaim.set(params.claimId, nextEntry);
    return nextEntry;
  }

  advanceEscrowCheckpoint(params: {
    readonly claimId: string;
    readonly checkpoint: EscrowCheckpoint;
    readonly tagStillPresent: boolean;
  }): EscrowLedgerEntry {
    const existing = this.escrowByClaim.get(params.claimId);
    if (!existing) {
      throw new PartnersApiError(404, "ESCROW_NOT_FOUND");
    }
    const nowIso = this.now().toISOString();
    if (!params.tagStillPresent) {
      const disputed: EscrowLedgerEntry = {
        ...existing,
        status: "DISPUTED_TAG_REMOVED",
      };
      this.escrowByClaim.set(params.claimId, disputed);
      return disputed;
    }

    const next: EscrowLedgerEntry =
      params.checkpoint === "T24"
        ? { ...existing, status: "T24_OK", t24_checked_at: nowIso }
        : params.checkpoint === "T48"
          ? { ...existing, status: "T48_OK", t48_checked_at: nowIso }
          : { ...existing, status: "T72_VERIFIED", t72_verified_at: nowIso };
    this.escrowByClaim.set(params.claimId, next);
    return next;
  }

  settleEscrow(params: {
    readonly claimId: string;
    readonly payoutRail: PayoutRail;
    readonly taxRegime: TaxRegime;
  }): EscrowLedgerEntry {
    const existing = this.escrowByClaim.get(params.claimId);
    if (!existing) {
      throw new PartnersApiError(404, "ESCROW_NOT_FOUND");
    }
    const gross = existing.gross_amount_bani;
    const taxWithheld =
      params.payoutRail === "wristband" || params.taxRegime === "pfa_srl"
        ? 0
        : Math.round(gross * 0.1);
    const settled: EscrowLedgerEntry = {
      ...existing,
      status: "ELIBERAT",
      settled_at: this.now().toISOString(),
      payout_rail: params.payoutRail,
      tax_regime: params.taxRegime,
      tax_withheld_bani: taxWithheld,
      net_payout_bani: gross - taxWithheld,
      invoice_required: params.payoutRail !== "wristband" && params.taxRegime === "pfa_srl",
    };
    this.escrowByClaim.set(params.claimId, settled);
    return settled;
  }
}
