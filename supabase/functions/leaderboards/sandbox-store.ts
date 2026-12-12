/**
 * Deterministic Tier 4 offline sandbox store implementing RanksBackendAdapter
 * when SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are unset.
 */

import { DEFAULT_SANDBOX_USER_ID } from "../_shared/sandbox-seed.ts";
import { getDefaultSandboxStore, type SandboxStore } from "../_shared/sandbox-store.ts";
import { EdgeHttpError, type AppRole } from "../_shared/types.ts";
import { sanitizeAppRole } from "../_shared/validation.ts";
import { assertCreatorAccountEligible } from "./anti-fraud.ts";
import { buildLeaderboardsResponse, rankVerifiedVideoBoard } from "./projection.ts";
import { classifyPollTier } from "./scoring.ts";
import {
  buildAccountOnlyAntiFraudReport,
  buildTop3MilestoneNotification,
  computeNextPollMeta,
  decodeJwtPayloadUnsafe,
  fetchYouTubeChannelMetadata,
  hasClipSubmissionFields,
  prepareAndEvaluateClipSync,
} from "./sync-helpers.ts";
import type {
  ClipFraudReviewRecord,
  CreatorExternalAccountRecord,
  CreatorSyncInput,
  CreatorSyncResponse,
  LeaderboardSnapshotRecord,
  LeaderboardsQuery,
  LeaderboardsResponse,
  MapExplorerRecord,
  MilestoneNotificationPayload,
  RanksBackendAdapter,
  RanksRuntimeOverrides,
  VideoPlatformId,
  ViewerIdentityContext,
} from "./types.ts";

const USER_1 = "a1000000-0000-4000-8000-000000000001"; // Andreea (18+, VIP)
const USER_2 = "a1000000-0000-4000-8000-000000000002"; // Ioana (18+, GA)
const USER_3 = "a1000000-0000-4000-8000-000000000003"; // Radu (18+, PROMENADE)
const USER_4 = "a1000000-0000-4000-8000-000000000004"; // Bianca (15yo minor)
const USER_5 = "a1000000-0000-4000-8000-000000000005"; // Mihai (wbt_ops, 18+)

const KNOWN_TIER1_TICKET_CODES = [
  "BP26-VIP-004821",
  "BP26-GA-118734",
  "BP26-PRM-055209",
  "BP26-GA-120911",
  "BP26-BKS-000042",
  "BP26-GA-DEMO-0001",
  "SB-GA-2026",
  "SB-PROM-2026",
  "SB-VIP-2026",
  "SB-BACKSTAGE-2026",
  "SB-MINOR-2026",
] as const;

export interface SandboxTicketEntry {
  ticketId: string;
  userId: string;
  isAdult18Plus: boolean;
  appRole?: AppRole;
}

export interface RanksSandboxStoreOptions {
  now?: () => Date;
  defaultUserId?: string;
  requireAuth?: boolean;
  tier1Store?: SandboxStore;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  festivalWindow?: { openIso?: string; closeIso?: string };
}

export interface RanksSandboxStore extends RanksBackendAdapter {
  registerTicket(entry: SandboxTicketEntry): void;
  addSnapshot(record: LeaderboardSnapshotRecord): void;
  listFraudReviews(): ClipFraudReviewRecord[];
  listExternalAccounts(): CreatorExternalAccountRecord[];
  listMilestoneNotifications(): MilestoneNotificationPayload[];
}

function makeSeedSnapshots(): LeaderboardSnapshotRecord[] {
  return [
    // --------------------------------------------------------- In-App (StageBuddy)
    {
      id: "lb-inapp-ursus",
      user_id: "c9000000-0000-4000-8000-000000000010",
      video_id: "v-inapp-ursus",
      external_video_id: null,
      platform: "in_app",
      handle: "@ursus.fest",
      display_name: "Ursus Beach Bar",
      initials: "UB",
      avatar_color: "accent.gold",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/inapp-ursus.jpg",
      caption: "Apus rece la terasa Ursus 18+ #stagebuddy #publicitate",
      hashtags: ["#stagebuddy", "#publicitate"],
      stage_label: "Sunset Lounge",
      is_sponsored: true,
      campaign_id: "cmp-ursus-2026",
      is_18_plus_alcohol: true,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_1111222233334444",
      pdq_thumbnail_hash: "pdq_1111222233334444",
      created_at: "2026-07-10T18:30:00.000Z",
      stats: {
        views_today: 31400,
        views_week: 51200,
        views_total: 68900,
        likes_today: 4120,
        likes_week: 7300,
        likes_total: 9800,
      },
    },
    {
      id: "lb-inapp-ioana",
      user_id: USER_2,
      video_id: "e1000000-0000-4000-8000-000000000002",
      external_video_id: null,
      platform: "in_app",
      handle: "@ioana.costinesti",
      display_name: "Ioana Olteanu",
      initials: "IO",
      avatar_color: "brand.navy",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/inapp-ioana.jpg",
      caption: "Lightshow-ul de la miezul nopții #costinesti #stagebuddy",
      hashtags: ["#costinesti", "#stagebuddy"],
      stage_label: "Main Stage",
      is_sponsored: false,
      campaign_id: null,
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "1a2b3c4d5e6f7081",
      pdq_thumbnail_hash: "pdq_1a2b3c4d5e6f7081",
      created_at: "2026-07-09T21:07:00.000Z",
      stats: {
        views_today: 20915,
        views_week: 34500,
        views_total: 49200,
        likes_today: 3180,
        likes_week: 5400,
        likes_total: 7900,
      },
    },
    {
      id: "lb-inapp-andreea",
      user_id: USER_1,
      video_id: "e1000000-0000-4000-8000-000000000001",
      external_video_id: null,
      platform: "in_app",
      handle: "@andreea.bp",
      display_name: "Andreea Munteanu",
      initials: "AM",
      avatar_color: "brand.orchidStart",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/inapp-andreea.jpg",
      caption: "Squad-ul complet la festival! #festival #stagebuddy",
      hashtags: ["#festival", "#stagebuddy"],
      stage_label: "Main Stage",
      is_sponsored: false,
      campaign_id: null,
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "f0e1d2c3b4a59687",
      pdq_thumbnail_hash: "pdq_f0e1d2c3b4a59687",
      created_at: "2026-07-09T18:14:00.000Z",
      stats: {
        views_today: 12480,
        views_week: 28100,
        views_total: 39400,
        likes_today: 2890,
        likes_week: 4900,
        likes_total: 6700,
      },
    },
    {
      id: "lb-inapp-cola",
      user_id: "c9000000-0000-4000-8000-000000000011",
      video_id: "v-inapp-cola",
      external_video_id: null,
      platform: "in_app",
      handle: "@vlad.vlogs",
      display_name: "Vlad Costache",
      initials: "VC",
      avatar_color: "accent.coral",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/inapp-cola.jpg",
      caption: "Zero sugar refresh între seturi #stagebuddy #publicitate",
      hashtags: ["#stagebuddy", "#publicitate"],
      stage_label: "Food & Chill",
      is_sponsored: true,
      campaign_id: "cmp-cocacola-2026",
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_2222333344445555",
      pdq_thumbnail_hash: "pdq_2222333344445555",
      created_at: "2026-07-10T16:00:00.000Z",
      stats: {
        views_today: 9850,
        views_week: 22400,
        views_total: 31200,
        likes_today: 3520,
        likes_week: 6200,
        likes_total: 8400,
      },
    },
    {
      id: "lb-inapp-radu-week",
      user_id: USER_3,
      video_id: "v-inapp-radu-w",
      external_video_id: null,
      platform: "in_app",
      handle: "@radu.drops",
      display_name: "Radu Popescu",
      initials: "RP",
      avatar_color: "accent.coral",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/inapp-radu.jpg",
      caption: "Warmup ziua 1 la Essence Stage #stagebuddy #beachplease",
      hashtags: ["#stagebuddy", "#beachplease"],
      stage_label: "Essence Stage",
      is_sponsored: false,
      campaign_id: null,
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_3333444455556666",
      pdq_thumbnail_hash: "pdq_3333444455556666",
      created_at: "2026-07-08T19:00:00.000Z",
      stats: {
        views_today: 0,
        views_week: 16400,
        views_total: 42100,
        likes_today: 0,
        likes_week: 2950,
        likes_total: 7400,
      },
    },
    {
      id: "lb-inapp-quarantined",
      user_id: USER_5,
      video_id: "v-inapp-q",
      external_video_id: null,
      platform: "in_app",
      handle: "@mihai.wbt",
      display_name: "Mihai Stoica",
      initials: "MS",
      avatar_color: "brand.plum",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/inapp-q.jpg",
      caption: "Backstage spike test #stagebuddy",
      hashtags: ["#stagebuddy"],
      stage_label: "Main Stage",
      is_sponsored: false,
      campaign_id: null,
      is_18_plus_alcohol: false,
      fraud_status: "QUARANTINED_REVIEW",
      tmk_pdqf_hash: "tmk_pdqf_9999000011112222",
      pdq_thumbnail_hash: "pdq_9999000011112222",
      created_at: "2026-07-10T20:10:00.000Z",
      stats: {
        views_today: 88000,
        views_week: 88000,
        views_total: 88000,
        likes_today: 42,
        likes_week: 42,
        likes_total: 42,
      },
    },

    // ------------------------------------------------------------------- TikTok
    {
      id: "lb-tt-ursus",
      user_id: "c9000000-0000-4000-8000-000000000012",
      video_id: null,
      external_video_id: "tt-vid-ursus-01",
      platform: "tiktok",
      handle: "@ursus.night",
      display_name: "Ursus Night",
      initials: "UN",
      avatar_color: "accent.gold",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/tt-ursus.jpg",
      caption: "Petrecere pe nisip 18+ #beachplease #publicitate",
      hashtags: ["#beachplease", "#publicitate"],
      stage_label: "Trap Arena",
      is_sponsored: true,
      campaign_id: "cmp-ursus-2026",
      is_18_plus_alcohol: true,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_aa11bb22cc33dd44",
      pdq_thumbnail_hash: "pdq_aa11bb22cc33dd44",
      created_at: "2026-07-10T21:15:00.000Z",
      stats: {
        views_today: 135000,
        views_week: 192000,
        views_total: 245000,
        likes_today: 18400,
        likes_week: 26800,
        likes_total: 34200,
      },
    },
    {
      id: "lb-tt-ioana",
      user_id: "c9000000-0000-4000-8000-000000000013",
      video_id: null,
      external_video_id: "tt-vid-ioana-01",
      platform: "tiktok",
      handle: "@ioana.dance",
      display_name: "Ioana Dance",
      initials: "ID",
      avatar_color: "brand.orchidStart",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/tt-ioana.jpg",
      caption: "Coregrafia oficială de pe plajă #stagebuddy #beachplease",
      hashtags: ["#stagebuddy", "#beachplease"],
      stage_label: "Main Stage",
      is_sponsored: false,
      campaign_id: null,
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_aa22bb33cc44dd55",
      pdq_thumbnail_hash: "pdq_aa22bb33cc44dd55",
      created_at: "2026-07-10T18:00:00.000Z",
      stats: {
        views_today: 120000,
        views_week: 175000,
        views_total: 210000,
        likes_today: 15800,
        likes_week: 23400,
        likes_total: 29100,
      },
    },
    {
      id: "lb-tt-vlad",
      user_id: "c9000000-0000-4000-8000-000000000011",
      video_id: null,
      external_video_id: "tt-vid-vlad-01",
      platform: "tiktok",
      handle: "@vlad.vlogs",
      display_name: "Vlad Costache",
      initials: "VC",
      avatar_color: "accent.coral",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/tt-vlad.jpg",
      caption: "24h la Beach, Please! cu StageBuddy #stagebuddy #costinesti",
      hashtags: ["#stagebuddy", "#costinesti"],
      stage_label: "Main Stage",
      is_sponsored: false,
      campaign_id: null,
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_aa33bb44cc55dd66",
      pdq_thumbnail_hash: "pdq_aa33bb44cc55dd66",
      created_at: "2026-07-10T17:10:00.000Z",
      stats: {
        views_today: 95000,
        views_week: 140000,
        views_total: 184000,
        likes_today: 19200,
        likes_week: 25100,
        likes_total: 31000,
      },
    },
    {
      id: "lb-tt-bianca",
      user_id: "c9000000-0000-4000-8000-000000000014",
      video_id: null,
      external_video_id: "tt-vid-bianca-01",
      platform: "tiktok",
      handle: "@bianca.m",
      display_name: "Bianca Marin",
      initials: "BM",
      avatar_color: "brand.navy",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/tt-bianca.jpg",
      caption: "Outfit check înainte de Albert NBN #beachplease #stagebuddy",
      hashtags: ["#beachplease", "#stagebuddy"],
      stage_label: "Essence Stage",
      is_sponsored: false,
      campaign_id: null,
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_aa44bb55cc66dd77",
      pdq_thumbnail_hash: "pdq_aa44bb55cc66dd77",
      created_at: "2026-07-10T15:30:00.000Z",
      stats: {
        views_today: 64000,
        views_week: 88000,
        views_total: 112000,
        likes_today: 9400,
        likes_week: 13200,
        likes_total: 17500,
      },
    },
    {
      id: "lb-tt-andreea",
      user_id: USER_1,
      video_id: "e1000000-0000-4000-8000-000000000001",
      external_video_id: "tt-vid-andreea-01",
      platform: "tiktok",
      handle: "@andreea.bp",
      display_name: "Andreea Munteanu",
      initials: "AM",
      avatar_color: "brand.orchidStart",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/tt-andreea.jpg",
      caption: "BTS la Main Stage #stagebuddy #publicitate",
      hashtags: ["#stagebuddy", "#publicitate"],
      stage_label: "Main Stage",
      is_sponsored: true,
      campaign_id: "cmp-bt-2026",
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_aa55bb66cc77dd88",
      pdq_thumbnail_hash: "pdq_aa55bb66cc77dd88",
      created_at: "2026-07-10T14:20:00.000Z",
      stats: {
        views_today: 42500,
        views_week: 69000,
        views_total: 91000,
        likes_today: 6800,
        likes_week: 10400,
        likes_total: 14100,
      },
    },
    {
      id: "lb-tt-elena-total",
      user_id: "c9000000-0000-4000-8000-000000000015",
      video_id: null,
      external_video_id: "tt-vid-elena-01",
      platform: "tiktok",
      handle: "@elena.vibe",
      display_name: "Elena Popa",
      initials: "EP",
      avatar_color: "brand.plum",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/tt-elena.jpg",
      caption: "Răsărit pe plaja Costinești #costinesti #stagebuddy",
      hashtags: ["#costinesti", "#stagebuddy"],
      stage_label: "Beachfront",
      is_sponsored: false,
      campaign_id: null,
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_aa66bb77cc88dd99",
      pdq_thumbnail_hash: "pdq_aa66bb77cc88dd99",
      created_at: "2026-07-08T09:00:00.000Z",
      stats: {
        views_today: 0,
        views_week: 158400,
        views_total: 230000,
        likes_today: 0,
        likes_week: 22000,
        likes_total: 35600,
      },
    },

    // -------------------------------------------------------------- IG Pro
    {
      id: "lb-ig-ursus",
      user_id: "c9000000-0000-4000-8000-000000000016",
      video_id: null,
      external_video_id: "ig-reel-ursus-01",
      platform: "ig_pro",
      handle: "@ursus.chill",
      display_name: "Ursus Chill Zone",
      initials: "UC",
      avatar_color: "accent.gold",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/ig-ursus.jpg",
      caption: "Reels din zona 18+ #beachplease #publicitate",
      hashtags: ["#beachplease", "#publicitate"],
      stage_label: "VIP Lounge",
      is_sponsored: true,
      campaign_id: "cmp-ursus-2026",
      is_18_plus_alcohol: true,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_bb11cc22dd33ee44",
      pdq_thumbnail_hash: "pdq_bb11cc22dd33ee44",
      created_at: "2026-07-10T20:00:00.000Z",
      stats: {
        views_today: 105000,
        views_week: 148000,
        views_total: 190000,
        likes_today: 14500,
        likes_week: 20100,
        likes_total: 26500,
      },
    },
    {
      id: "lb-ig-ana",
      user_id: "c9000000-0000-4000-8000-000000000017",
      video_id: null,
      external_video_id: "ig-reel-ana-01",
      platform: "ig_pro",
      handle: "@ana.vibes",
      display_name: "Ana Nistor",
      initials: "AN",
      avatar_color: "brand.orchidStart",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/ig-ana.jpg",
      caption: "Golden hour la Main Stage #stagebuddy #beachplease",
      hashtags: ["#stagebuddy", "#beachplease"],
      stage_label: "Main Stage",
      is_sponsored: false,
      campaign_id: null,
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_bb22cc33dd44ee55",
      pdq_thumbnail_hash: "pdq_bb22cc33dd44ee55",
      created_at: "2026-07-10T18:30:00.000Z",
      stats: {
        views_today: 90000,
        views_week: 132000,
        views_total: 165000,
        likes_today: 11200,
        likes_week: 16900,
        likes_total: 21400,
      },
    },
    {
      id: "lb-ig-mihai",
      user_id: "c9000000-0000-4000-8000-000000000018",
      video_id: null,
      external_video_id: "ig-reel-mihai-01",
      platform: "ig_pro",
      handle: "@mihai.fest",
      display_name: "Mihai Fest",
      initials: "MI",
      avatar_color: "brand.navy",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/ig-mihai.jpg",
      caption: "Backstage transitions #costinesti #stagebuddy",
      hashtags: ["#costinesti", "#stagebuddy"],
      stage_label: "Essence Stage",
      is_sponsored: false,
      campaign_id: null,
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_bb33cc44dd55ee66",
      pdq_thumbnail_hash: "pdq_bb33cc44dd55ee66",
      created_at: "2026-07-10T17:45:00.000Z",
      stats: {
        views_today: 80000,
        views_week: 119000,
        views_total: 152000,
        likes_today: 12900,
        likes_week: 18400,
        likes_total: 23900,
      },
    },
    {
      id: "lb-ig-djrares",
      user_id: "c9000000-0000-4000-8000-000000000019",
      video_id: null,
      external_video_id: "ig-reel-rares-01",
      platform: "ig_pro",
      handle: "@dj_rares",
      display_name: "DJ Rares",
      initials: "DJ",
      avatar_color: "accent.bronze",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/ig-rares.jpg",
      caption: "Soundcheck înainte de apus #stagebuddy #publicitate",
      hashtags: ["#stagebuddy", "#publicitate"],
      stage_label: "Trap Arena",
      is_sponsored: true,
      campaign_id: "cmp-emag-2026",
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_bb44cc55dd66ee77",
      pdq_thumbnail_hash: "pdq_bb44cc55dd66ee77",
      created_at: "2026-07-10T16:20:00.000Z",
      stats: {
        views_today: 70000,
        views_week: 98000,
        views_total: 128000,
        likes_today: 8900,
        likes_week: 12500,
        likes_total: 16200,
      },
    },
    {
      id: "lb-ig-andreea",
      user_id: USER_1,
      video_id: null,
      external_video_id: "ig-reel-andreea-01",
      platform: "ig_pro",
      handle: "@andreea.bp",
      display_name: "Andreea Munteanu",
      initials: "AM",
      avatar_color: "brand.orchidStart",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/ig-andreea.jpg",
      caption: "Festival fit IG Reels #stagebuddy #beachplease",
      hashtags: ["#stagebuddy", "#beachplease"],
      stage_label: "Main Stage",
      is_sponsored: false,
      campaign_id: null,
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_bb55cc66dd77ee88",
      pdq_thumbnail_hash: "pdq_bb55cc66dd77ee88",
      created_at: "2026-07-09T19:00:00.000Z",
      stats: {
        views_today: 36200,
        views_week: 64100,
        views_total: 88900,
        likes_today: 5400,
        likes_week: 9600,
        likes_total: 13200,
      },
    },

    // ------------------------------------------------------------------ YouTube
    {
      id: "lb-yt-ursus",
      user_id: "c9000000-0000-4000-8000-000000000020",
      video_id: null,
      external_video_id: "yt-short-ursus-01",
      platform: "youtube",
      handle: "@ursus.stage",
      display_name: "Ursus Stage Shorts",
      initials: "US",
      avatar_color: "accent.gold",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/yt-ursus.jpg",
      caption: "Night lounge Shorts 18+ #beachplease #publicitate",
      hashtags: ["#beachplease", "#publicitate"],
      stage_label: "Sunset Lounge",
      is_sponsored: true,
      campaign_id: "cmp-ursus-2026",
      is_18_plus_alcohol: true,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_cc11dd22ee33ff44",
      pdq_thumbnail_hash: "pdq_cc11dd22ee33ff44",
      created_at: "2026-07-10T20:15:00.000Z",
      stats: {
        views_today: 52000,
        views_week: 79000,
        views_total: 104000,
        likes_today: 6100,
        likes_week: 9200,
        likes_total: 12100,
      },
    },
    {
      id: "lb-yt-festcrew",
      user_id: "c9000000-0000-4000-8000-000000000021",
      video_id: null,
      external_video_id: "yt-short-festcrew-01",
      platform: "youtube",
      handle: "@festcrew",
      display_name: "FestCrew RO",
      initials: "FC",
      avatar_color: "accent.coral",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/yt-festcrew.jpg",
      caption: "Main Stage drone + crowd J-cut #stagebuddy #beachplease",
      hashtags: ["#stagebuddy", "#beachplease"],
      stage_label: "Main Stage",
      is_sponsored: false,
      campaign_id: null,
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_cc22dd33ee44ff55",
      pdq_thumbnail_hash: "pdq_cc22dd33ee44ff55",
      created_at: "2026-07-10T18:05:00.000Z",
      stats: {
        views_today: 48000,
        views_week: 74500,
        views_total: 98200,
        likes_today: 5900,
        likes_week: 8800,
        likes_total: 11700,
      },
    },
    {
      id: "lb-yt-costinesti",
      user_id: "c9000000-0000-4000-8000-000000000022",
      video_id: null,
      external_video_id: "yt-short-costinesti-01",
      platform: "youtube",
      handle: "@costinesti.shorts",
      display_name: "Costinești Shorts",
      initials: "CS",
      avatar_color: "brand.navy",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/yt-costinesti.jpg",
      caption: "Street food & muzică pe plajă #costinesti #stagebuddy",
      hashtags: ["#costinesti", "#stagebuddy"],
      stage_label: "Food Court",
      is_sponsored: false,
      campaign_id: null,
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_cc33dd44ee55ff66",
      pdq_thumbnail_hash: "pdq_cc33dd44ee55ff66",
      created_at: "2026-07-10T16:40:00.000Z",
      stats: {
        views_today: 41200,
        views_week: 62100,
        views_total: 84000,
        likes_today: 7400,
        likes_week: 10900,
        likes_total: 14300,
      },
    },
    {
      id: "lb-yt-andreea",
      user_id: USER_1,
      video_id: null,
      external_video_id: "yt-short-andreea-01",
      platform: "youtube",
      handle: "@andreea.bp",
      display_name: "Andreea Munteanu",
      initials: "AM",
      avatar_color: "brand.orchidStart",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/yt-andreea.jpg",
      caption: "Shorts vlog Costinești #stagebuddy #beachplease",
      hashtags: ["#stagebuddy", "#beachplease"],
      stage_label: "Essence Stage",
      is_sponsored: false,
      campaign_id: null,
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_cc44dd55ee66ff77",
      pdq_thumbnail_hash: "pdq_cc44dd55ee66ff77",
      created_at: "2026-07-10T15:15:00.000Z",
      stats: {
        views_today: 19500,
        views_week: 33400,
        views_total: 47200,
        likes_today: 2800,
        likes_week: 4900,
        likes_total: 6800,
      },
    },
    {
      id: "lb-yt-aftermovie",
      user_id: "c9000000-0000-4000-8000-000000000023",
      video_id: null,
      external_video_id: "yt-short-aftermovie-01",
      platform: "youtube",
      handle: "@alex.aftermovie",
      display_name: "Alex Aftermovie",
      initials: "AA",
      avatar_color: "brand.plum",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/yt-alex.jpg",
      caption: "Aftermovie Ziua 1 #beachplease #stagebuddy",
      hashtags: ["#beachplease", "#stagebuddy"],
      stage_label: "Main Stage",
      is_sponsored: false,
      campaign_id: null,
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_cc55dd66ee77ff88",
      pdq_thumbnail_hash: "pdq_cc55dd66ee77ff88",
      created_at: "2026-07-08T22:00:00.000Z",
      stats: {
        views_today: 0,
        views_week: 59000,
        views_total: 112500,
        likes_today: 0,
        likes_week: 8400,
        likes_total: 16200,
      },
    },

    // ------------------------------------------------------------------- FB Pro
    {
      id: "lb-fb-ursus",
      user_id: "c9000000-0000-4000-8000-000000000024",
      video_id: null,
      external_video_id: "fb-reel-ursus-01",
      platform: "fb_pro",
      handle: "@ursus.lounge",
      display_name: "Ursus Lounge Page",
      initials: "UL",
      avatar_color: "accent.gold",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/fb-ursus.jpg",
      caption: "Seara pe plajă 18+ #beachplease #publicitate",
      hashtags: ["#beachplease", "#publicitate"],
      stage_label: "Sunset Lounge",
      is_sponsored: true,
      campaign_id: "cmp-ursus-2026",
      is_18_plus_alcohol: true,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_dd11ee22ff33aa44",
      pdq_thumbnail_hash: "pdq_dd11ee22ff33aa44",
      created_at: "2026-07-10T20:45:00.000Z",
      stats: {
        views_today: 72000,
        views_week: 96000,
        views_total: 121000,
        likes_today: 7800,
        likes_week: 10400,
        likes_total: 13800,
      },
    },
    {
      id: "lb-fb-bp",
      user_id: "c9000000-0000-4000-8000-000000000025",
      video_id: null,
      external_video_id: "fb-reel-bp-01",
      platform: "fb_pro",
      handle: "@beachplease.page",
      display_name: "Beach Please Official Page",
      initials: "BP",
      avatar_color: "brand.plum",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/fb-bp.jpg",
      caption: "Mulțimea de la Main Stage! #beachplease #stagebuddy",
      hashtags: ["#beachplease", "#stagebuddy"],
      stage_label: "Main Stage",
      is_sponsored: false,
      campaign_id: null,
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_dd22ee33ff44aa55",
      pdq_thumbnail_hash: "pdq_dd22ee33ff44aa55",
      created_at: "2026-07-10T19:00:00.000Z",
      stats: {
        views_today: 67000,
        views_week: 89000,
        views_total: 118000,
        likes_today: 6500,
        likes_week: 9100,
        likes_total: 12400,
      },
    },
    {
      id: "lb-fb-fm",
      user_id: "c9000000-0000-4000-8000-000000000026",
      video_id: null,
      external_video_id: "fb-reel-fm-01",
      platform: "fb_pro",
      handle: "@costinesti.fm",
      display_name: "Costinești FM Page",
      initials: "CF",
      avatar_color: "brand.navy",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/fb-fm.jpg",
      caption: "Interviu live din culise #costinesti #stagebuddy",
      hashtags: ["#costinesti", "#stagebuddy"],
      stage_label: "Essence Stage",
      is_sponsored: false,
      campaign_id: null,
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_dd33ee44ff55aa66",
      pdq_thumbnail_hash: "pdq_dd33ee44ff55aa66",
      created_at: "2026-07-10T17:20:00.000Z",
      stats: {
        views_today: 54000,
        views_week: 78500,
        views_total: 103000,
        likes_today: 8200,
        likes_week: 11200,
        likes_total: 14900,
      },
    },
    {
      id: "lb-fb-mainstage",
      user_id: "c9000000-0000-4000-8000-000000000027",
      video_id: null,
      external_video_id: "fb-reel-main-01",
      platform: "fb_pro",
      handle: "@mainstage.ro",
      display_name: "MainStage Romania",
      initials: "MR",
      avatar_color: "brand.orchidStart",
      thumbnail_url: "https://cdn.stagebuddy.ro/thumbs/fb-main.jpg",
      caption: "Drop-ul serii pe plajă #stagebuddy #publicitate",
      hashtags: ["#stagebuddy", "#publicitate"],
      stage_label: "Main Stage",
      is_sponsored: true,
      campaign_id: "cmp-lidl-2026",
      is_18_plus_alcohol: false,
      fraud_status: "VERIFIED",
      tmk_pdqf_hash: "tmk_pdqf_dd44ee55ff66aa77",
      pdq_thumbnail_hash: "pdq_dd44ee55ff66aa77",
      created_at: "2026-07-10T15:50:00.000Z",
      stats: {
        views_today: 39000,
        views_week: 61000,
        views_total: 82000,
        likes_today: 4900,
        likes_week: 7400,
        likes_total: 9800,
      },
    },
  ];
}

function makeSeedMapExplorers(): MapExplorerRecord[] {
  const explorers: MapExplorerRecord[] = [];
  const baseMs = Date.parse("2026-07-09T12:00:00.000Z");

  for (let rank = 1; rank <= 100; rank += 1) {
    const claimedAt = new Date(baseMs + rank * 60_000).toISOString();
    if (rank === 3) {
      explorers.push({
        user_id: USER_2,
        handle: "@ioana.costinesti",
        display_name: "Ioana Olteanu",
        initials: "IO",
        avatar_color: "brand.navy",
        explored_pct_today: 100,
        explored_pct_week: 100,
        explored_pct_total: 100,
        is_first_100: true,
        finisher_rank: 3,
        claimed_at: claimedAt,
        created_at: claimedAt,
      });
    } else if (rank === 12) {
      explorers.push({
        user_id: USER_1,
        handle: "@andreea.bp",
        display_name: "Andreea Munteanu",
        initials: "AM",
        avatar_color: "brand.orchidStart",
        explored_pct_today: 100,
        explored_pct_week: 100,
        explored_pct_total: 100,
        is_first_100: true,
        finisher_rank: 12,
        claimed_at: claimedAt,
        created_at: claimedAt,
      });
    } else {
      const padded = String(rank).padStart(3, "0");
      explorers.push({
        user_id: `e9000000-0000-4000-8000-000000000${padded}`,
        handle: `@explorer_${padded}`,
        display_name: `Explorer ${padded}`,
        initials: `E${String(rank % 10)}`,
        avatar_color: rank % 2 === 0 ? "brand.orchidStart" : "brand.navy",
        explored_pct_today: rank <= 40 ? 100 : 96.5,
        explored_pct_week: 100,
        explored_pct_total: 100,
        is_first_100: true,
        finisher_rank: rank,
        claimed_at: claimedAt,
        created_at: claimedAt,
      });
    }
  }

  const runnersUp: MapExplorerRecord[] = [
    {
      user_id: "e9000000-0000-4000-8000-000000000101",
      handle: "@explorer_101",
      display_name: "Explorer 101",
      initials: "E1",
      avatar_color: "brand.plum",
      explored_pct_today: 91.4,
      explored_pct_week: 92.8,
      explored_pct_total: 92.8,
      is_first_100: false,
      finisher_rank: null,
      claimed_at: null,
      created_at: "2026-07-10T16:10:00.000Z",
    },
    {
      user_id: USER_3,
      handle: "@radu.drops",
      display_name: "Radu Popescu",
      initials: "RP",
      avatar_color: "accent.coral",
      explored_pct_today: 42.5,
      explored_pct_week: 88.5,
      explored_pct_total: 88.5,
      is_first_100: false,
      finisher_rank: null,
      claimed_at: null,
      created_at: "2026-07-10T17:00:00.000Z",
    },
    {
      user_id: "e9000000-0000-4000-8000-000000000103",
      handle: "@explorer_103",
      display_name: "Explorer 103",
      initials: "E3",
      avatar_color: "brand.navy",
      explored_pct_today: 74.0,
      explored_pct_week: 79.2,
      explored_pct_total: 79.2,
      is_first_100: false,
      finisher_rank: null,
      claimed_at: null,
      created_at: "2026-07-10T18:20:00.000Z",
    },
  ];

  return [...explorers, ...runnersUp];
}

function makeSeedExternalAccounts(): CreatorExternalAccountRecord[] {
  return [
    {
      id: "cea-0001",
      user_id: USER_1,
      ticket_id: "tkt-0000-0001",
      platform: "youtube",
      handle: "@andreea.bp",
      account_type: "CREATOR",
      external_channel_id: "UC_STAGEBUDDY_ANDREEA",
      followers_count: 14200,
      poll_tier: "HOT",
      poll_interval_minutes: 10,
      verification_status: "VERIFIED",
      last_synced_at: "2026-07-10T18:00:00.000Z",
      next_poll_at: "2026-07-10T18:10:00.000Z",
    },
    {
      id: "cea-0002",
      user_id: "c9000000-0000-4000-8000-000000000013",
      ticket_id: "tkt-seed-tt-ioana",
      platform: "tiktok",
      handle: "@ioana.dance",
      account_type: "CREATOR",
      external_channel_id: "tt-ioana-dance",
      followers_count: 48500,
      poll_tier: "HOT",
      poll_interval_minutes: 10,
      verification_status: "VERIFIED",
      last_synced_at: "2026-07-10T18:00:00.000Z",
      next_poll_at: "2026-07-10T18:10:00.000Z",
    },
    {
      id: "cea-0003",
      user_id: "c9000000-0000-4000-8000-000000000017",
      ticket_id: "tkt-seed-ig-ana",
      platform: "ig_pro",
      handle: "@ana.vibes",
      account_type: "CREATOR_PRO",
      external_channel_id: "ig-ana-vibes",
      followers_count: 37400,
      poll_tier: "HOT",
      poll_interval_minutes: 10,
      verification_status: "VERIFIED",
      last_synced_at: "2026-07-10T18:00:00.000Z",
      next_poll_at: "2026-07-10T18:10:00.000Z",
    },
    {
      id: "cea-0004",
      user_id: "c9000000-0000-4000-8000-000000000021",
      ticket_id: "tkt-seed-yt-festcrew",
      platform: "youtube",
      handle: "@festcrew",
      account_type: "CREATOR",
      external_channel_id: "UC_FESTCREW_RO",
      followers_count: 62100,
      poll_tier: "HOT",
      poll_interval_minutes: 10,
      verification_status: "VERIFIED",
      last_synced_at: "2026-07-10T18:00:00.000Z",
      next_poll_at: "2026-07-10T18:10:00.000Z",
    },
  ];
}

export function createRanksSandboxStore(options: RanksSandboxStoreOptions = {}): RanksSandboxStore {
  const nowFn = options.now ?? (() => new Date());
  const defaultUserId = options.defaultUserId ?? DEFAULT_SANDBOX_USER_ID;
  const requireAuth = options.requireAuth ?? false;
  const getTier1Store = () => options.tier1Store ?? getDefaultSandboxStore();

  const snapshots = makeSeedSnapshots();
  const mapExplorers = makeSeedMapExplorers();
  const externalAccounts = makeSeedExternalAccounts();
  const fraudReviews: ClipFraudReviewRecord[] = [];
  const milestoneNotifications: MilestoneNotificationPayload[] = [];
  const customTickets = new Map<string, SandboxTicketEntry>();

  let seq = 100;
  const nextSeq = (prefix: string): string => {
    seq += 1;
    return `${prefix}-${String(seq).padStart(4, "0")}`;
  };

  const resolveTicketForUser = (userId: string): SandboxTicketEntry | null => {
    const custom = customTickets.get(userId);
    if (custom) {
      return custom;
    }
    const tier1 = getTier1Store();
    let bestMatch: { linkedAt: string; entry: SandboxTicketEntry } | null = null;
    for (const code of KNOWN_TIER1_TICKET_CODES) {
      const ticket = tier1.getTicketByCode(code);
      if (ticket && ticket.ticket_status === "VALID" && ticket.user_id === userId) {
        const linkedAt = ticket.linked_at ?? "";
        if (!bestMatch || linkedAt > bestMatch.linkedAt) {
          bestMatch = {
            linkedAt,
            entry: {
              ticketId: ticket.id,
              userId,
              isAdult18Plus: ticket.is_adult_18_plus && ticket.age_tier === "18_PLUS_VERIFIED",
            },
          };
        }
      }
    }
    return bestMatch?.entry ?? null;
  };

  const resolveViewer = async (request: Request, authOpts: { required: boolean }): Promise<ViewerIdentityContext> => {
    const hasExplicitHeader =
      Boolean(request.headers.get("x-user-id")?.trim()) || request.headers.get("authorization") !== null;

    let auth: { userId: string; appRole: AppRole } | null;
    if (!hasExplicitHeader) {
      if (requireAuth) {
        if (authOpts.required) {
          throw new EdgeHttpError(401, "UNAUTHORIZED");
        }
        auth = null;
      } else {
        const tier1 = getTier1Store();
        if (tier1.isAccountDeleted(defaultUserId)) {
          if (authOpts.required) {
            throw new EdgeHttpError(401, "ACCOUNT_DELETED");
          }
          auth = null;
        } else {
          auth = {
            userId: defaultUserId,
            appRole: customTickets.get(defaultUserId)?.appRole ?? "attendee",
          };
        }
      }
    } else {
      const tier1 = getTier1Store();
      auth = await tier1.resolveAuth(request, authOpts);
    }

    if (!auth) {
      return {
        userId: null,
        appRole: "attendee",
        isAdult18Plus: false,
        ageTier: "MINOR_OR_UNVERIFIED",
        ticketId: null,
      };
    }

    const dbTicket = resolveTicketForUser(auth.userId);
    let isAdult18Plus = dbTicket?.isAdult18Plus ?? false;
    let ticketId = dbTicket?.ticketId ?? null;
    let appRole = dbTicket?.appRole ?? auth.appRole;

    const authHeader = request.headers.get("authorization");
    if (authHeader) {
      const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
      const claims = match ? decodeJwtPayloadUnsafe(match[1].trim()) : null;
      const appMeta = claims?.app_metadata as Record<string, unknown> | undefined;
      if (appMeta && !dbTicket) {
        isAdult18Plus = appMeta.is_adult_18_plus === true && appMeta.age_tier === "18_PLUS_VERIFIED";
        ticketId = typeof appMeta.ticket_id === "string" ? appMeta.ticket_id : null;
      }
      if (appMeta?.app_role !== undefined) {
        appRole = sanitizeAppRole(appMeta.app_role);
      }
    }

    return {
      userId: auth.userId,
      appRole,
      isAdult18Plus,
      ageTier: isAdult18Plus ? "18_PLUS_VERIFIED" : "MINOR_OR_UNVERIFIED",
      ticketId,
    };
  };

  const getLeaderboards = async (params: {
    viewer: ViewerIdentityContext;
    query: LeaderboardsQuery;
    runtime?: RanksRuntimeOverrides;
  }): Promise<LeaderboardsResponse> => {
    const now = (params.runtime?.now ?? nowFn)();
    return buildLeaderboardsResponse({
      viewer: params.viewer,
      query: params.query,
      snapshots,
      mapExplorers,
      isOfflineSandbox: true,
      now,
    });
  };

  const syncCreator = async (params: {
    viewer: ViewerIdentityContext;
    input: CreatorSyncInput;
    runtime?: RanksRuntimeOverrides;
  }): Promise<CreatorSyncResponse> => {
    const { viewer, input, runtime } = params;
    if (!viewer.userId) {
      throw new EdgeHttpError(401, "UNAUTHORIZED");
    }

    const now = (runtime?.now ?? nowFn)();
    const nowIso = now.toISOString();
    const env = runtime?.env ?? options.env;
    const fetchImpl = runtime?.fetchImpl ?? options.fetchImpl;
    const verifiedAccountType = assertCreatorAccountEligible(input.platform, input.account_type);

    if (!viewer.ticketId) {
      throw new EdgeHttpError(403, "TICKET_LINK_REQUIRED", "Valid linked festival ticket is required", {
        layer: "ticket_ownership",
        reason: "NO_VALID_LINKED_TICKET",
      });
    }

    const existingAccount = externalAccounts.find(
      (acc) => acc.platform === input.platform && acc.handle === input.handle,
    );
    if (existingAccount && existingAccount.user_id !== viewer.userId) {
      throw new EdgeHttpError(409, "HANDLE_ALREADY_BOUND", "Handle is already bound 1:1 to another festival ticket", {
        layer: "ticket_ownership",
        reason: "HANDLE_BOUND_TO_ANOTHER_TICKET",
      });
    }

    const ytInfo =
      input.platform === "youtube"
        ? await fetchYouTubeChannelMetadata({ handle: input.handle, env, fetchImpl })
        : null;

    const existingAccountRank = existingAccount ? 25 : 420;
    const basePoll = computeNextPollMeta({
      rank: existingAccountRank,
      createdAtIso: input.published_at ?? nowIso,
      now,
    });

    let accountRecord: CreatorExternalAccountRecord;
    if (existingAccount) {
      existingAccount.account_type = verifiedAccountType;
      existingAccount.ticket_id = viewer.ticketId;
      existingAccount.poll_tier = basePoll.poll_tier;
      existingAccount.poll_interval_minutes = basePoll.poll_interval_minutes;
      existingAccount.last_synced_at = nowIso;
      existingAccount.next_poll_at = basePoll.nextPollIso;
      if (ytInfo?.live) {
        existingAccount.external_channel_id = ytInfo.channelId;
        existingAccount.followers_count = ytInfo.subscribers;
      }
      accountRecord = existingAccount;
    } else {
      accountRecord = {
        id: nextSeq("cea"),
        user_id: viewer.userId,
        ticket_id: viewer.ticketId,
        platform: input.platform,
        handle: input.handle,
        account_type: verifiedAccountType,
        external_channel_id: ytInfo?.channelId ?? `${input.platform}-${input.handle.slice(1)}`,
        followers_count: ytInfo?.subscribers ?? 12500,
        poll_tier: basePoll.poll_tier,
        poll_interval_minutes: basePoll.poll_interval_minutes,
        verification_status: "VERIFIED",
        last_synced_at: nowIso,
        next_poll_at: basePoll.nextPollIso,
      };
      externalAccounts.push(accountRecord);
    }

    if (!hasClipSubmissionFields(input)) {
      return {
        ok: true,
        synced: true,
        sync_scope: "account",
        sync_mode: ytInfo?.live ? "live_youtube_v3" : "sandbox",
        platform: input.platform,
        handle: input.handle,
        account: { ...accountRecord },
        fraud_status: "VERIFIED",
        poll_tier: accountRecord.poll_tier,
        polling_tier: accountRecord.poll_tier.toLowerCase() as "hot" | "warm" | "cold",
        poll_interval_minutes: accountRecord.poll_interval_minutes,
        requires_creator_pro_guide: false,
        anti_fraud: buildAccountOnlyAntiFraudReport(input, env, options.festivalWindow),
        snapshot: null,
        review_record: null,
        leaderboard_ranks: null,
        milestone_notification: null,
        synced_at: nowIso,
      };
    }

    const tier1 = getTier1Store();
    const linkedVideo = input.video_id ? tier1.getVideoById(input.video_id) : null;
    const profile = tier1.getProfile(viewer.userId);
    const prepared = prepareAndEvaluateClipSync({
      viewerUserId: viewer.userId,
      viewerIsAdult18Plus: viewer.isAdult18Plus,
      input,
      linkedVideo,
      ytInfo,
      existingSnapshots: snapshots,
      env,
      festivalOverride: options.festivalWindow,
    });

    const safeViews = prepared.resolvedViews ?? 0;
    const safeLikes = prepared.resolvedLikes ?? 0;
    const existingSnapIndex = snapshots.findIndex(
      (s) =>
        s.platform === input.platform &&
        s.external_video_id === prepared.externalClipId &&
        s.user_id === viewer.userId,
    );

    const snapshotRecord: LeaderboardSnapshotRecord = {
      id: existingSnapIndex >= 0 ? snapshots[existingSnapIndex].id : nextSeq("lb-sync"),
      user_id: viewer.userId,
      video_id: input.video_id ?? null,
      external_video_id: prepared.externalClipId,
      platform: input.platform,
      handle: input.handle,
      display_name: profile?.display_name ?? input.handle.slice(1),
      initials: profile?.initials ?? input.handle.slice(1, 3).toUpperCase(),
      avatar_color: profile?.avatar_color ?? "brand.orchidStart",
      thumbnail_url: input.thumbnail_url ?? `https://cdn.stagebuddy.ro/thumbs/${prepared.externalClipId}.jpg`,
      caption: prepared.resolvedCaption,
      hashtags: prepared.resolvedHashtags,
      stage_label: input.stage_label ?? "Main Stage",
      is_sponsored: prepared.isSponsored,
      campaign_id: input.campaign_id ?? linkedVideo?.campaign_id ?? null,
      is_18_plus_alcohol: input.is_18_plus_alcohol ?? false,
      fraud_status: prepared.antiFraud.status,
      tmk_pdqf_hash: prepared.resolvedTmkHash,
      pdq_thumbnail_hash: prepared.resolvedPdqThumb,
      created_at: prepared.resolvedPublishedAt,
      stats: {
        views_today: safeViews,
        views_week: safeViews,
        views_total: safeViews,
        likes_today: safeLikes,
        likes_week: safeLikes,
        likes_total: safeLikes,
      },
    };

    if (existingSnapIndex >= 0) {
      snapshots[existingSnapIndex] = snapshotRecord;
    } else {
      snapshots.push(snapshotRecord);
    }

    let reviewRecord: ClipFraudReviewRecord | null = null;
    if (prepared.antiFraud.status === "QUARANTINED_REVIEW") {
      reviewRecord = {
        id: nextSeq("frv"),
        user_id: viewer.userId,
        snapshot_id: snapshotRecord.id,
        platform: input.platform,
        handle: input.handle,
        external_video_id: prepared.externalClipId,
        status: "QUARANTINED_REVIEW",
        failed_layers: [...prepared.antiFraud.failed_layers],
        reasons: prepared.antiFraud.failed_layers.map((layer) => prepared.antiFraud.layers[layer].code),
        likes_count: prepared.resolvedLikes,
        views_count: prepared.resolvedViews,
        like_view_ratio:
          prepared.resolvedViews !== null && prepared.resolvedViews > 0 && prepared.resolvedLikes !== null
            ? Number((prepared.resolvedLikes / prepared.resolvedViews).toFixed(6))
            : null,
        z_score: input.z_score ?? null,
        tmk_pdqf_hash: prepared.resolvedTmkHash,
        created_at: nowIso,
      };
      fraudReviews.push(reviewRecord);
    }

    let ranks: { today: number | null; week: number | null; all: number | null } | null = null;
    let milestoneNotification: MilestoneNotificationPayload | null = null;

    if (prepared.antiFraud.status === "VERIFIED") {
      const rankForWindow = (wk: "today" | "week" | "all"): number | null => {
        const list = rankVerifiedVideoBoard({
          snapshots,
          platform: input.platform as VideoPlatformId,
          windowKey: wk,
          metricKey: "views",
          viewer,
          now,
        });
        return list.find((item) => item.id === snapshotRecord.id)?.rank ?? null;
      };
      ranks = {
        today: rankForWindow("today"),
        week: rankForWindow("week"),
        all: rankForWindow("all"),
      };

      const bestRank = [ranks.today, ranks.week, ranks.all]
        .filter((r): r is number => r !== null)
        .sort((a, b) => a - b)[0];

      if (bestRank !== undefined && bestRank <= 3) {
        milestoneNotification = buildTop3MilestoneNotification({
          id: nextSeq("notif-lb"),
          userId: viewer.userId,
          rank: bestRank,
          platform: input.platform,
          nowIso,
        });
        milestoneNotifications.push(milestoneNotification);
      }
    }

    const bestRankNum = ranks?.today ?? ranks?.week ?? ranks?.all ?? null;
    const snapPoll = classifyPollTier({ rank: bestRankNum, createdAtIso: prepared.resolvedPublishedAt, now });
    accountRecord.poll_tier = snapPoll.poll_tier;
    accountRecord.poll_interval_minutes = snapPoll.poll_interval_minutes;

    const projectedList = buildLeaderboardsResponse({
      viewer,
      query: {
        boardId: `${input.platform}_views`,
        platform: input.platform,
        window: "Azi",
        windowKey: "today",
        metric: "Vizualizări",
        metricKey: "views",
        limit: 100,
        offset: 0,
        includeQuarantined: true,
        overviewMode: false,
      },
      snapshots,
      mapExplorers,
      isOfflineSandbox: true,
      now,
    });

    const snapshotDto =
      projectedList.items.find((item) => item.id === snapshotRecord.id) ??
      projectedList.quarantined_entries.find((item) => item.id === snapshotRecord.id) ??
      null;

    return {
      ok: true,
      synced: true,
      sync_scope: "clip",
      sync_mode: ytInfo?.live ? "live_youtube_v3" : "sandbox",
      platform: input.platform,
      handle: input.handle,
      account: { ...accountRecord },
      fraud_status: prepared.antiFraud.status,
      poll_tier: snapPoll.poll_tier,
      polling_tier: snapPoll.poll_tier.toLowerCase() as "hot" | "warm" | "cold",
      poll_interval_minutes: snapPoll.poll_interval_minutes,
      requires_creator_pro_guide: false,
      anti_fraud: prepared.antiFraud,
      snapshot: snapshotDto,
      review_record: reviewRecord ? { ...reviewRecord } : null,
      leaderboard_ranks: ranks,
      milestone_notification: milestoneNotification,
      synced_at: nowIso,
    };
  };

  return {
    mode: "sandbox",
    resolveViewer,
    getLeaderboards,
    syncCreator,
    registerTicket(entry) {
      customTickets.set(entry.userId, { ...entry });
    },
    addSnapshot(record) {
      snapshots.push({
        ...record,
        hashtags: [...record.hashtags],
        stats: { ...record.stats },
      });
    },
    listFraudReviews() {
      return fraudReviews.map((entry) => ({ ...entry }));
    },
    listExternalAccounts() {
      return externalAccounts.map((entry) => ({ ...entry }));
    },
    listMilestoneNotifications() {
      return milestoneNotifications.map((entry) => ({ ...entry }));
    },
  };
}

let defaultRanksSandboxStore: RanksSandboxStore | null = null;

export function getDefaultRanksSandboxStore(): RanksSandboxStore {
  if (!defaultRanksSandboxStore) {
    defaultRanksSandboxStore = createRanksSandboxStore();
  }
  return defaultRanksSandboxStore;
}

export function resetDefaultRanksSandboxStore(options?: RanksSandboxStoreOptions): RanksSandboxStore {
  defaultRanksSandboxStore = createRanksSandboxStore(options);
  return defaultRanksSandboxStore;
}
