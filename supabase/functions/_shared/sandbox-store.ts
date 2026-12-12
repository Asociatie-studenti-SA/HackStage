/**
 * Deterministic in-memory sandbox store implementing BackendAdapter when
 * SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are unset.
 */

import {
  DEFAULT_SANDBOX_USER_ID,
  ORGANIZER_TENANT_ID,
  createSandboxSeedData,
  type VideoCommentRow,
} from "./sandbox-seed.ts";
import {
  EdgeHttpError,
  type AppRole,
  type AuthContext,
  type BackendAdapter,
  type DeleteAccountResponse,
  type EngageAction,
  type EngageResponse,
  type FeedCursor,
  type FeedResponse,
  type FeedVideo,
  type FollowAction,
  type FollowResponse,
  type LinkTicketResponse,
  type MarkNotificationsReadResponse,
  type NotificationRow,
  type ProfileRow,
  type TemplateFilter,
  type TemplatesResponse,
  type TicketRow,
  type UserSettings,
  type UserSettingsPatch,
  type UserSettingsResponse,
  type VideoRow,
} from "./types.ts";
import {
  ADULT_AGE,
  PARENTAL_CONSENT_AGE,
  computeAgeYears,
  deriveVideoIsPublic,
  encodeFeedCursor,
  hasValidParentalConsentToken,
  sanitizeAppRole,
} from "./validation.ts";

export interface SandboxStoreOptions {
  now?: () => Date;
  defaultUserId?: string;
  requireAuth?: boolean;
}

export interface SandboxStore extends BackendAdapter {
  createUser(params: {
    userId: string;
    displayName: string;
    handle: string;
    initials?: string;
    avatarColor?: string;
    appRole?: AppRole;
    settings?: Partial<UserSettings>;
  }): ProfileRow;
  createVideo(params: {
    id: string;
    user_id: string;
    template_id?: string | null;
    trend_id?: string;
    r2_mp4_url?: string;
    caption?: string;
    hashtags?: string[];
    status?: VideoRow["status"];
    pr_safety_flag?: boolean;
    created_at?: string;
  }): VideoRow;
  publishVideo(userId: string, videoId: string): VideoRow;
  getVideoById(videoId: string): VideoRow | null;
  getUserSettings(userId: string): UserSettings | null;
  getUserNotifications(userId: string): NotificationRow[];
  getTicketByCode(ticketCode: string): TicketRow | null;
  getProfile(userId: string): ProfileRow | null;
  listComments(videoId: string): VideoCommentRow[];
  isFollowing(followerId: string, targetUserId: string): boolean;
  isAccountDeleted(userId: string): boolean;
}

function decodeJwtPayloadUnsafe(token: string): Record<string, unknown> | null {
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

function initialsFromName(displayName: string): string {
  const words = displayName.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return (words[0] ?? "SB").slice(0, 2).toUpperCase();
}

export function createSandboxStore(options: SandboxStoreOptions = {}): SandboxStore {
  const nowFn = options.now ?? (() => new Date());
  const defaultUserId = options.defaultUserId ?? DEFAULT_SANDBOX_USER_ID;
  const requireAuth = options.requireAuth ?? false;

  const seed = createSandboxSeedData();
  const roles = seed.roles;
  const profiles = seed.profiles;
  const settingsMap = seed.settings;
  const notifications = seed.notifications;
  const tickets = seed.tickets;
  const templates = seed.templates;
  const playbooks = seed.playbooks;
  const videos = seed.videos;
  const likes = seed.likes;
  const comments = seed.comments;
  const saves = seed.saves;
  const follows = seed.follows;
  const deletedUsers = new Set<string>();
  let seqCounter = 1;

  const nextId = (prefix: string): string => {
    const id = `${prefix}-${String(seqCounter).padStart(4, "0")}`;
    seqCounter += 1;
    return id;
  };

  const getActiveValidTicketForUser = (userId: string): TicketRow | null => {
    const matches = tickets
      .filter((t) => t.user_id === userId && t.ticket_status === "VALID")
      .sort((a, b) => (b.linked_at ?? "").localeCompare(a.linked_at ?? ""));
    return matches[0] ?? null;
  };

  const ensureUserRecords = (userId: string): UserSettings => {
    const existingSettings = settingsMap.get(userId);
    if (existingSettings) {
      return existingSettings;
    }
    const nowIso = nowFn().toISOString();
    if (!profiles.has(userId)) {
      const compact = userId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 12) || "guest";
      profiles.set(userId, {
        user_id: userId,
        display_name: "Festivalier",
        handle: `user_${compact}`,
        avatar_url: null,
        initials: "FE",
        avatar_color: "brand.orchidStart",
        updated_at: nowIso,
      });
    }
    const defaults: UserSettings = {
      user_id: userId,
      notif_stages_concerts: true,
      notif_brand_collabs: true,
      notif_food_offers: false,
      locale: "ro",
      share_location_on_map: false,
      is_public_account: false,
      theme_mode: "light_plum",
      expo_push_token: null,
      updated_at: nowIso,
    };
    settingsMap.set(userId, defaults);
    return defaults;
  };

  const syncVideoEngagementCounters = (video: VideoRow): void => {
    video.likes_count = likes.filter((entry) => entry.video_id === video.id).length;
    video.comments_count = comments.filter((entry) => entry.video_id === video.id).length;
    video.saves_count = saves.filter((entry) => entry.video_id === video.id).length;
  };

  const isVideoVisibleToViewer = (video: VideoRow, viewerId: string | null): boolean => {
    if (viewerId !== null && video.user_id === viewerId) {
      return true;
    }
    if (!video.is_public || video.status !== "READY" || video.pr_safety_flag) {
      return false;
    }
    const ownerSettings = settingsMap.get(video.user_id);
    const ownerTicket = getActiveValidTicketForUser(video.user_id);
    return deriveVideoIsPublic({
      isPublicAccount: ownerSettings?.is_public_account ?? false,
      parentalConsentOk: ownerTicket?.parental_consent_ok ?? false,
      status: video.status,
      prSafetyFlag: video.pr_safety_flag,
    });
  };

  const resolveAuth = async (request: Request, authOpts: { required: boolean }): Promise<AuthContext | null> => {
    const headerUserId = request.headers.get("x-user-id")?.trim();
    if (headerUserId) {
      if (headerUserId.toLowerCase() === "anon" || headerUserId.toLowerCase() === "anonymous") {
        if (authOpts.required) {
          throw new EdgeHttpError(401, "UNAUTHORIZED");
        }
        return null;
      }
      if (deletedUsers.has(headerUserId)) {
        throw new EdgeHttpError(401, "ACCOUNT_DELETED");
      }
      return {
        userId: headerUserId,
        appRole: roles.get(headerUserId) ?? "attendee",
      };
    }

    const authHeader = request.headers.get("authorization");
    if (authHeader !== null) {
      const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
      if (!match) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      const token = match[1].trim();
      const lower = token.toLowerCase();
      if (!token || lower === "invalid" || lower === "expired" || lower === "bad-token") {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      if (lower === "anon" || lower === "anonymous") {
        if (authOpts.required) {
          throw new EdgeHttpError(401, "UNAUTHORIZED");
        }
        return null;
      }
      if (token.startsWith("user:") || token.startsWith("sandbox:")) {
        const uid = token.slice(token.indexOf(":") + 1).trim();
        if (!uid || deletedUsers.has(uid)) {
          throw new EdgeHttpError(401, deletedUsers.has(uid) ? "ACCOUNT_DELETED" : "UNAUTHORIZED");
        }
        return { userId: uid, appRole: roles.get(uid) ?? "attendee" };
      }

      const payload = decodeJwtPayloadUnsafe(token);
      if (payload) {
        if (typeof payload.exp === "number" && payload.exp * 1000 < nowFn().getTime()) {
          throw new EdgeHttpError(401, "TOKEN_EXPIRED");
        }
        const sub =
          typeof payload.sub === "string" && payload.sub.trim()
            ? payload.sub.trim()
            : typeof payload.user_id === "string" && payload.user_id.trim()
              ? payload.user_id.trim()
              : null;
        if (!sub) {
          if (payload.role === "anon") {
            if (authOpts.required) {
              throw new EdgeHttpError(401, "UNAUTHORIZED");
            }
            return null;
          }
          throw new EdgeHttpError(401, "UNAUTHORIZED");
        }
        if (deletedUsers.has(sub)) {
          throw new EdgeHttpError(401, "ACCOUNT_DELETED");
        }
        const appMeta = payload.app_metadata as { app_role?: unknown } | undefined;
        return {
          userId: sub,
          appRole: sanitizeAppRole(appMeta?.app_role ?? roles.get(sub)),
        };
      }

      if (profiles.has(token) && !deletedUsers.has(token)) {
        return { userId: token, appRole: roles.get(token) ?? "attendee" };
      }
      throw new EdgeHttpError(401, "UNAUTHORIZED");
    }

    if (requireAuth) {
      if (authOpts.required) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      return null;
    }

    if (deletedUsers.has(defaultUserId)) {
      if (authOpts.required) {
        throw new EdgeHttpError(401, "ACCOUNT_DELETED");
      }
      return null;
    }

    return {
      userId: defaultUserId,
      appRole: roles.get(defaultUserId) ?? "attendee",
    };
  };

  const getFeed = async (params: {
    viewerId: string | null;
    cursor: FeedCursor | null;
    limit: number;
  }): Promise<FeedResponse> => {
    const publicVideos = videos
      .filter((video) => {
        if (!video.is_public || video.status !== "READY" || video.pr_safety_flag) {
          return false;
        }
        const ownerSettings = settingsMap.get(video.user_id);
        const ownerTicket = getActiveValidTicketForUser(video.user_id);
        return deriveVideoIsPublic({
          isPublicAccount: ownerSettings?.is_public_account ?? false,
          parentalConsentOk: ownerTicket?.parental_consent_ok ?? false,
          status: video.status,
          prSafetyFlag: video.pr_safety_flag,
        });
      })
      .sort((a, b) => {
        const cmp = b.created_at.localeCompare(a.created_at);
        return cmp !== 0 ? cmp : b.id.localeCompare(a.id);
      });

    const filtered = params.cursor
      ? publicVideos.filter(
          (video) =>
            video.created_at < params.cursor!.created_at ||
            (video.created_at === params.cursor!.created_at && video.id < params.cursor!.id),
        )
      : publicVideos;

    const hasMore = filtered.length > params.limit;
    const pageRows = filtered.slice(0, params.limit);

    const items: FeedVideo[] = pageRows.map((video) => {
      const profile = profiles.get(video.user_id);
      return {
        id: video.id,
        user_id: video.user_id,
        author_handle: profile?.handle ?? "festivalier",
        author_initials: profile?.initials ?? "SB",
        author_avatar_color: profile?.avatar_color ?? "brand.orchidStart",
        template_id: video.template_id,
        trend_id: video.trend_id,
        r2_mp4_url: video.r2_mp4_url,
        caption: video.caption,
        hashtags: [...video.hashtags],
        audio_label: video.audio_label,
        audio_tier: video.audio_tier,
        likes_count: video.likes_count,
        comments_count: video.comments_count,
        saves_count: video.saves_count,
        shares_count: video.shares_count,
        views_count: video.views_count,
        viewer_liked:
          params.viewerId !== null &&
          likes.some((entry) => entry.video_id === video.id && entry.user_id === params.viewerId),
        viewer_saved:
          params.viewerId !== null &&
          saves.some((entry) => entry.video_id === video.id && entry.user_id === params.viewerId),
        viewer_following:
          params.viewerId !== null &&
          follows.some((entry) => entry.follower_id === params.viewerId && entry.target_user_id === video.user_id),
        is_public: video.is_public,
        artist_pool_opt_in: video.artist_pool_opt_in,
        usability_score: video.usability_score,
        pr_safety_flag: video.pr_safety_flag,
        swipe_status: video.swipe_status,
        created_at: video.created_at,
      };
    });

    const last = pageRows[pageRows.length - 1];
    return {
      items,
      next_cursor: hasMore && last ? encodeFeedCursor({ created_at: last.created_at, id: last.id }) : null,
    };
  };

  const getTemplates = async (params: { category: TemplateFilter }): Promise<TemplatesResponse> => {
    const items = templates
      .filter((tpl) => tpl.is_active && (params.category === "toate" || tpl.category === params.category))
      .sort((a, b) => a.trend_rank - b.trend_rank)
      .map((tpl) => ({ ...tpl, title_i18n: { ...tpl.title_i18n }, theme_i18n: { ...tpl.theme_i18n } }));

    const latestPlaybook = [...playbooks].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    return {
      items,
      playbook_version: latestPlaybook?.playbook_version ?? "2026-07-09T06:00Z",
    };
  };

  const engageVideo = async (params: {
    viewerId: string;
    videoId: string;
    action: EngageAction;
    commentText?: string;
  }): Promise<EngageResponse> => {
    const video = videos.find((entry) => entry.id === params.videoId);
    if (!video || !isVideoVisibleToViewer(video, params.viewerId)) {
      throw new EdgeHttpError(404, "VIDEO_NOT_FOUND");
    }

    switch (params.action) {
      case "like": {
        if (!likes.some((entry) => entry.video_id === video.id && entry.user_id === params.viewerId)) {
          likes.push({ video_id: video.id, user_id: params.viewerId });
        }
        break;
      }
      case "unlike": {
        const index = likes.findIndex((entry) => entry.video_id === video.id && entry.user_id === params.viewerId);
        if (index !== -1) {
          likes.splice(index, 1);
        }
        break;
      }
      case "save": {
        if (!saves.some((entry) => entry.video_id === video.id && entry.user_id === params.viewerId)) {
          saves.push({ video_id: video.id, user_id: params.viewerId });
        }
        break;
      }
      case "unsave": {
        const index = saves.findIndex((entry) => entry.video_id === video.id && entry.user_id === params.viewerId);
        if (index !== -1) {
          saves.splice(index, 1);
        }
        break;
      }
      case "comment": {
        comments.push({
          id: nextId("cmt"),
          video_id: video.id,
          user_id: params.viewerId,
          body: params.commentText ?? "",
          created_at: nowFn().toISOString(),
        });
        break;
      }
      case "share": {
        video.shares_count += 1;
        break;
      }
    }

    syncVideoEngagementCounters(video);

    return {
      video_id: video.id,
      likes_count: video.likes_count,
      comments_count: video.comments_count,
      saves_count: video.saves_count,
      shares_count: video.shares_count,
      viewer_liked: likes.some((entry) => entry.video_id === video.id && entry.user_id === params.viewerId),
      viewer_saved: saves.some((entry) => entry.video_id === video.id && entry.user_id === params.viewerId),
    };
  };

  const followUser = async (params: {
    viewerId: string;
    targetUserId: string;
    action: FollowAction;
  }): Promise<FollowResponse> => {
    if (params.targetUserId === params.viewerId) {
      throw new EdgeHttpError(400, "CANNOT_FOLLOW_SELF");
    }
    if (!profiles.has(params.targetUserId) || deletedUsers.has(params.targetUserId)) {
      throw new EdgeHttpError(404, "USER_NOT_FOUND");
    }

    const index = follows.findIndex(
      (entry) => entry.follower_id === params.viewerId && entry.target_user_id === params.targetUserId,
    );

    if (params.action === "follow") {
      if (index === -1) {
        follows.push({ follower_id: params.viewerId, target_user_id: params.targetUserId });
      }
      return { target_user_id: params.targetUserId, following: true };
    }

    if (index !== -1) {
      follows.splice(index, 1);
    }
    return { target_user_id: params.targetUserId, following: false };
  };

  const updateUserSettings = async (params: {
    viewerId: string;
    patch: UserSettingsPatch;
  }): Promise<UserSettingsResponse> => {
    const current = ensureUserRecords(params.viewerId);
    const updated: UserSettings = {
      ...current,
      ...params.patch,
      user_id: params.viewerId,
      updated_at: nowFn().toISOString(),
    };
    settingsMap.set(params.viewerId, updated);

    if (!updated.is_public_account) {
      for (const video of videos) {
        if (video.user_id === params.viewerId && video.is_public) {
          video.is_public = false;
        }
      }
    }

    return { settings: { ...updated } };
  };

  const markNotificationsRead = async (params: {
    viewerId: string;
    all: boolean;
    notificationIds?: readonly string[];
  }): Promise<MarkNotificationsReadResponse> => {
    const idSet = params.notificationIds ? new Set(params.notificationIds) : null;
    let updatedCount = 0;

    for (const item of notifications) {
      if (item.user_id !== params.viewerId || item.is_read) {
        continue;
      }
      if (params.all || (idSet !== null && idSet.has(item.id))) {
        item.is_read = true;
        updatedCount += 1;
      }
    }

    return { updated_count: updatedCount };
  };

  const deleteAccount = async (params: { viewerId: string }): Promise<DeleteAccountResponse> => {
    const deletedAt = nowFn().toISOString();
    deletedUsers.add(params.viewerId);

    for (const ticket of tickets) {
      if (ticket.user_id === params.viewerId) {
        ticket.user_id = null;
        ticket.dob = null;
        ticket.is_adult_18_plus = false;
        ticket.age_tier = "MINOR_OR_UNVERIFIED";
        ticket.parental_consent_ok = false;
        ticket.linked_at = null;
      }
    }

    const removedVideoIds = new Set(
      videos.filter((video) => video.user_id === params.viewerId).map((video) => video.id),
    );
    for (let i = videos.length - 1; i >= 0; i -= 1) {
      if (videos[i].user_id === params.viewerId) {
        videos.splice(i, 1);
      }
    }

    const pruneArray = <T extends { video_id: string; user_id: string }>(list: T[]): void => {
      for (let i = list.length - 1; i >= 0; i -= 1) {
        if (list[i].user_id === params.viewerId || removedVideoIds.has(list[i].video_id)) {
          list.splice(i, 1);
        }
      }
    };
    pruneArray(likes);
    pruneArray(comments);
    pruneArray(saves);

    for (const remainingVideo of videos) {
      syncVideoEngagementCounters(remainingVideo);
    }

    for (let i = follows.length - 1; i >= 0; i -= 1) {
      if (follows[i].follower_id === params.viewerId || follows[i].target_user_id === params.viewerId) {
        follows.splice(i, 1);
      }
    }

    for (let i = notifications.length - 1; i >= 0; i -= 1) {
      if (notifications[i].user_id === params.viewerId) {
        notifications.splice(i, 1);
      }
    }

    settingsMap.delete(params.viewerId);
    profiles.delete(params.viewerId);
    roles.delete(params.viewerId);

    return { deleted: true, deleted_at: deletedAt };
  };

  const linkTicket = async (params: {
    viewerId: string;
    appRole: AppRole;
    ticketCode: string;
    dob: string;
    parentalConsentToken?: string;
    referenceDate?: Date;
  }): Promise<LinkTicketResponse> => {
    const normalizedCode = params.ticketCode.trim().toUpperCase();
    const ticket = tickets.find((entry) => entry.ticket_code.toUpperCase() === normalizedCode);
    if (!ticket) {
      throw new EdgeHttpError(404, "TICKET_NOT_FOUND");
    }

    if (ticket.ticket_status !== "VALID" || (ticket.user_id !== null && ticket.user_id !== params.viewerId)) {
      throw new EdgeHttpError(409, "TICKET_NOT_VALID");
    }

    const refDate = params.referenceDate ?? nowFn();
    const age = computeAgeYears(params.dob, refDate);
    if (age === null) {
      throw new EdgeHttpError(400, "INVALID_DOB");
    }

    const consentValid = hasValidParentalConsentToken(params.parentalConsentToken);
    if (age < PARENTAL_CONSENT_AGE && !consentValid) {
      throw new EdgeHttpError(403, "PARENTAL_CONSENT_REQUIRED");
    }

    const isAdult = age >= ADULT_AGE;
    const ageTier = isAdult ? "18_PLUS_VERIFIED" : "MINOR_OR_UNVERIFIED";
    const parentalConsentOk = age >= PARENTAL_CONSENT_AGE || consentValid;

    ticket.user_id = params.viewerId;
    ticket.dob = params.dob;
    ticket.is_adult_18_plus = isAdult;
    ticket.age_tier = ageTier;
    ticket.parental_consent_ok = parentalConsentOk;
    ticket.linked_at = nowFn().toISOString();

    return {
      linked: true,
      claims: {
        ticket_id: ticket.id,
        ticket_tier: ticket.ticket_tier,
        is_adult_18_plus: isAdult,
        age_tier: ageTier,
        parental_consent_ok: parentalConsentOk,
        app_role: sanitizeAppRole(roles.get(params.viewerId) ?? params.appRole),
      },
    };
  };

  return {
    mode: "sandbox",
    resolveAuth,
    getFeed,
    getTemplates,
    engageVideo,
    followUser,
    updateUserSettings,
    markNotificationsRead,
    deleteAccount,
    linkTicket,
    createUser(input) {
      deletedUsers.delete(input.userId);
      const nowIso = nowFn().toISOString();
      roles.set(input.userId, input.appRole ?? "attendee");
      const profile: ProfileRow = {
        user_id: input.userId,
        display_name: input.displayName,
        handle: input.handle,
        avatar_url: null,
        initials: input.initials ?? initialsFromName(input.displayName),
        avatar_color: input.avatarColor ?? "brand.orchidStart",
        updated_at: nowIso,
      };
      profiles.set(input.userId, profile);
      const userSettings: UserSettings = {
        user_id: input.userId,
        notif_stages_concerts: true,
        notif_brand_collabs: true,
        notif_food_offers: false,
        locale: "ro",
        share_location_on_map: false,
        is_public_account: false,
        theme_mode: "light_plum",
        expo_push_token: null,
        ...input.settings,
        updated_at: nowIso,
      };
      settingsMap.set(input.userId, userSettings);
      return { ...profile };
    },
    createVideo(input) {
      const row: VideoRow = {
        id: input.id,
        organizer_tenant_id: ORGANIZER_TENANT_ID,
        user_id: input.user_id,
        template_id: input.template_id ?? null,
        performance_id: null,
        matched_isrc: null,
        play_offset_ms: 0,
        audio_tier: "TIER_A_GLOBAL",
        audio_label: "Azteca · Vara pe plajă",
        artist_id: null,
        caption: input.caption ?? "StageBuddy festival clip",
        hashtags: input.hashtags ? [...input.hashtags] : ["#stagebuddy"],
        raw_storage_path: `raw/${input.user_id}/${input.id}.mp4`,
        r2_mp4_url: input.r2_mp4_url ?? `https://cdn.stagebuddy.ro/edited/${input.id}.mp4`,
        likes_count: 0,
        comments_count: 0,
        saves_count: 0,
        shares_count: 0,
        views_count: 0,
        is_public: false,
        status: input.status ?? "READY",
        trend_id: input.trend_id ?? "trend-squad-01",
        usability_score: 85,
        pr_safety_flag: input.pr_safety_flag ?? false,
        perceptual_hash: null,
        sidecar_json: {
          caption: input.caption ?? "StageBuddy festival clip",
          hashtags: input.hashtags ? [...input.hashtags] : ["#stagebuddy"],
          burn_into_video: false,
          disclosure_locked: false,
        },
        artist_pool_opt_in: false,
        swipe_status: "PENDING",
        campaign_id: null,
        created_at: input.created_at ?? nowFn().toISOString(),
      };
      videos.push(row);
      return { ...row };
    },
    publishVideo(userId, videoId) {
      const video = videos.find((entry) => entry.id === videoId && entry.user_id === userId);
      if (!video || video.status !== "READY" || video.pr_safety_flag) {
        throw new EdgeHttpError(404, "VIDEO_NOT_PUBLISHABLE");
      }
      const userSettings = ensureUserRecords(userId);
      const validTicket = getActiveValidTicketForUser(userId);
      video.is_public = deriveVideoIsPublic({
        isPublicAccount: userSettings.is_public_account,
        parentalConsentOk: validTicket?.parental_consent_ok ?? false,
        status: video.status,
        prSafetyFlag: video.pr_safety_flag,
      });
      return { ...video };
    },
    getVideoById(videoId) {
      const found = videos.find((entry) => entry.id === videoId);
      return found ? { ...found } : null;
    },
    getUserSettings(userId) {
      const found = settingsMap.get(userId);
      return found ? { ...found } : null;
    },
    getUserNotifications(userId) {
      return notifications.filter((entry) => entry.user_id === userId).map((entry) => ({ ...entry }));
    },
    getTicketByCode(ticketCode) {
      const normalized = ticketCode.trim().toUpperCase();
      const found = tickets.find((entry) => entry.ticket_code.toUpperCase() === normalized);
      return found ? { ...found } : null;
    },
    getProfile(userId) {
      const found = profiles.get(userId);
      return found ? { ...found } : null;
    },
    listComments(videoId) {
      return comments.filter((entry) => entry.video_id === videoId).map((entry) => ({ ...entry }));
    },
    isFollowing(followerId, targetUserId) {
      return follows.some((entry) => entry.follower_id === followerId && entry.target_user_id === targetUserId);
    },
    isAccountDeleted(userId) {
      return deletedUsers.has(userId);
    },
  };
}

let defaultSandboxStore: SandboxStore | null = null;

export function getDefaultSandboxStore(): SandboxStore {
  if (!defaultSandboxStore) {
    defaultSandboxStore = createSandboxStore();
  }
  return defaultSandboxStore;
}

export function resetDefaultSandboxStore(options?: SandboxStoreOptions): SandboxStore {
  defaultSandboxStore = createSandboxStore(options);
  return defaultSandboxStore;
}
