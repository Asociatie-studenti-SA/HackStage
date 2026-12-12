/**
 * Supabase REST/PostgREST + Auth Admin adapter used when SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY (or SERVICE_ROLE_KEY) are configured.
 */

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
  type ProfileRow,
  type TemplateFilter,
  type TemplatesResponse,
  type TicketRow,
  type UserSettings,
  type UserSettingsPatch,
  type UserSettingsResponse,
  type VideoRow,
  type VideoTemplate,
} from "./types.ts";
import {
  ADULT_AGE,
  PARENTAL_CONSENT_AGE,
  computeAgeYears,
  encodeFeedCursor,
  hasValidParentalConsentToken,
  sanitizeAppRole,
} from "./validation.ts";

export interface SupabaseAdapterConfig {
  supabaseUrl: string;
  serviceRoleKey: string;
  anonKey?: string;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

interface AuthUserPayload {
  id?: unknown;
  app_metadata?: { app_role?: unknown };
}

function decodeJwtClaimsUnsafe(token: string): Record<string, unknown> | null {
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

export function createSupabaseRestAdapter(config: SupabaseAdapterConfig): BackendAdapter {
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

  const resolveAuth = async (request: Request, options: { required: boolean }): Promise<AuthContext | null> => {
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

    return {
      userId: user.id.trim(),
      appRole: sanitizeAppRole(user.app_metadata?.app_role),
    };
  };

  const getFeed = async (params: {
    viewerId: string | null;
    cursor: FeedCursor | null;
    limit: number;
  }): Promise<FeedResponse> => {
    const queryParts = [
      "select=id,user_id,template_id,trend_id,r2_mp4_url,caption,hashtags,audio_label,audio_tier,likes_count,comments_count,saves_count,shares_count,views_count,is_public,artist_pool_opt_in,usability_score,pr_safety_flag,swipe_status,created_at",
      "is_public=eq.true",
      "status=eq.READY",
      "pr_safety_flag=eq.false",
      "order=created_at.desc,id.desc",
      `limit=${params.limit + 1}`,
    ];

    if (params.cursor) {
      const ts = encodeURIComponent(params.cursor.created_at);
      const id = encodeURIComponent(params.cursor.id);
      queryParts.push(`or=(created_at.lt.${ts},and(created_at.eq.${ts},id.lt.${id}))`);
    }

    const rows = await restRequest<VideoRow[]>(`videos?${queryParts.join("&")}`);
    const hasMore = rows.length > params.limit;
    const pageRows = rows.slice(0, params.limit);

    if (pageRows.length === 0) {
      return { items: [], next_cursor: null };
    }

    const userIds = [...new Set(pageRows.map((row) => row.user_id))];
    const videoIds = pageRows.map((row) => row.id);
    const inUserIds = userIds.map(encodeURIComponent).join(",");
    const inVideoIds = videoIds.map(encodeURIComponent).join(",");

    const profilePromise = restRequest<Pick<ProfileRow, "user_id" | "handle" | "initials" | "avatar_color">[]>(
      `profiles?user_id=in.(${inUserIds})&select=user_id,handle,initials,avatar_color`,
    );

    const likesPromise = params.viewerId
      ? restRequest<Array<{ video_id: string }>>(
          `video_likes?user_id=eq.${encodeURIComponent(params.viewerId)}&video_id=in.(${inVideoIds})&select=video_id`,
        )
      : Promise.resolve([]);

    const savesPromise = params.viewerId
      ? restRequest<Array<{ video_id: string }>>(
          `video_saves?user_id=eq.${encodeURIComponent(params.viewerId)}&video_id=in.(${inVideoIds})&select=video_id`,
        )
      : Promise.resolve([]);

    const followsPromise = params.viewerId
      ? restRequest<Array<{ target_user_id: string }>>(
          `user_follows?follower_id=eq.${encodeURIComponent(params.viewerId)}&target_user_id=in.(${inUserIds})&select=target_user_id`,
        )
      : Promise.resolve([]);

    const [profilesList, likesList, savesList, followsList] = await Promise.all([
      profilePromise,
      likesPromise,
      savesPromise,
      followsPromise,
    ]);

    const profileMap = new Map(profilesList.map((profile) => [profile.user_id, profile]));
    const likedSet = new Set(likesList.map((entry) => entry.video_id));
    const savedSet = new Set(savesList.map((entry) => entry.video_id));
    const followedSet = new Set(followsList.map((entry) => entry.target_user_id));

    const items: FeedVideo[] = pageRows.map((video) => {
      const author = profileMap.get(video.user_id);
      return {
        id: video.id,
        user_id: video.user_id,
        author_handle: author?.handle ?? "festivalier",
        author_initials: author?.initials ?? "SB",
        author_avatar_color: author?.avatar_color ?? "brand.orchidStart",
        template_id: video.template_id,
        trend_id: video.trend_id,
        r2_mp4_url: video.r2_mp4_url,
        caption: video.caption,
        hashtags: Array.isArray(video.hashtags) ? video.hashtags : [],
        audio_label: video.audio_label,
        audio_tier: video.audio_tier,
        likes_count: video.likes_count,
        comments_count: video.comments_count,
        saves_count: video.saves_count,
        shares_count: video.shares_count,
        views_count: video.views_count,
        viewer_liked: likedSet.has(video.id),
        viewer_saved: savedSet.has(video.id),
        viewer_following: followedSet.has(video.user_id),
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
    const queryParts = ["select=*", "is_active=eq.true", "order=trend_rank.asc"];
    if (params.category !== "toate") {
      queryParts.push(`category=eq.${encodeURIComponent(params.category)}`);
    }

    const [items, playbooks] = await Promise.all([
      restRequest<VideoTemplate[]>(`video_templates?${queryParts.join("&")}`),
      restRequest<Array<{ playbook_version: string }>>(
        "trend_playbooks?select=playbook_version&order=created_at.desc&limit=1",
      ),
    ]);

    return {
      items,
      playbook_version: playbooks[0]?.playbook_version ?? "2026-07-09T06:00Z",
    };
  };

  const engageVideo = async (params: {
    viewerId: string;
    videoId: string;
    action: EngageAction;
    commentText?: string;
  }): Promise<EngageResponse> => {
    const encodedVideoId = encodeURIComponent(params.videoId);
    const encodedViewerId = encodeURIComponent(params.viewerId);
    const found = await restRequest<
      Pick<
        VideoRow,
        "id" | "user_id" | "is_public" | "status" | "likes_count" | "comments_count" | "saves_count" | "shares_count"
      >[]
    >(
      `videos?id=eq.${encodedVideoId}&select=id,user_id,is_public,status,likes_count,comments_count,saves_count,shares_count&limit=1`,
    );

    const video = found[0];
    if (!video || (!(video.is_public && video.status === "READY") && video.user_id !== params.viewerId)) {
      throw new EdgeHttpError(404, "VIDEO_NOT_FOUND");
    }

    switch (params.action) {
      case "like": {
        await restRequest("video_likes", {
          method: "POST",
          prefer: "resolution=ignore-duplicates,return=minimal",
          body: { video_id: params.videoId, user_id: params.viewerId },
          allowEmpty: true,
        });
        break;
      }
      case "unlike": {
        await restRequest(`video_likes?video_id=eq.${encodedVideoId}&user_id=eq.${encodedViewerId}`, {
          method: "DELETE",
          allowEmpty: true,
        });
        break;
      }
      case "save": {
        await restRequest("video_saves", {
          method: "POST",
          prefer: "resolution=ignore-duplicates,return=minimal",
          body: { video_id: params.videoId, user_id: params.viewerId },
          allowEmpty: true,
        });
        break;
      }
      case "unsave": {
        await restRequest(`video_saves?video_id=eq.${encodedVideoId}&user_id=eq.${encodedViewerId}`, {
          method: "DELETE",
          allowEmpty: true,
        });
        break;
      }
      case "comment": {
        await restRequest("video_comments", {
          method: "POST",
          prefer: "return=minimal",
          body: { video_id: params.videoId, user_id: params.viewerId, body: params.commentText ?? "" },
          allowEmpty: true,
        });
        break;
      }
      case "share": {
        let currentShares = video.shares_count;
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const updated = await restRequest<Array<{ shares_count: number }>>(
            `videos?id=eq.${encodedVideoId}&shares_count=eq.${currentShares}`,
            {
              method: "PATCH",
              prefer: "return=representation",
              body: { shares_count: currentShares + 1 },
            },
          );
          if (updated.length > 0) {
            break;
          }
          const latest = await restRequest<Array<{ shares_count: number }>>(
            `videos?id=eq.${encodedVideoId}&select=shares_count&limit=1`,
          );
          if (!latest[0]) {
            throw new EdgeHttpError(404, "VIDEO_NOT_FOUND");
          }
          currentShares = latest[0].shares_count;
        }
        break;
      }
    }

    const [refreshedVideos, viewerLikes, viewerSaves] = await Promise.all([
      restRequest<Array<Pick<VideoRow, "id" | "likes_count" | "comments_count" | "saves_count" | "shares_count">>>(
        `videos?id=eq.${encodedVideoId}&select=id,likes_count,comments_count,saves_count,shares_count&limit=1`,
      ),
      restRequest<Array<{ video_id: string }>>(
        `video_likes?video_id=eq.${encodedVideoId}&user_id=eq.${encodedViewerId}&select=video_id&limit=1`,
      ),
      restRequest<Array<{ video_id: string }>>(
        `video_saves?video_id=eq.${encodedVideoId}&user_id=eq.${encodedViewerId}&select=video_id&limit=1`,
      ),
    ]);

    const latest = refreshedVideos[0] ?? video;
    return {
      video_id: latest.id,
      likes_count: latest.likes_count,
      comments_count: latest.comments_count,
      saves_count: latest.saves_count,
      shares_count: latest.shares_count,
      viewer_liked: viewerLikes.length > 0,
      viewer_saved: viewerSaves.length > 0,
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

    const encodedTarget = encodeURIComponent(params.targetUserId);
    const profilesFound = await restRequest<Array<{ user_id: string }>>(
      `profiles?user_id=eq.${encodedTarget}&select=user_id&limit=1`,
    );
    if (profilesFound.length === 0) {
      throw new EdgeHttpError(404, "USER_NOT_FOUND");
    }

    if (params.action === "follow") {
      await restRequest("user_follows", {
        method: "POST",
        prefer: "resolution=ignore-duplicates,return=minimal",
        body: { follower_id: params.viewerId, target_user_id: params.targetUserId },
        allowEmpty: true,
      });
      return { target_user_id: params.targetUserId, following: true };
    }

    await restRequest(
      `user_follows?follower_id=eq.${encodeURIComponent(params.viewerId)}&target_user_id=eq.${encodedTarget}`,
      {
        method: "DELETE",
        allowEmpty: true,
      },
    );
    return { target_user_id: params.targetUserId, following: false };
  };

  const updateUserSettings = async (params: {
    viewerId: string;
    patch: UserSettingsPatch;
  }): Promise<UserSettingsResponse> => {
    const encodedUser = encodeURIComponent(params.viewerId);
    const updatedAt = nowFn().toISOString();
    let rows = await restRequest<UserSettings[]>(`user_settings?user_id=eq.${encodedUser}`, {
      method: "PATCH",
      prefer: "return=representation",
      body: { ...params.patch, updated_at: updatedAt },
    });

    if (rows.length === 0) {
      rows = await restRequest<UserSettings[]>("user_settings", {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=representation",
        body: { user_id: params.viewerId, ...params.patch, updated_at: updatedAt },
      });
    }

    const settings = rows[0];
    if (!settings) {
      throw new EdgeHttpError(404, "USER_SETTINGS_NOT_FOUND");
    }

    if (params.patch.is_public_account === false) {
      await restRequest(`videos?user_id=eq.${encodedUser}&is_public=eq.true`, {
        method: "PATCH",
        prefer: "return=minimal",
        body: { is_public: false },
        allowEmpty: true,
      });
    }

    return { settings };
  };

  const markNotificationsRead = async (params: {
    viewerId: string;
    all: boolean;
    notificationIds?: readonly string[];
  }): Promise<MarkNotificationsReadResponse> => {
    const encodedUser = encodeURIComponent(params.viewerId);
    const filter = params.all
      ? `user_id=eq.${encodedUser}&is_read=eq.false`
      : `user_id=eq.${encodedUser}&is_read=eq.false&id=in.(${(params.notificationIds ?? []).map(encodeURIComponent).join(",")})`;

    const updated = await restRequest<Array<{ id: string }>>(`notifications?${filter}`, {
      method: "PATCH",
      prefer: "return=representation",
      body: { is_read: true },
    });

    return { updated_count: updated.length };
  };

  const deleteAccount = async (params: { viewerId: string }): Promise<DeleteAccountResponse> => {
    const encodedUser = encodeURIComponent(params.viewerId);
    await restRequest(`tickets?user_id=eq.${encodedUser}`, {
      method: "PATCH",
      prefer: "return=minimal",
      body: {
        user_id: null,
        dob: null,
        is_adult_18_plus: false,
        age_tier: "MINOR_OR_UNVERIFIED",
        parental_consent_ok: false,
        linked_at: null,
      },
      allowEmpty: true,
    });

    const response = await fetchFn(`${baseUrl}/auth/v1/admin/users/${encodedUser}`, {
      method: "DELETE",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
    });
    if (!response.ok) {
      throw new EdgeHttpError(502, "SUPABASE_AUTH_DELETE_ERROR");
    }

    return { deleted: true, deleted_at: nowFn().toISOString() };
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
    const rows = await restRequest<TicketRow[]>(
      `tickets?ticket_code=eq.${encodeURIComponent(normalizedCode)}&select=*&limit=1`,
    );
    const ticket = rows[0];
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

    await restRequest(`tickets?id=eq.${encodeURIComponent(ticket.id)}`, {
      method: "PATCH",
      prefer: "return=minimal",
      body: {
        user_id: params.viewerId,
        dob: params.dob,
        is_adult_18_plus: isAdult,
        age_tier: ageTier,
        parental_consent_ok: parentalConsentOk,
        linked_at: nowFn().toISOString(),
      },
      allowEmpty: true,
    });

    return {
      linked: true,
      claims: {
        ticket_id: ticket.id,
        ticket_tier: ticket.ticket_tier,
        is_adult_18_plus: isAdult,
        age_tier: ageTier,
        parental_consent_ok: parentalConsentOk,
        app_role: sanitizeAppRole(params.appRole),
      },
    };
  };

  return {
    mode: "supabase",
    resolveAuth,
    getFeed,
    getTemplates,
    engageVideo,
    followUser,
    updateUserSettings,
    markNotificationsRead,
    deleteAccount,
    linkTicket,
  };
}
