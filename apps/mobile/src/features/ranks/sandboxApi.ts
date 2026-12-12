import {
  classifyAnomalyStatus,
  classifyPollingTier,
  computeLeaderboardScore,
  computeViewerRankSummary,
  enforcePublicitateDisclosure,
  filterEntriesForViewer,
  resolveVideoBoardId,
} from "./scoring.ts";
import { RANKS_GEOMETRY } from "./themeAdapter.ts";
import {
  OVERVIEW_PLATFORM_IDS,
  VIDEO_BOARD_PLATFORMS,
  type BoardSnapshotResponse,
  type BoardSourceMode,
  type CreatorSyncRequest,
  type CreatorSyncResponse,
  type LeaderboardBoardId,
  type LeaderboardEntry,
  type OverviewPlatformId,
  type OverviewSnapshotResponse,
  type PlatformOverviewCardData,
  type TicketViewerClaims,
  type TimeWindow,
  type VideoBoardMetric,
  type VideoBoardPlatform,
} from "./types.ts";

export interface RanksSnapshotStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export interface RanksStoreOptions {
  readonly supabaseFunctionsBaseUrl?: string;
  readonly authBearerToken?: string;
  readonly storage?: RanksSnapshotStorage;
  readonly fetchImpl?: typeof fetch;
  readonly simulateOffline?: boolean;
}

const SNAPSHOT_STORAGE_PREFIX = "stagebuddy_ranks_snapshot_v1:";
const BASE_EPOCH_SEC = 1_797_050_000;

interface SeedCreator {
  readonly userId: string;
  readonly handle: string;
  readonly displayName: string;
  readonly initials: string;
  readonly stageOrZone: string;
  readonly thumbUrl: string;
  readonly videoId: string;
  readonly isSponsored?: boolean;
  readonly isAlcohol18Plus?: boolean;
  readonly campaignId?: string | null;
  readonly requiresCreatorPro?: boolean;
  readonly viewsRatioAnomaly?: "normal" | "quarantined";
}

const SEED_CREATORS: readonly SeedCreator[] = [
  {
    userId: "usr_ioana_dance",
    handle: "@ioana.dance",
    displayName: "Ioana Dance",
    initials: "IO",
    stageOrZone: "Main Stage",
    thumbUrl: "https://cdn.stagebuddy.ro/thumbs/ioana-dance-9x16.webp",
    videoId: "vid_ioana_01",
  },
  {
    userId: "usr_ana_vibes",
    handle: "@ana.vibes",
    displayName: "Ana Vibes",
    initials: "AN",
    stageOrZone: "Main Stage",
    thumbUrl: "https://cdn.stagebuddy.ro/thumbs/ana-vibes-9x16.webp",
    videoId: "vid_ana_02",
  },
  {
    userId: "usr_mihai_fest",
    handle: "@mihai.fest",
    displayName: "Mihai Fest",
    initials: "MI",
    stageOrZone: "Essence Stage",
    thumbUrl: "https://cdn.stagebuddy.ro/thumbs/mihai-fest-9x16.webp",
    videoId: "vid_mihai_03",
  },
  {
    userId: "usr_dj_rares",
    handle: "@dj_rares",
    displayName: "DJ Rareș",
    initials: "DJ",
    stageOrZone: "Trap Arena",
    thumbUrl: "https://cdn.stagebuddy.ro/thumbs/dj-rares-9x16.webp",
    videoId: "vid_rares_04",
  },
  {
    userId: "usr_vlad_cost",
    handle: "@vlad_cost",
    displayName: "Vlad Costinești",
    initials: "VC",
    stageOrZone: "Main Stage",
    thumbUrl: "https://cdn.stagebuddy.ro/thumbs/vlad-cost-9x16.webp",
    videoId: "vid_vlad_05",
  },
  {
    userId: "usr_elena_vibe",
    handle: "@elena_vibe",
    displayName: "Elena Vibe",
    initials: "EV",
    stageOrZone: "Coca-Cola Zone",
    thumbUrl: "https://cdn.stagebuddy.ro/thumbs/elena-vibe-9x16.webp",
    videoId: "vid_elena_06",
    isSponsored: true,
    campaignId: "cmp_cocacola_2026",
  },
  {
    userId: "usr_festcrew",
    handle: "@festcrew",
    displayName: "FestCrew RO",
    initials: "FC",
    stageOrZone: "Main Stage",
    thumbUrl: "https://cdn.stagebuddy.ro/thumbs/festcrew-9x16.webp",
    videoId: "vid_festcrew_07",
  },
  {
    userId: "usr_bianca_m",
    handle: "@bianca.m",
    displayName: "Bianca M.",
    initials: "BM",
    stageOrZone: "Beach Bar",
    thumbUrl: "https://cdn.stagebuddy.ro/thumbs/bianca-m-9x16.webp",
    videoId: "vid_bianca_08",
    isSponsored: true,
    isAlcohol18Plus: true,
    campaignId: "cmp_ursus_sunset_18",
  },
  {
    userId: "usr_alex_ro",
    handle: "@alex.waves",
    displayName: "Alex Waves",
    initials: "AW",
    stageOrZone: "Costinești Nord",
    thumbUrl: "https://cdn.stagebuddy.ro/thumbs/alex-waves-9x16.webp",
    videoId: "vid_alex_09",
    viewsRatioAnomaly: "quarantined",
  },
  {
    userId: "usr_matei_clips",
    handle: "@matei.clips",
    displayName: "Matei Clips",
    initials: "MC",
    stageOrZone: "Essence Stage",
    thumbUrl: "https://cdn.stagebuddy.ro/thumbs/matei-clips-9x16.webp",
    videoId: "vid_matei_10",
  },
];

function getWindowMultiplier(window: TimeWindow): number {
  if (window === "today") return 1;
  if (window === "week") return 2.8;
  return 6.4;
}

function getPlatformScale(platform: VideoBoardPlatform): number {
  if (platform === "tiktok") return 1.35;
  if (platform === "ig_pro") return 1.0;
  if (platform === "in_app") return 0.92;
  if (platform === "youtube") return 0.72;
  return 0.65;
}

function getPlatformSeedOrder(platform: VideoBoardPlatform): readonly number[] {
  switch (platform) {
    case "ig_pro":
      return [1, 2, 3, 5, 4, 0, 7, 8, 9, 6];
    case "tiktok":
      return [0, 4, 7, 1, 5, 2, 3, 8, 6, 9];
    case "youtube":
      return [6, 2, 0, 3, 5, 1, 4, 7, 9, 8];
    case "in_app":
      return [0, 1, 4, 5, 2, 7, 3, 8, 6, 9];
    case "fb_pro":
      return [3, 6, 1, 5, 2, 4, 0, 7, 9, 8];
  }
}

function getPlatformSourceMode(platform: VideoBoardPlatform | OverviewPlatformId): BoardSourceMode {
  if (platform === "in_app" || platform === "youtube" || platform === "map_explorers") {
    return "live";
  }
  return "demo_snapshot";
}

function buildVideoBoardEntries(
  platform: VideoBoardPlatform,
  metric: VideoBoardMetric,
  window: TimeWindow,
): LeaderboardEntry[] {
  const boardId = resolveVideoBoardId(platform, metric);
  const windowMult = getWindowMultiplier(window);
  const platformMult = getPlatformScale(platform);
  const order = getPlatformSeedOrder(platform);
  const requiresPro = platform === "ig_pro" || platform === "fb_pro";

  const baseViewsByPosition = [90_000, 80_000, 70_000, 58_400, 48_000, 41_200, 35_000, 29_500, 54_000, 19_200];

  const entries: LeaderboardEntry[] = order.map((creatorIdx, pos) => {
    const creator = SEED_CREATORS[creatorIdx];
    const baseViews = Math.round(baseViewsByPosition[pos] * windowMult * platformMult);
    const viewsCount = creator.viewsRatioAnomaly === "quarantined" ? Math.max(baseViews, 62_000) : baseViews;
    const likesCount =
      creator.viewsRatioAnomaly === "quarantined"
        ? 45
        : Math.round(viewsCount * (0.095 - pos * 0.004));
    const metricValue = metric === "views" ? viewsCount : likesCount;
    const createdEpoch = BASE_EPOCH_SEC + pos * 180;
    const score = computeLeaderboardScore(metricValue, createdEpoch);
    const rank = pos + 1;
    const prevRank = pos === 3 ? 6 : pos === 0 ? 1 : rank + (pos % 2 === 0 ? 1 : -1);

    const rawEntry: LeaderboardEntry = {
      id: `${boardId}_${window}_${creator.userId}`,
      board_id: boardId,
      window,
      user_id: creator.userId,
      handle: creator.handle,
      display_name: creator.displayName,
      initials: creator.initials,
      rank,
      previous_rank: Math.max(1, prevRank),
      metric_value: metricValue,
      likes_count: likesCount,
      views_count: viewsCount,
      created_epoch_sec: createdEpoch,
      score,
      thumbnail_url: creator.thumbUrl,
      video_id: creator.videoId,
      stage_or_zone: creator.stageOrZone,
      audio_tier: creator.isSponsored ? "TIER_A_BRAND_AD" : "TIER_A_GLOBAL",
      campaign_id: creator.campaignId ?? null,
      is_sponsored: Boolean(creator.isSponsored),
      has_publicitate_disclosure: Boolean(creator.isSponsored),
      is_alcohol_18_plus: Boolean(creator.isAlcohol18Plus),
      first_100_rank: rank <= 5 ? rank * 12 : null,
      explored_pct: null,
      moderation_status: classifyAnomalyStatus(likesCount, viewsCount),
      requires_creator_pro_guide: requiresPro,
      polling_tier: classifyPollingTier(rank, pos * 2 + 1),
    };

    return enforcePublicitateDisclosure(rawEntry);
  });

  return entries.sort((a, b) => b.score - a.score).map((item, i) => ({ ...item, rank: i + 1 }));
}

function buildMapExplorerEntries(
  boardId: "map_exploration" | "map_first_100",
  window: TimeWindow,
): LeaderboardEntry[] {
  const rankPairs: readonly { readonly rank: number; readonly pct: number; readonly creatorIdx: number }[] =
    boardId === "map_first_100"
      ? [
          { rank: 1, pct: 100, creatorIdx: 0 },
          { rank: 2, pct: 100, creatorIdx: 1 },
          { rank: 3, pct: 99, creatorIdx: 6 },
          { rank: 4, pct: 98, creatorIdx: 2 },
          { rank: 5, pct: 97, creatorIdx: 4 },
          { rank: 99, pct: 95, creatorIdx: 5 },
          { rank: 100, pct: 95, creatorIdx: 9 },
        ]
      : [
          { rank: 1, pct: 100, creatorIdx: 0 },
          { rank: 2, pct: 100, creatorIdx: 1 },
          { rank: 3, pct: 99, creatorIdx: 6 },
          { rank: 4, pct: 98, creatorIdx: 2 },
          { rank: 5, pct: 97, creatorIdx: 4 },
          { rank: 99, pct: 95, creatorIdx: 5 },
          { rank: 100, pct: 95, creatorIdx: 9 },
          { rank: 101, pct: 92, creatorIdx: 3 },
          { rank: 102, pct: 88, creatorIdx: 8 },
        ];

  const windowOffset = window === "today" ? 0 : window === "week" ? 1 : 2;

  return rankPairs.map((row, idx) => {
    const creator = SEED_CREATORS[row.creatorIdx];
    const pct = row.rank <= 3 ? row.pct : Math.min(100, row.pct);
    const createdEpoch = BASE_EPOCH_SEC + idx * 240 + windowOffset;
    const isFirst100 = row.rank <= RANKS_GEOMETRY.first100CutoffRank;

    return {
      id: `${boardId}_${window}_${creator.userId}_${row.rank}`,
      board_id: boardId,
      window,
      user_id: creator.userId,
      handle: creator.handle,
      display_name: creator.displayName,
      initials: creator.initials,
      rank: row.rank,
      previous_rank: row.rank > 1 ? row.rank + 1 : 1,
      metric_value: pct,
      likes_count: 0,
      views_count: 0,
      created_epoch_sec: createdEpoch,
      score: computeLeaderboardScore(pct * 1000 + (200 - row.rank), createdEpoch),
      thumbnail_url: creator.thumbUrl,
      video_id: null,
      stage_or_zone: isFirst100 ? "Costinești Nord · Verificat" : "Costinești Sud",
      audio_tier: "TIER_A_GLOBAL",
      campaign_id: null,
      is_sponsored: false,
      has_publicitate_disclosure: false,
      is_alcohol_18_plus: false,
      first_100_rank: isFirst100 ? row.rank : null,
      explored_pct: pct,
      moderation_status: "VERIFIED",
      requires_creator_pro_guide: false,
      polling_tier: "hot",
    };
  });
}

function mapOverviewPlatformToVideoPlatform(platform: OverviewPlatformId): VideoBoardPlatform | null {
  switch (platform) {
    case "instagram":
      return "ig_pro";
    case "tiktok":
      return "tiktok";
    case "youtube":
      return "youtube";
    case "in_app":
      return "in_app";
    case "facebook":
      return "fb_pro";
    case "map_explorers":
      return null;
  }
}

export function getDefaultBoardForOverviewPlatform(platform: OverviewPlatformId): LeaderboardBoardId {
  switch (platform) {
    case "instagram":
      return "ig_pro_views";
    case "tiktok":
      return "tiktok_views";
    case "youtube":
      return "youtube_views";
    case "in_app":
      return "in_app_views";
    case "facebook":
      return "fb_pro_views";
    case "map_explorers":
      return "map_exploration";
  }
}

function createInMemoryStorage(): RanksSnapshotStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

export class RanksSandboxStore {
  private readonly baseUrl: string | null;
  private readonly authBearerToken: string | null;
  private readonly storage: RanksSnapshotStorage;
  private readonly fetchImpl: typeof fetch | null;
  private simulateOffline: boolean;
  private readonly liveExtraLikes = new Map<string, number>();

  constructor(options: RanksStoreOptions = {}) {
    this.baseUrl = options.supabaseFunctionsBaseUrl
      ? options.supabaseFunctionsBaseUrl.replace(/\/+$/, "")
      : null;
    this.authBearerToken = options.authBearerToken ?? null;
    this.storage = options.storage ?? createInMemoryStorage();
    this.fetchImpl = options.fetchImpl ?? (typeof fetch === "function" ? fetch : null);
    this.simulateOffline = Boolean(options.simulateOffline);
  }

  public setSimulateOffline(offline: boolean): void {
    this.simulateOffline = offline;
  }

  /** Mirrors live In-App engagement from Acasă into StageBuddy In-App leaderboard. */
  public recordInAppEngagement(userId: string, deltaViews: number, deltaLikes: number): void {
    const prev = this.liveExtraLikes.get(userId) ?? 0;
    this.liveExtraLikes.set(userId, prev + deltaViews + deltaLikes * 10);
  }

  public async fetchOverview(
    window: TimeWindow,
    viewerClaims: TicketViewerClaims | null = null,
  ): Promise<OverviewSnapshotResponse> {
    const cacheKey = `${SNAPSHOT_STORAGE_PREFIX}overview:${window}:${viewerClaims?.is_adult_18_plus ? "adult" : "minor"}`;

    if (this.baseUrl && this.fetchImpl && !this.simulateOffline) {
      try {
        const headers: Record<string, string> = {};
        if (this.authBearerToken) {
          headers.Authorization = `Bearer ${this.authBearerToken}`;
        }
        const res = await this.fetchImpl(
          `${this.baseUrl}/functions/v1/leaderboards?scope=overview&window=${encodeURIComponent(window)}`,
          { headers },
        );
        if (res.ok) {
          const payload = (await res.json()) as OverviewSnapshotResponse;
          this.saveCache(cacheKey, payload);
          return payload;
        }
      } catch {
        const cached = this.loadCache<OverviewSnapshotResponse>(cacheKey);
        if (cached) {
          return { ...cached, source_mode: "offline_snapshot" };
        }
      }
    }

    if (this.simulateOffline) {
      const cached = this.loadCache<OverviewSnapshotResponse>(cacheKey);
      if (cached) {
        return { ...cached, source_mode: "offline_snapshot" };
      }
    }

    const cards: PlatformOverviewCardData[] = OVERVIEW_PLATFORM_IDS.map((platformId) => {
      const defaultBoardId = getDefaultBoardForOverviewPlatform(platformId);
      const videoPlat = mapOverviewPlatformToVideoPlatform(platformId);
      const rawEntries = videoPlat
        ? buildVideoBoardEntries(videoPlat, "views", window)
        : buildMapExplorerEntries("map_exploration", window);
      const visibleEntries = filterEntriesForViewer(rawEntries, viewerClaims);

      const titleMap: Readonly<Record<OverviewPlatformId, { readonly ro: string; readonly en: string }>> = {
        instagram: { ro: "Instagram", en: "Instagram" },
        tiktok: { ro: "TikTok", en: "TikTok" },
        youtube: { ro: "YouTube", en: "YouTube" },
        in_app: { ro: "StageBuddy", en: "StageBuddy" },
        facebook: { ro: "Facebook", en: "Facebook" },
        map_explorers: { ro: "Exploratori Hartă", en: "Map Explorers" },
      };

      const subtitleMap: Readonly<Record<OverviewPlatformId, { readonly ro: string; readonly en: string }>> = {
        instagram: { ro: "Creator Pro · Top clipuri", en: "Creator Pro · Top clips" },
        tiktok: { ro: "Top vizualizări · festival", en: "Top views · festival" },
        youtube: { ro: "Shorts & canale publice", en: "Shorts & public channels" },
        in_app: { ro: "Clasament live din Acasă", en: "Live StageBuddy rankings" },
        facebook: { ro: "Pagini Creator Pro", en: "Creator Pro Pages" },
        map_explorers: { ro: "Zone explorate & Primii 100", en: "Explored map & First 100" },
      };

      return {
        platform_id: platformId,
        default_board_id: defaultBoardId,
        window,
        title_i18n: titleMap[platformId],
        subtitle_i18n: subtitleMap[platformId],
        source_mode: this.simulateOffline ? "offline_snapshot" : getPlatformSourceMode(platformId),
        requires_creator_pro: platformId === "instagram" || platformId === "facebook",
        top_three: visibleEntries.slice(0, 3),
      };
    });

    const snapshot: OverviewSnapshotResponse = {
      window,
      source_mode: this.simulateOffline ? "offline_snapshot" : "live",
      cards,
      synced_at: new Date().toISOString(),
    };
    this.saveCache(cacheKey, snapshot);
    return snapshot;
  }

  public async fetchBoard(params: {
    readonly boardId: LeaderboardBoardId;
    readonly window: TimeWindow;
    readonly viewerClaims: TicketViewerClaims | null;
    readonly viewerUserId: string;
    readonly viewerHandle: string;
  }): Promise<BoardSnapshotResponse> {
    const cacheKey = `${SNAPSHOT_STORAGE_PREFIX}board:${params.boardId}:${params.window}:${params.viewerClaims?.is_adult_18_plus ? "adult" : "minor"}`;

    if (this.baseUrl && this.fetchImpl && !this.simulateOffline) {
      try {
        const headers: Record<string, string> = {};
        if (this.authBearerToken) {
          headers.Authorization = `Bearer ${this.authBearerToken}`;
        }
        const res = await this.fetchImpl(
          `${this.baseUrl}/functions/v1/leaderboards?board=${encodeURIComponent(params.boardId)}&window=${encodeURIComponent(params.window)}`,
          { headers },
        );
        if (res.ok) {
          const payload = (await res.json()) as BoardSnapshotResponse;
          const sanitizedEntries = filterEntriesForViewer(payload.entries, params.viewerClaims);
          const sanitized: BoardSnapshotResponse = {
            ...payload,
            entries: sanitizedEntries,
          };
          this.saveCache(cacheKey, sanitized);
          return sanitized;
        }
      } catch {
        const cached = this.loadCache<BoardSnapshotResponse>(cacheKey);
        if (cached) {
          return {
            ...cached,
            source_mode: "offline_snapshot",
            entries: filterEntriesForViewer(cached.entries, params.viewerClaims),
          };
        }
      }
    }

    if (this.simulateOffline) {
      const cached = this.loadCache<BoardSnapshotResponse>(cacheKey);
      if (cached) {
        return {
          ...cached,
          source_mode: "offline_snapshot",
          entries: filterEntriesForViewer(cached.entries, params.viewerClaims),
        };
      }
    }

    let rawEntries: LeaderboardEntry[];
    let sourceMode: BoardSourceMode;
    if (params.boardId === "map_exploration" || params.boardId === "map_first_100") {
      rawEntries = buildMapExplorerEntries(params.boardId, params.window);
      sourceMode = this.simulateOffline ? "offline_snapshot" : "live";
    } else {
      const isLikes = params.boardId.endsWith("_likes");
      const rawPlat = params.boardId.replace(/_(views|likes)$/, "") as VideoBoardPlatform;
      const platform: VideoBoardPlatform = VIDEO_BOARD_PLATFORMS.includes(rawPlat) ? rawPlat : "in_app";
      rawEntries = buildVideoBoardEntries(platform, isLikes ? "likes" : "views", params.window);
      if (platform === "in_app") {
        rawEntries = rawEntries.map((entry) => {
          const extra = this.liveExtraLikes.get(entry.user_id) ?? 0;
          if (extra <= 0) return entry;
          const metric = entry.metric_value + extra;
          return {
            ...entry,
            metric_value: metric,
            score: computeLeaderboardScore(metric, entry.created_epoch_sec),
          };
        });
      }
      sourceMode = this.simulateOffline ? "offline_snapshot" : getPlatformSourceMode(platform);
    }

    const entries =
      params.boardId === "map_exploration" || params.boardId === "map_first_100"
        ? rawEntries
        : filterEntriesForViewer(rawEntries, params.viewerClaims);

    const totalParticipants = params.boardId.startsWith("map_") ? 640 : 2280;
    const isMap = params.boardId === "map_exploration" || params.boardId === "map_first_100";
    const fallbackRank = isMap ? 148 : 412;
    const fallbackMetric = isMap ? 68 : 1400;

    const viewerSummary = computeViewerRankSummary(
      entries,
      params.viewerUserId,
      params.viewerHandle,
      totalParticipants,
      fallbackRank,
      fallbackMetric,
    );

    const response: BoardSnapshotResponse = {
      board_id: params.boardId,
      window: params.window,
      source_mode: sourceMode,
      reset_countdown_sec: 300,
      total_participants: totalParticipants,
      entries,
      viewer_summary: viewerSummary,
      synced_at: new Date().toISOString(),
    };
    this.saveCache(cacheKey, response);
    return response;
  }

  public async syncCreatorAccount(request: CreatorSyncRequest): Promise<CreatorSyncResponse> {
    if (this.baseUrl && this.fetchImpl && !this.simulateOffline) {
      try {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (this.authBearerToken) {
          headers.Authorization = `Bearer ${this.authBearerToken}`;
        }
        const res = await this.fetchImpl(`${this.baseUrl}/functions/v1/creator-sync`, {
          method: "POST",
          headers,
          body: JSON.stringify(request),
        });
        if (res.ok) {
          return (await res.json()) as CreatorSyncResponse;
        }
      } catch {
        // Fall through to deterministic offline response.
      }
    }

    const needsProGuide =
      (request.platform === "ig_pro" || request.platform === "fb_pro") &&
      request.account_kind === "personal";

    return {
      ok: true,
      platform: request.platform,
      polling_tier: "hot",
      requires_creator_pro_guide: needsProGuide,
      synced_at: new Date().toISOString(),
    };
  }

  private saveCache(key: string, value: unknown): void {
    try {
      this.storage.setItem(key, JSON.stringify(value));
    } catch {
      // Cache persistence is best-effort.
    }
  }

  private loadCache<T>(key: string): T | null {
    try {
      const raw = this.storage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
}
