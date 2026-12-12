/**
 * Supabase REST/PostgREST + Auth adapter for Tier 4 Clasament & Creator Sync
 * used when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SERVICE_ROLE_KEY) are set.
 */

import { ORGANIZER_TENANT_ID } from "../_shared/sandbox-seed.ts";
import { EdgeHttpError } from "../_shared/types.ts";
import { sanitizeAppRole } from "../_shared/validation.ts";
import { assertCreatorAccountEligible } from "./anti-fraud.ts";
import { buildLeaderboardsResponse, rankVerifiedVideoBoard } from "./projection.ts";
import { classifyPollTier, computeLeaderboardScore } from "./scoring.ts";
import {
  buildAccountOnlyAntiFraudReport,
  buildTop3MilestoneNotification,
  computeNextPollMeta,
  decodeJwtPayloadUnsafe,
  fetchYouTubeChannelMetadata,
  hasClipSubmissionFields,
  prepareAndEvaluateClipSync,
  type LinkedVideoSource,
} from "./sync-helpers.ts";
import type {
  ClipFraudReviewRecord,
  CreatorExternalAccountRecord,
  CreatorSyncInput,
  CreatorSyncResponse,
  FraudStatus,
  LeaderboardSnapshotRecord,
  LeaderboardsQuery,
  LeaderboardsResponse,
  MapExplorerRecord,
  MilestoneNotificationPayload,
  RanksBackendAdapter,
  RanksRuntimeOverrides,
  SyncPlatform,
  CreatorAccountType,
  VideoPlatformId,
  ViewerIdentityContext,
} from "./types.ts";

export interface RanksSupabaseAdapterConfig {
  supabaseUrl: string;
  serviceRoleKey: string;
  anonKey?: string;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  env?: Record<string, string | undefined>;
}

interface AuthUserPayload {
  id?: unknown;
  app_metadata?: {
    app_role?: unknown;
    ticket_id?: unknown;
    is_adult_18_plus?: unknown;
    age_tier?: unknown;
  };
}

interface TicketSummaryRow {
  id: string;
  ticket_tier: string;
  is_adult_18_plus: boolean;
  age_tier: string;
  parental_consent_ok: boolean;
}

interface RawSnapshotRow {
  id: string;
  user_id?: string | null;
  video_id?: string | null;
  external_video_id?: string | null;
  external_clip_id?: string | null;
  entry_key?: string | null;
  board_id?: string | null;
  platform: string;
  metric_kind?: "views" | "likes" | "exploration" | "first100" | null;
  time_window?: "today" | "week" | "all" | null;
  metric_value?: number | null;
  created_epoch_sec?: number | null;
  explored_pct?: number | null;
  handle?: string | null;
  creator_handle?: string | null;
  author_handle?: string | null;
  display_name?: string | null;
  creator_display_name?: string | null;
  initials?: string | null;
  creator_initials?: string | null;
  avatar_color?: string | null;
  thumbnail_url?: string | null;
  caption?: string | null;
  hashtags?: string[] | null;
  stage_label?: string | null;
  is_sponsored?: boolean | null;
  campaign_id?: string | null;
  is_18_plus_alcohol?: boolean | null;
  is_alcohol_content?: boolean | null;
  is_age_restricted_18_plus?: boolean | null;
  is_first_100_verified?: boolean | null;
  rank_position?: number | null;
  fraud_status?: FraudStatus | null;
  tmk_pdqf_hash?: string | null;
  pdq_thumbnail_hash?: string | null;
  created_at: string;
  views_today?: number | null;
  views_week?: number | null;
  views_total?: number | null;
  views_count?: number | null;
  likes_today?: number | null;
  likes_week?: number | null;
  likes_total?: number | null;
  likes_count?: number | null;
}

interface RawMapFinisherRow {
  user_id: string;
  rank?: number | null;
  finisher_rank?: number | null;
  explored_pct?: number | null;
  explored_pct_today?: number | null;
  explored_pct_week?: number | null;
  explored_pct_total?: number | null;
  claimed_at?: string | null;
  handle?: string | null;
  display_name?: string | null;
  initials?: string | null;
  avatar_color?: string | null;
}

function toDbAccountPlatform(platform: SyncPlatform): "tiktok" | "instagram" | "youtube" | "facebook" {
  if (platform === "ig_pro") return "instagram";
  if (platform === "fb_pro") return "facebook";
  return platform;
}

function toDbSnapshotPlatform(platform: VideoPlatformId): "inapp" | "tiktok" | "instagram" | "youtube" | "facebook" {
  if (platform === "in_app") return "inapp";
  if (platform === "ig_pro") return "instagram";
  if (platform === "fb_pro") return "facebook";
  return platform;
}

function toDbAccountType(accountType: CreatorAccountType): "personal" | "creator_pro" | "business" | "page" | "channel" | "professional_mode" {
  switch (accountType) {
    case "CREATOR_PRO":
      return "creator_pro";
    case "BUSINESS":
      return "business";
    case "PAGE":
      return "page";
    case "CREATOR":
      return "channel";
    case "PROFESSIONAL_MODE":
      return "professional_mode";
    case "PERSONAL":
      return "personal";
  }
}

interface RawExternalAccountRow {
  id: string;
  user_id: string;
  ticket_id?: string | null;
  platform: string;
  handle?: string | null;
  external_handle?: string | null;
  external_user_id?: string | null;
  external_channel_id?: string | null;
  account_type?: string | null;
  followers_count?: number | null;
  poll_tier?: "HOT" | "WARM" | "COLD" | null;
  polling_tier?: "hot" | "warm" | "cold" | null;
  poll_interval_minutes?: 10 | 30 | 240 | null;
  verification_status?: "VERIFIED" | "BLOCKED_PERSONAL" | "PENDING" | "PRO_REQUIRED" | "SUSPENDED" | null;
  last_synced_at?: string | null;
  next_poll_at?: string | null;
}

function mapExternalAccountRow(
  row: RawExternalAccountRow,
  fallbackPlatform: SyncPlatform,
  fallbackTicketId: string,
  fallbackPollMeta: { poll_tier: "HOT" | "WARM" | "COLD"; poll_interval_minutes: 10 | 30 | 240; nextPollIso: string },
  fallbackAccountType: CreatorAccountType,
  nowIso: string,
): CreatorExternalAccountRecord {
  const tierUpper = row.poll_tier ?? (row.polling_tier ? (row.polling_tier.toUpperCase() as "HOT" | "WARM" | "COLD") : fallbackPollMeta.poll_tier);
  const interval: 10 | 30 | 240 =
    row.poll_interval_minutes ?? (tierUpper === "HOT" ? 10 : tierUpper === "WARM" ? 30 : 240);
  const rawHandle = row.handle ?? row.external_handle ?? "@creator";
  const handle = rawHandle.startsWith("@") ? rawHandle : `@${rawHandle}`;
  return {
    id: row.id,
    user_id: row.user_id,
    ticket_id: row.ticket_id ?? fallbackTicketId,
    platform: fallbackPlatform,
    handle,
    account_type: (row.account_type ? row.account_type.toUpperCase() : fallbackAccountType) as CreatorAccountType,
    external_channel_id: row.external_channel_id ?? row.external_user_id ?? null,
    followers_count: row.followers_count ?? 0,
    poll_tier: tierUpper,
    poll_interval_minutes: interval,
    verification_status: row.verification_status === "BLOCKED_PERSONAL" ? "BLOCKED_PERSONAL" : "VERIFIED",
    last_synced_at: row.last_synced_at ?? nowIso,
    next_poll_at: row.next_poll_at ?? fallbackPollMeta.nextPollIso,
  };
}

function normalizeSnapshotPlatform(raw: string): VideoPlatformId | "map" {
  switch (raw) {
    case "inapp":
    case "in_app":
      return "in_app";
    case "instagram":
    case "ig_pro":
      return "ig_pro";
    case "facebook":
    case "fb_pro":
      return "fb_pro";
    case "youtube":
      return "youtube";
    case "tiktok":
      return "tiktok";
    default:
      return "map";
  }
}

function mapSnapshotRow(row: RawSnapshotRow): LeaderboardSnapshotRecord {
  const rawHandle = row.handle ?? row.creator_handle ?? row.author_handle ?? "@creator";
  const handle = rawHandle.startsWith("@") ? rawHandle : `@${rawHandle}`;
  const viewsFallback = row.views_total ?? row.views_count ?? (row.metric_kind === "views" ? row.metric_value ?? 0 : 0);
  const likesFallback = row.likes_total ?? row.likes_count ?? (row.metric_kind === "likes" ? row.metric_value ?? 0 : 0);
  const platform = normalizeSnapshotPlatform(row.platform);
  const videoPlatform: VideoPlatformId = platform === "map" ? "in_app" : platform;
  const createdAt =
    row.created_epoch_sec !== undefined && row.created_epoch_sec !== null
      ? new Date(row.created_epoch_sec * 1000).toISOString()
      : row.created_at;

  return {
    id: row.id,
    user_id: row.user_id ?? "",
    video_id: row.video_id ?? null,
    external_video_id: row.external_video_id ?? row.external_clip_id ?? row.entry_key ?? null,
    platform: videoPlatform,
    handle,
    display_name: row.display_name ?? row.creator_display_name ?? handle.slice(1),
    initials: row.initials ?? row.creator_initials ?? handle.slice(1, 3).toUpperCase(),
    avatar_color: row.avatar_color ?? "brand.orchidStart",
    thumbnail_url: row.thumbnail_url ?? `https://cdn.stagebuddy.ro/thumbs/${row.id}.jpg`,
    caption: row.caption ?? "",
    hashtags: Array.isArray(row.hashtags) ? row.hashtags : [],
    stage_label: row.stage_label ?? "Main Stage",
    is_sponsored: Boolean(row.is_sponsored || row.campaign_id),
    campaign_id: row.campaign_id ?? null,
    is_18_plus_alcohol: Boolean(
      row.is_18_plus_alcohol || row.is_alcohol_content || row.is_age_restricted_18_plus,
    ),
    fraud_status: row.fraud_status ?? "VERIFIED",
    tmk_pdqf_hash: row.tmk_pdqf_hash ?? null,
    pdq_thumbnail_hash: row.pdq_thumbnail_hash ?? null,
    created_at: createdAt,
    stats: {
      views_today: row.views_today ?? (row.metric_kind === "views" && row.time_window === "today" ? Number(row.metric_value ?? 0) : viewsFallback),
      views_week: row.views_week ?? (row.metric_kind === "views" && row.time_window === "week" ? Number(row.metric_value ?? 0) : viewsFallback),
      views_total: row.views_total ?? (row.metric_kind === "views" && row.time_window === "all" ? Number(row.metric_value ?? 0) : viewsFallback),
      likes_today: row.likes_today ?? (row.metric_kind === "likes" && row.time_window === "today" ? Number(row.metric_value ?? 0) : likesFallback),
      likes_week: row.likes_week ?? (row.metric_kind === "likes" && row.time_window === "week" ? Number(row.metric_value ?? 0) : likesFallback),
      likes_total: row.likes_total ?? (row.metric_kind === "likes" && row.time_window === "all" ? Number(row.metric_value ?? 0) : likesFallback),
    },
  };
}

function mapSnapshotRows(rows: readonly RawSnapshotRow[]): LeaderboardSnapshotRecord[] {
  const byKey = new Map<string, LeaderboardSnapshotRecord>();
  for (const row of rows) {
    if (normalizeSnapshotPlatform(row.platform) === "map") {
      continue;
    }
    const base = mapSnapshotRow(row);
    const key =
      row.metric_kind && row.time_window
        ? `${base.platform}:${row.entry_key ?? row.external_clip_id ?? row.video_id ?? row.id}`
        : row.id;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, base);
      continue;
    }
    if (row.metric_kind === "views" && row.metric_value !== undefined && row.metric_value !== null) {
      const val = Number(row.metric_value);
      if (row.time_window === "today") existing.stats.views_today = val;
      if (row.time_window === "week") existing.stats.views_week = val;
      if (row.time_window === "all") existing.stats.views_total = val;
    } else if (row.metric_kind === "likes" && row.metric_value !== undefined && row.metric_value !== null) {
      const val = Number(row.metric_value);
      if (row.time_window === "today") existing.stats.likes_today = val;
      if (row.time_window === "week") existing.stats.likes_week = val;
      if (row.time_window === "all") existing.stats.likes_total = val;
    }
  }
  return [...byKey.values()];
}

function mapExplorerRow(row: RawMapFinisherRow): MapExplorerRecord {
  const rank = row.finisher_rank ?? row.rank ?? null;
  const pct = Number(row.explored_pct ?? row.explored_pct_total ?? 100);
  const rawHandle = row.handle ?? `@explorer_${row.user_id.slice(-4)}`;
  const handle = rawHandle.startsWith("@") ? rawHandle : `@${rawHandle}`;

  return {
    user_id: row.user_id,
    handle,
    display_name: row.display_name ?? handle.slice(1),
    initials: row.initials ?? handle.slice(1, 3).toUpperCase(),
    avatar_color: row.avatar_color ?? "brand.orchidStart",
    explored_pct_today: Number(row.explored_pct_today ?? pct),
    explored_pct_week: Number(row.explored_pct_week ?? pct),
    explored_pct_total: pct,
    is_first_100: rank !== null && rank >= 1 && rank <= 100,
    finisher_rank: rank,
    claimed_at: row.claimed_at ?? null,
    created_at: row.claimed_at ?? new Date(0).toISOString(),
  };
}

export function createRanksSupabaseAdapter(config: RanksSupabaseAdapterConfig): RanksBackendAdapter {
  const baseUrl = config.supabaseUrl.replace(/\/+$/g, "");
  const serviceKey = config.serviceRoleKey;
  const fetchFn = config.fetchImpl ?? fetch;
  const nowFn = config.now ?? (() => new Date());

  const restRequest = async <T>(
    pathAndQuery: string,
    init: {
      method?: string;
      body?: unknown;
      prefer?: string;
      allowEmpty?: boolean;
    } = {},
  ): Promise<T> => {
    const headers: Record<string, string> = {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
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
      const errorText = await response.text().catch(() => "");
      throw new EdgeHttpError(502, "SUPABASE_REST_ERROR", `PostgREST ${response.status}: ${errorText}`);
    }

    const text = await response.text();
    if (!text.trim()) {
      return (init.allowEmpty ? undefined : []) as T;
    }
    return JSON.parse(text) as T;
  };

  const resolveViewer = async (request: Request, options: { required: boolean }): Promise<ViewerIdentityContext> => {
    const authHeader = request.headers.get("authorization");
    if (!authHeader) {
      if (options.required) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      return {
        userId: null,
        appRole: "attendee",
        isAdult18Plus: false,
        ageTier: "MINOR_OR_UNVERIFIED",
        ticketId: null,
      };
    }

    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (!match || !match[1].trim()) {
      throw new EdgeHttpError(401, "UNAUTHORIZED");
    }
    const token = match[1].trim();

    if (!options.required) {
      const claims = decodeJwtPayloadUnsafe(token);
      if (claims && claims.role === "anon" && !claims.sub) {
        return {
          userId: null,
          appRole: "attendee",
          isAdult18Plus: false,
          ageTier: "MINOR_OR_UNVERIFIED",
          ticketId: null,
        };
      }
    }

    const response = await fetchFn(`${baseUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: config.anonKey || serviceKey,
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      throw new EdgeHttpError(502, "SUPABASE_AUTH_ERROR");
    }

    const user = (await response.json()) as AuthUserPayload;
    if (typeof user?.id !== "string" || !user.id.trim()) {
      throw new EdgeHttpError(401, "UNAUTHORIZED");
    }
    const userId = user.id.trim();

    const tickets = await restRequest<TicketSummaryRow[]>(
      `tickets?user_id=eq.${encodeURIComponent(userId)}&ticket_status=eq.VALID&select=id,ticket_tier,is_adult_18_plus,age_tier,parental_consent_ok&order=linked_at.desc&limit=1`,
    );
    const activeTicket = tickets[0];

    const isAdult = activeTicket
      ? Boolean(activeTicket.is_adult_18_plus && activeTicket.age_tier === "18_PLUS_VERIFIED")
      : Boolean(user.app_metadata?.is_adult_18_plus === true && user.app_metadata?.age_tier === "18_PLUS_VERIFIED");

    const ticketId = activeTicket?.id ?? (typeof user.app_metadata?.ticket_id === "string" ? user.app_metadata.ticket_id : null);

    return {
      userId,
      appRole: sanitizeAppRole(user.app_metadata?.app_role),
      isAdult18Plus: isAdult,
      ageTier: isAdult ? "18_PLUS_VERIFIED" : "MINOR_OR_UNVERIFIED",
      ticketId,
    };
  };

  const getLeaderboards = async (params: {
    viewer: ViewerIdentityContext;
    query: LeaderboardsQuery;
    runtime?: RanksRuntimeOverrides;
  }): Promise<LeaderboardsResponse> => {
    const [rawSnapshots, rawFinishers] = await Promise.all([
      restRequest<RawSnapshotRow[]>("leaderboard_snapshots?select=*"),
      restRequest<RawMapFinisherRow[]>("map_first_100_finishers?select=*&order=rank.asc"),
    ]);

    const snapshots = mapSnapshotRows(rawSnapshots);
    const mapExplorers = rawFinishers.map(mapExplorerRow);

    return buildLeaderboardsResponse({
      viewer: params.viewer,
      query: params.query,
      snapshots,
      mapExplorers,
      isOfflineSandbox: false,
      now: (params.runtime?.now ?? nowFn)(),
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
    const env = runtime?.env ?? config.env;
    const ytFetch = runtime?.fetchImpl ?? fetchFn;
    const verifiedAccountType = assertCreatorAccountEligible(input.platform, input.account_type);

    if (!viewer.ticketId) {
      throw new EdgeHttpError(403, "TICKET_LINK_REQUIRED", "Valid linked festival ticket is required");
    }

    const dbAccountPlatform = toDbAccountPlatform(input.platform);
    const existingAccounts = await restRequest<RawExternalAccountRow[]>(
      `creator_external_accounts?platform=eq.${encodeURIComponent(dbAccountPlatform)}&external_handle=eq.${encodeURIComponent(input.handle)}&select=*&limit=1`,
    );
    const existingAccount = existingAccounts[0];
    if (existingAccount && existingAccount.user_id !== viewer.userId) {
      throw new EdgeHttpError(409, "HANDLE_ALREADY_BOUND", "Handle is already bound 1:1 to another festival ticket");
    }

    const ytInfo =
      input.platform === "youtube"
        ? await fetchYouTubeChannelMetadata({ handle: input.handle, env, fetchImpl: ytFetch })
        : null;

    const basePoll = computeNextPollMeta({
      rank: existingAccount ? 25 : 420,
      createdAtIso: input.published_at ?? nowIso,
      now,
    });

    const externalUserId = ytInfo?.live
      ? ytInfo.channelId
      : (existingAccount?.external_user_id ?? existingAccount?.external_channel_id ?? `${dbAccountPlatform}:${input.handle.slice(1)}`);

    const accountUpsertBody = {
      organizer_tenant_id: ORGANIZER_TENANT_ID,
      user_id: viewer.userId,
      ticket_id: viewer.ticketId,
      platform: dbAccountPlatform,
      external_user_id: externalUserId,
      external_handle: input.handle,
      account_type: toDbAccountType(verifiedAccountType),
      verification_method: ytInfo?.live ? "oauth" : "seeded_demo",
      verification_status: "VERIFIED" as const,
      is_creator_pro_eligible: true,
      followers_count: ytInfo?.live ? ytInfo.subscribers : (existingAccount?.followers_count ?? 0),
      polling_tier: basePoll.poll_tier.toLowerCase() as "hot" | "warm" | "cold",
      last_synced_at: nowIso,
      next_poll_at: basePoll.nextPollIso,
    };

    const upsertedAccounts = await restRequest<RawExternalAccountRow[]>(
      "creator_external_accounts?on_conflict=user_id,platform",
      {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=representation",
        body: accountUpsertBody,
      },
    );
    const accountRecord = mapExternalAccountRow(
      upsertedAccounts[0] ?? {
        id: existingAccount?.id ?? `cea-${viewer.userId.slice(0, 8)}`,
        ...accountUpsertBody,
      },
      input.platform,
      viewer.ticketId,
      basePoll,
      verifiedAccountType,
      nowIso,
    );

    if (!hasClipSubmissionFields(input)) {
      return {
        ok: true,
        synced: true,
        sync_scope: "account",
        sync_mode: "supabase",
        platform: input.platform,
        handle: input.handle,
        account: accountRecord,
        fraud_status: "VERIFIED",
        poll_tier: accountRecord.poll_tier,
        polling_tier: accountRecord.poll_tier.toLowerCase() as "hot" | "warm" | "cold",
        poll_interval_minutes: accountRecord.poll_interval_minutes,
        requires_creator_pro_guide: false,
        anti_fraud: buildAccountOnlyAntiFraudReport(input, env),
        snapshot: null,
        review_record: null,
        leaderboard_ranks: null,
        milestone_notification: null,
        synced_at: nowIso,
      };
    }

    const [profiles, linkedVideos, existingSnapshots] = await Promise.all([
      restRequest<Array<{ display_name?: string; initials?: string; avatar_color?: string }>>(
        `profiles?user_id=eq.${encodeURIComponent(viewer.userId)}&select=display_name,initials,avatar_color&limit=1`,
      ),
      input.video_id
        ? restRequest<LinkedVideoSource[]>(`videos?id=eq.${encodeURIComponent(input.video_id)}&select=*&limit=1`)
        : Promise.resolve([]),
      restRequest<RawSnapshotRow[]>("leaderboard_snapshots?select=*"),
    ]);

    const linkedVideo = linkedVideos[0] ?? null;
    const profile = profiles[0];
    const mappedExisting = mapSnapshotRows(existingSnapshots);
    const prepared = prepareAndEvaluateClipSync({
      viewerUserId: viewer.userId,
      viewerIsAdult18Plus: viewer.isAdult18Plus,
      input,
      linkedVideo,
      ytInfo,
      existingSnapshots: mappedExisting,
      env,
    });

    const safeViews = prepared.resolvedViews ?? 0;
    const safeLikes = prepared.resolvedLikes ?? 0;
    const dbSnapPlatform = toDbSnapshotPlatform(input.platform);
    const createdEpochSec = Math.max(0, Math.floor(Date.parse(prepared.resolvedPublishedAt) / 1000));
    const entryKey = `${viewer.userId}:${prepared.externalClipId}`;
    const creatorDisplayName = profile?.display_name ?? input.handle.slice(1);
    const creatorInitials = profile?.initials ?? input.handle.slice(1, 3).toUpperCase();
    const avatarColor = profile?.avatar_color ?? "brand.orchidStart";
    const thumbUrl = input.thumbnail_url ?? `https://cdn.stagebuddy.ro/thumbs/${prepared.externalClipId}.jpg`;
    const isAlcohol = input.is_18_plus_alcohol ?? false;
    const pollTierLower = basePoll.poll_tier.toLowerCase() as "hot" | "warm" | "cold";

    const snapshotRows = (["views", "likes"] as const).flatMap((metricKind) =>
      (["today", "week", "all"] as const).map((timeWindow) => {
        const metricValue = metricKind === "views" ? safeViews : safeLikes;
        return {
          organizer_tenant_id: ORGANIZER_TENANT_ID,
          board_id: `${dbSnapPlatform}_${metricKind}`,
          platform: dbSnapPlatform,
          metric_kind: metricKind,
          time_window: timeWindow,
          entry_key: entryKey,
          user_id: viewer.userId,
          video_id: input.video_id ?? null,
          external_clip_id: prepared.externalClipId,
          creator_handle: input.handle,
          creator_display_name: creatorDisplayName,
          creator_initials: creatorInitials,
          avatar_color: avatarColor,
          thumbnail_url: thumbUrl,
          rank_position: 1,
          metric_value: metricValue,
          created_epoch_sec: createdEpochSec,
          score_ieee754: computeLeaderboardScore(metricValue, prepared.resolvedPublishedAt),
          polling_tier: pollTierLower,
          is_sponsored: prepared.isSponsored,
          is_alcohol_content: isAlcohol,
          is_age_restricted_18_plus: isAlcohol,
          fraud_status: prepared.antiFraud.status,
          snapshot_at: nowIso,
        };
      }),
    );

    const upsertedSnapshots = await restRequest<RawSnapshotRow[]>(
      "leaderboard_snapshots?on_conflict=board_id,time_window,entry_key",
      {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=representation",
        body: snapshotRows,
      },
    );
    const savedSnapRows =
      upsertedSnapshots.length > 0
        ? mapSnapshotRows(upsertedSnapshots)
        : [
            {
              id: `lb-${input.platform}-${prepared.externalClipId}`,
              user_id: viewer.userId,
              video_id: input.video_id ?? null,
              external_video_id: prepared.externalClipId,
              platform: input.platform,
              handle: input.handle,
              display_name: creatorDisplayName,
              initials: creatorInitials,
              avatar_color: avatarColor,
              thumbnail_url: thumbUrl,
              caption: prepared.resolvedCaption,
              hashtags: prepared.resolvedHashtags,
              stage_label: input.stage_label ?? "Main Stage",
              is_sponsored: prepared.isSponsored,
              campaign_id: input.campaign_id ?? linkedVideo?.campaign_id ?? null,
              is_18_plus_alcohol: isAlcohol,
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
            },
          ];
    const savedSnap = savedSnapRows[0];

    let reviewRecord: ClipFraudReviewRecord | null = null;
    if (prepared.antiFraud.status === "QUARANTINED_REVIEW") {
      const ratio =
        prepared.resolvedViews !== null && prepared.resolvedViews > 0 && prepared.resolvedLikes !== null
          ? Number((prepared.resolvedLikes / prepared.resolvedViews).toFixed(6))
          : null;
      const reviewInsertBody = {
        organizer_tenant_id: ORGANIZER_TENANT_ID,
        snapshot_id: savedSnap.id,
        video_id: input.video_id ?? null,
        user_id: viewer.userId,
        ticket_id: viewer.ticketId,
        platform: dbSnapPlatform,
        external_clip_id: prepared.externalClipId,
        review_status: "QUARANTINED_REVIEW" as const,
        failed_layers: [...prepared.antiFraud.failed_layers],
        ticket_bound_ok: prepared.antiFraud.layers.ticket_ownership.passed,
        time_window_ok: prepared.antiFraud.layers.festival_window.passed,
        hashtag_attribution_ok: prepared.antiFraud.layers.caption_hashtag.passed,
        export_lineage_ok: prepared.antiFraud.layers.export_lineage.passed,
        anomaly_check_ok: prepared.antiFraud.layers.anomaly_check.passed,
        tmk_pdqf_hash: prepared.resolvedTmkHash,
        pdq_thumbnail_hash: prepared.resolvedPdqThumb,
        views_snapshot: safeViews,
        likes_snapshot: safeLikes,
        likes_views_ratio: ratio,
        z_score: input.z_score ?? null,
      };
      const insertedReviews = await restRequest<Array<{ id: string }>>("clip_fraud_reviews", {
        method: "POST",
        prefer: "return=representation",
        body: reviewInsertBody,
      });
      reviewRecord = {
        id: insertedReviews[0]?.id ?? `frv-${savedSnap.id}`,
        user_id: viewer.userId,
        snapshot_id: savedSnap.id,
        platform: input.platform,
        handle: input.handle,
        external_video_id: prepared.externalClipId,
        status: "QUARANTINED_REVIEW",
        failed_layers: [...prepared.antiFraud.failed_layers],
        reasons: prepared.antiFraud.failed_layers.map((layer) => prepared.antiFraud.layers[layer].code),
        likes_count: prepared.resolvedLikes,
        views_count: prepared.resolvedViews,
        like_view_ratio: ratio,
        z_score: input.z_score ?? null,
        tmk_pdqf_hash: prepared.resolvedTmkHash,
        created_at: nowIso,
      };
    }

    const mergedSnapshots = [...mappedExisting.filter((s) => s.id !== savedSnap.id), savedSnap];
    let ranks: { today: number | null; week: number | null; all: number | null } | null = null;
    let milestoneNotification: MilestoneNotificationPayload | null = null;

    if (prepared.antiFraud.status === "VERIFIED") {
      const rankFor = (wk: "today" | "week" | "all"): number | null => {
        const list = rankVerifiedVideoBoard({
          snapshots: mergedSnapshots,
          platform: input.platform as VideoPlatformId,
          windowKey: wk,
          metricKey: "views",
          viewer,
          now,
        });
        return list.find((item) => item.id === savedSnap.id)?.rank ?? null;
      };
      ranks = { today: rankFor("today"), week: rankFor("week"), all: rankFor("all") };

      const bestRank = [ranks.today, ranks.week, ranks.all]
        .filter((r): r is number => r !== null)
        .sort((a, b) => a - b)[0];

      if (bestRank !== undefined && bestRank <= 3) {
        milestoneNotification = buildTop3MilestoneNotification({
          id: `notif-lb-${savedSnap.id}`,
          userId: viewer.userId,
          rank: bestRank,
          platform: input.platform,
          nowIso,
        });
        await restRequest("notifications", {
          method: "POST",
          prefer: "return=minimal",
          body: {
            user_id: viewer.userId,
            category: "leaderboard",
            title_i18n: milestoneNotification.title_i18n,
            body_i18n: milestoneNotification.body_i18n,
            icon_type: "trophy",
            accent_token: "accent.gold",
            deep_link_path: "/(tabs)/ranks",
            required_tier: 4,
            is_read: false,
          },
          allowEmpty: true,
        });
      }
    }

    const bestRankNum = ranks?.today ?? ranks?.week ?? ranks?.all ?? null;
    const snapPoll = classifyPollTier({ rank: bestRankNum, createdAtIso: prepared.resolvedPublishedAt, now });

    const projected = buildLeaderboardsResponse({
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
      snapshots: mergedSnapshots,
      mapExplorers: [],
      isOfflineSandbox: false,
      now,
    });

    const snapshotDto =
      projected.items.find((item) => item.id === savedSnap.id) ??
      projected.quarantined_entries.find((item) => item.id === savedSnap.id) ??
      null;

    return {
      ok: true,
      synced: true,
      sync_scope: "clip",
      sync_mode: "supabase",
      platform: input.platform,
      handle: input.handle,
      account: accountRecord,
      fraud_status: prepared.antiFraud.status,
      poll_tier: snapPoll.poll_tier,
      polling_tier: snapPoll.poll_tier.toLowerCase() as "hot" | "warm" | "cold",
      poll_interval_minutes: snapPoll.poll_interval_minutes,
      requires_creator_pro_guide: false,
      anti_fraud: prepared.antiFraud,
      snapshot: snapshotDto,
      review_record: reviewRecord,
      leaderboard_ranks: ranks,
      milestone_notification: milestoneNotification,
      synced_at: nowIso,
    };
  };

  return {
    mode: "supabase",
    resolveViewer,
    getLeaderboards,
    syncCreator,
  };
}
