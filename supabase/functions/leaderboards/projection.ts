/**
 * Shared board projection, <18 alcohol exclusion, QUARANTINED_REVIEW gating,
 * IEEE-754 tie-breaker ranking, Top-3 overview cards, Primii 100 list, and
 * sticky viewer rank builder used identically by Sandbox & Supabase adapters.
 */

import {
  BOARD_CATALOG,
  buildBoardSubtitle,
  buildRedisKey,
  classifyPollTier,
  computeLeaderboardScore,
  DISCLOSURE_BADGE_COLORS,
  FIRST_100_BADGE,
  FIRST_100_CUTOFF_RANK,
  formatCompactMetric,
  getMedalStyle,
  OVERVIEW_PLATFORM_ORDER,
  PLATFORM_META,
} from "./scoring.ts";
import type {
  BoardPlatformId,
  LeaderboardEntry,
  LeaderboardMetric,
  LeaderboardSnapshotRecord,
  LeaderboardsQuery,
  LeaderboardsResponse,
  LeaderboardWindow,
  MapExplorerRecord,
  MetricKey,
  OverviewPlatformCard,
  OverviewTop3Item,
  Primii100Summary,
  VideoPlatformId,
  ViewerIdentityContext,
  ViewerRankSummary,
  WindowKey,
} from "./types.ts";

export interface ProjectionInputs {
  viewer: ViewerIdentityContext;
  query: LeaderboardsQuery;
  snapshots: readonly LeaderboardSnapshotRecord[];
  mapExplorers: readonly MapExplorerRecord[];
  isOfflineSandbox: boolean;
  now: Date;
}

export function getSnapshotWindowValues(
  record: LeaderboardSnapshotRecord,
  windowKey: WindowKey,
): { views: number; likes: number } {
  if (windowKey === "today") {
    return { views: record.stats.views_today, likes: record.stats.likes_today };
  }
  if (windowKey === "week") {
    return { views: record.stats.views_week, likes: record.stats.likes_week };
  }
  return { views: record.stats.views_total, likes: record.stats.likes_total };
}

export function getExplorerWindowPct(record: MapExplorerRecord, windowKey: WindowKey): number {
  if (windowKey === "today") {
    return record.explored_pct_today;
  }
  if (windowKey === "week") {
    return record.explored_pct_week;
  }
  return record.explored_pct_total;
}

function isViewerModerator(viewer: ViewerIdentityContext): boolean {
  return viewer.appRole === "wbt_ops" || viewer.appRole === "admin";
}

function isVisibleToViewerAge(is18PlusAlcohol: boolean, viewer: ViewerIdentityContext): boolean {
  if (!is18PlusAlcohol) {
    return true;
  }
  return viewer.isAdult18Plus && viewer.ageTier === "18_PLUS_VERIFIED";
}

function toVideoLeaderboardEntry(params: {
  record: LeaderboardSnapshotRecord;
  rank: number;
  windowKey: WindowKey;
  metricKey: MetricKey;
  now: Date;
}): LeaderboardEntry {
  const { record, rank, windowKey, metricKey, now } = params;
  const { views, likes } = getSnapshotWindowValues(record, windowKey);
  const metricValue = metricKey === "views" ? views : likes;
  const score = computeLeaderboardScore(metricValue, record.created_at);
  const medal = rank > 0 ? getMedalStyle(rank) : { medal_color: null, medal_ink: null };
  const poll = classifyPollTier({ rank: rank > 0 ? rank : null, createdAtIso: record.created_at, now });
  const isQuarantined = record.fraud_status === "QUARANTINED_REVIEW";

  return {
    id: record.id,
    rank,
    medal_color: medal.medal_color,
    medal_ink: medal.medal_ink,
    user_id: record.user_id,
    video_id: record.video_id,
    external_video_id: record.external_video_id,
    handle: record.handle,
    display_name: record.display_name,
    initials: record.initials,
    avatar_color: record.avatar_color,
    platform: record.platform,
    metric_value: metricValue,
    formatted_metric: formatCompactMetric(metricValue),
    views_count: views,
    likes_count: likes,
    explored_pct: null,
    score,
    poll_tier: poll.poll_tier,
    poll_interval_minutes: poll.poll_interval_minutes,
    thumbnail_url: record.thumbnail_url,
    thumbnail_aspect_ratio: "9:16",
    thumbnail_size_pt: { width: 27, height: 48 },
    recycling_key: record.id,
    caption: record.caption,
    hashtags: [...record.hashtags],
    stage_label: record.stage_label,
    is_sponsored: record.is_sponsored,
    disclosure_badge: record.is_sponsored ? "#publicitate" : null,
    disclosure_badge_colors: record.is_sponsored ? { ...DISCLOSURE_BADGE_COLORS } : null,
    is_18_plus_alcohol: record.is_18_plus_alcohol,
    fraud_status: record.fraud_status,
    status_badge_ro: isQuarantined ? "Verificare automată în curs" : null,
    status_badge_en: isQuarantined ? "Under review" : null,
    is_first_100: false,
    finisher_rank: null,
    created_at: record.created_at,
  };
}

function toMapLeaderboardEntry(params: {
  record: MapExplorerRecord;
  rank: number;
  windowKey: WindowKey;
}): LeaderboardEntry {
  const { record, rank, windowKey } = params;
  const pct = getExplorerWindowPct(record, windowKey);
  const scaledMetric = Math.round(pct * 100);
  const score =
    record.is_first_100 && record.finisher_rank !== null
      ? computeLeaderboardScore(100_000 + (101 - record.finisher_rank), record.claimed_at ?? record.created_at)
      : computeLeaderboardScore(scaledMetric, record.created_at);
  const medal = rank > 0 ? getMedalStyle(rank) : { medal_color: null, medal_ink: null };

  return {
    id: `map-exp-${record.user_id}`,
    rank,
    medal_color: medal.medal_color,
    medal_ink: medal.medal_ink,
    user_id: record.user_id,
    video_id: null,
    external_video_id: null,
    handle: record.handle,
    display_name: record.display_name,
    initials: record.initials,
    avatar_color: record.avatar_color,
    platform: record.is_first_100 ? "primii_100" : "map_exploration",
    metric_value: pct,
    formatted_metric: formatCompactMetric(pct, true),
    views_count: 0,
    likes_count: 0,
    explored_pct: pct,
    score,
    poll_tier: "HOT",
    poll_interval_minutes: 10,
    thumbnail_url: null,
    thumbnail_aspect_ratio: null,
    thumbnail_size_pt: null,
    recycling_key: `map-exp-${record.user_id}`,
    caption: record.is_first_100 ? "Primii 100 Verificați · Costinești" : "Explorare Hartă Costinești",
    hashtags: ["#costinesti", "#stagebuddy"],
    stage_label: "Costinești Beach",
    is_sponsored: false,
    disclosure_badge: null,
    disclosure_badge_colors: null,
    is_18_plus_alcohol: false,
    fraud_status: "VERIFIED",
    status_badge_ro: null,
    status_badge_en: null,
    is_first_100: record.is_first_100,
    finisher_rank: record.finisher_rank,
    created_at: record.claimed_at ?? record.created_at,
  };
}

export function rankVerifiedVideoBoard(params: {
  snapshots: readonly LeaderboardSnapshotRecord[];
  platform: VideoPlatformId;
  windowKey: WindowKey;
  metricKey: MetricKey;
  viewer: ViewerIdentityContext;
  now: Date;
}): LeaderboardEntry[] {
  const eligible = params.snapshots.filter((record) => {
    if (record.platform !== params.platform) return false;
    if (record.fraud_status !== "VERIFIED") return false;
    if (!isVisibleToViewerAge(record.is_18_plus_alcohol, params.viewer)) return false;
    const { views, likes } = getSnapshotWindowValues(record, params.windowKey);
    const val = params.metricKey === "views" ? views : likes;
    return val > 0;
  });

  const scored = eligible
    .map((record) => {
      const { views, likes } = getSnapshotWindowValues(record, params.windowKey);
      const metricValue = params.metricKey === "views" ? views : likes;
      return {
        record,
        score: computeLeaderboardScore(metricValue, record.created_at),
      };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.record.id.localeCompare(b.record.id);
    });

  return scored.map((item, idx) =>
    toVideoLeaderboardEntry({
      record: item.record,
      rank: idx + 1,
      windowKey: params.windowKey,
      metricKey: params.metricKey,
      now: params.now,
    }),
  );
}

export function rankMapExplorers(params: {
  explorers: readonly MapExplorerRecord[];
  windowKey: WindowKey;
  first100Only: boolean;
}): LeaderboardEntry[] {
  const filtered = params.explorers.filter((entry) => {
    if (params.first100Only) {
      return entry.is_first_100 && entry.finisher_rank !== null && entry.finisher_rank <= FIRST_100_CUTOFF_RANK;
    }
    return getExplorerWindowPct(entry, params.windowKey) > 0;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (params.first100Only) {
      return (a.finisher_rank ?? 9999) - (b.finisher_rank ?? 9999);
    }
    if (a.is_first_100 && b.is_first_100) {
      return (a.finisher_rank ?? 9999) - (b.finisher_rank ?? 9999);
    }
    if (a.is_first_100 !== b.is_first_100) {
      return a.is_first_100 ? -1 : 1;
    }
    const pctA = getExplorerWindowPct(a, params.windowKey);
    const pctB = getExplorerWindowPct(b, params.windowKey);
    if (pctB !== pctA) return pctB - pctA;
    const scoreA = computeLeaderboardScore(Math.round(pctA * 100), a.created_at);
    const scoreB = computeLeaderboardScore(Math.round(pctB * 100), b.created_at);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return a.user_id.localeCompare(b.user_id);
  });

  return sorted.map((record, idx) =>
    toMapLeaderboardEntry({
      record,
      rank: params.first100Only && record.finisher_rank !== null ? record.finisher_rank : idx + 1,
      windowKey: params.windowKey,
    }),
  );
}

function buildOverviewCards(params: {
  snapshots: readonly LeaderboardSnapshotRecord[];
  mapExplorers: readonly MapExplorerRecord[];
  window: LeaderboardWindow;
  windowKey: WindowKey;
  metric: LeaderboardMetric;
  metricKey: MetricKey;
  viewer: ViewerIdentityContext;
  now: Date;
}): OverviewPlatformCard[] {
  return OVERVIEW_PLATFORM_ORDER.map((platform) => {
    const meta = PLATFORM_META[platform];
    const ranked =
      platform === "map_exploration"
        ? rankMapExplorers({ explorers: params.mapExplorers, windowKey: params.windowKey, first100Only: false })
        : rankVerifiedVideoBoard({
            snapshots: params.snapshots,
            platform: platform as VideoPlatformId,
            windowKey: params.windowKey,
            metricKey: params.metricKey,
            viewer: params.viewer,
            now: params.now,
          });

    const top3: OverviewTop3Item[] = ranked.slice(0, 3).map((entry, idx) => {
      const rank = (idx + 1) as 1 | 2 | 3;
      const medal = getMedalStyle(rank);
      return {
        rank,
        medal_color: medal.medal_color!,
        medal_ink: "#111827",
        user_id: entry.user_id,
        handle: entry.handle,
        initials: entry.initials,
        metric_value: entry.metric_value,
        formatted_metric: entry.formatted_metric,
        score: entry.score,
        is_sponsored: entry.is_sponsored,
        disclosure_badge: entry.disclosure_badge,
        is_18_plus_alcohol: entry.is_18_plus_alcohol,
      };
    });

    return {
      platform,
      platform_label: meta.overview_label,
      badge_color: meta.badge_color,
      card_bg: "#4A2552",
      requires_creator_pro: meta.requires_creator_pro,
      subtitle: buildBoardSubtitle(platform, params.metric, params.window),
      api_mode: meta.api_mode,
      top3,
    };
  });
}

function buildViewerRank(params: {
  viewer: ViewerIdentityContext;
  allRankedItems: readonly LeaderboardEntry[];
  quarantinedEntriesForViewer: readonly LeaderboardEntry[];
  isMapBoard: boolean;
}): ViewerRankSummary | null {
  const { viewer, allRankedItems, quarantinedEntriesForViewer, isMapBoard } = params;
  if (!viewer.userId) {
    return null;
  }

  const total = allRankedItems.length;
  const bestMatch = allRankedItems.find((entry) => entry.user_id === viewer.userId);
  if (bestMatch) {
    const topPercent = total > 0 ? Math.max(1, Math.min(100, Math.ceil((bestMatch.rank / total) * 100))) : 100;
    return {
      user_id: viewer.userId,
      ranked: true,
      rank: bestMatch.rank,
      total_participants: total,
      top_percent: topPercent,
      metric_value: bestMatch.metric_value,
      formatted_metric: bestMatch.formatted_metric,
      label_ro: `Locul tău · #${bestMatch.rank} · Top ${topPercent}%`,
      label_en: `Your rank · #${bestMatch.rank} · Top ${topPercent}%`,
      cta_label_ro: null,
      cta_label_en: null,
      is_first_100: bestMatch.is_first_100,
      fraud_status: bestMatch.fraud_status,
      status_badge_ro: null,
      status_badge_en: null,
    };
  }

  const viewerQuarantined = quarantinedEntriesForViewer.find((entry) => entry.user_id === viewer.userId);
  if (viewerQuarantined) {
    return {
      user_id: viewer.userId,
      ranked: false,
      rank: null,
      total_participants: total,
      top_percent: null,
      metric_value: viewerQuarantined.metric_value,
      formatted_metric: viewerQuarantined.formatted_metric,
      label_ro: "Verificare automată în curs",
      label_en: "Under review",
      cta_label_ro: null,
      cta_label_en: null,
      is_first_100: false,
      fraud_status: "QUARANTINED_REVIEW",
      status_badge_ro: "Verificare automată în curs",
      status_badge_en: "Under review",
    };
  }

  return {
    user_id: viewer.userId,
    ranked: false,
    rank: null,
    total_participants: total,
    top_percent: null,
    metric_value: 0,
    formatted_metric: isMapBoard ? "0%" : "0",
    label_ro: isMapBoard ? "Explorează harta pentru clasament" : "Încă fără clip pe acest clasament",
    label_en: isMapBoard ? "Explore the map to rank" : "No clip on this board yet",
    cta_label_ro: isMapBoard ? "Deschide Hartă" : "Creează clip",
    cta_label_en: isMapBoard ? "Open Map" : "Create clip",
    is_first_100: false,
    fraud_status: null,
    status_badge_ro: null,
    status_badge_en: null,
  };
}

export function buildLeaderboardsResponse(inputs: ProjectionInputs): LeaderboardsResponse {
  const { viewer, query, snapshots, mapExplorers, isOfflineSandbox, now } = inputs;
  const isMapBoard = query.platform === "map_exploration" || query.platform === "primii_100";

  const fullRanked = isMapBoard
    ? rankMapExplorers({
        explorers: mapExplorers,
        windowKey: query.windowKey,
        first100Only: query.boardId === "primii_100",
      })
    : rankVerifiedVideoBoard({
        snapshots,
        platform: query.platform as VideoPlatformId,
        windowKey: query.windowKey,
        metricKey: query.metricKey,
        viewer,
        now,
      });

  const pagedItems = fullRanked.slice(query.offset, query.offset + query.limit);

  const first100All = rankMapExplorers({
    explorers: mapExplorers,
    windowKey: "all",
    first100Only: true,
  });

  const primii100: Primii100Summary = {
    badge_label: FIRST_100_BADGE.label,
    badge_color: FIRST_100_BADGE.color,
    badge_ink: FIRST_100_BADGE.ink,
    cutoff_rank: FIRST_100_CUTOFF_RANK,
    total_claimed: first100All.length,
    max_slots: FIRST_100_CUTOFF_RANK,
    items: first100All,
  };

  const moderator = isViewerModerator(viewer);
  const quarantinedRecords = snapshots.filter((record) => {
    if (record.fraud_status !== "QUARANTINED_REVIEW") return false;
    if (!isMapBoard && record.platform !== query.platform) return false;
    if (!isVisibleToViewerAge(record.is_18_plus_alcohol, viewer)) return false;
    if (moderator && query.includeQuarantined) return true;
    return viewer.userId !== null && record.user_id === viewer.userId;
  });

  const quarantinedEntries = quarantinedRecords.map((record) =>
    toVideoLeaderboardEntry({
      record,
      rank: 0,
      windowKey: query.windowKey,
      metricKey: query.metricKey,
      now,
    }),
  );

  const overviewCards = buildOverviewCards({
    snapshots,
    mapExplorers,
    window: query.window,
    windowKey: query.windowKey,
    metric: query.metric,
    metricKey: query.metricKey,
    viewer,
    now,
  });

  const viewerRank = buildViewerRank({
    viewer,
    allRankedItems: fullRanked,
    quarantinedEntriesForViewer: quarantinedEntries,
    isMapBoard,
  });

  const meta = PLATFORM_META[query.platform];

  return {
    board_id: query.boardId,
    board_type: isMapBoard ? "map" : "video",
    platform: query.platform,
    platform_label: meta.label,
    window: query.window,
    window_key: query.windowKey,
    metric: query.metric,
    metric_key: query.metricKey,
    redis_key: buildRedisKey(query.boardId, query.platform, query.metricKey, query.windowKey),
    subtitle: buildBoardSubtitle(query.platform, query.metric, query.window),
    api_mode: meta.api_mode,
    is_offline_sandbox: isOfflineSandbox,
    viewer_age_tier: viewer.ageTier,
    alcohol_excluded: !viewer.isAdult18Plus,
    total_entries: fullRanked.length,
    first_100_cutoff_rank: FIRST_100_CUTOFF_RANK,
    available_boards: BOARD_CATALOG.map((entry) => ({ ...entry })),
    overview_cards: overviewCards,
    items: pagedItems,
    primii_100: primii100,
    viewer_rank: viewerRank,
    quarantined_entries: quarantinedEntries,
    generated_at: now.toISOString(),
  };
}
