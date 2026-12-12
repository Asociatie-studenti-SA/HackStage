/**
 * Supabase REST/PostgREST + Auth adapter for Tier 2 Map & Friends Edge Functions
 * (venue-bundle, friends, location-heartbeat) when SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY (or SERVICE_ROLE_KEY) are set.
 */

import { EdgeHttpError, type AuthContext, type ProfileRow } from "../_shared/types.ts";
import { sanitizeAppRole } from "../_shared/validation.ts";
import { VENUE_CENTER, WALK_NODES } from "../../../packages/shared/src/map/venueData.ts";
import type { LocationSample } from "../../../packages/shared/src/map/fogEngine.ts";
import {
  FRIEND_PIN_MAX_AGE_MS,
  buildFriendsListResponse,
  computeInitials,
  evaluateFogSample,
  isFreshFriendPin,
  resolveFriendshipTransition,
} from "./fog-helper.ts";
import type {
  FriendAction,
  FriendEntry,
  FriendInviteResponse,
  FriendPatchResponse,
  FriendPin,
  FriendsListResponse,
  FriendshipStatus,
  LocationHeartbeatInput,
  LocationHeartbeatResponse,
  MapBackendAdapter,
  VenueBundleResponse,
  VenuePoiDto,
  VenueWalkEdgeDto,
  VenueZoneDto,
} from "./types.ts";

export interface MapSupabaseAdapterConfig {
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

interface DbFriendshipRow {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: FriendshipStatus;
  created_at: string;
  updated_at: string;
}

interface DbLiveLocationRow {
  user_id: string;
  lat: number;
  lng: number;
  accuracy_m: number;
  heading_deg: number | null;
  speed_mps: number | null;
  updated_at: string;
}

interface DbFogCellRow {
  cell_x: number;
  cell_y: number;
}

interface DbFinisherRow {
  user_id: string;
  rank: number;
  explored_pct: number;
  claimed_at: string;
}

interface DbSettingsRow {
  user_id: string;
  share_location_on_map: boolean;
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

export function createMapSupabaseAdapter(config: MapSupabaseAdapterConfig): MapBackendAdapter {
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

  const getVenueBundle = async (): Promise<VenueBundleResponse> => {
    const [zones, pois, walkEdges] = await Promise.all([
      restRequest<VenueZoneDto[]>(
        "venue_zones?select=id,slug,name,zone_type,polygon_geojson,center_lat,center_lng&order=slug.asc",
      ),
      restRequest<VenuePoiDto[]>(
        "venue_pois?select=id,zone_id,slug,name,category,is_safety_pin,lat,lng,walk_node_id&order=slug.asc",
      ),
      restRequest<VenueWalkEdgeDto[]>(
        "venue_walk_edges?select=id,from_node_id,to_node_id,distance_m,is_accessible&order=from_node_id.asc,to_node_id.asc",
      ),
    ]);

    return {
      mode: "supabase",
      venue_center: { ...VENUE_CENTER },
      zones,
      pois,
      walk_edges: walkEdges,
      walk_nodes: WALK_NODES,
    };
  };

  const enrichFriendships = async (rows: DbFriendshipRow[], viewerId: string): Promise<FriendEntry[]> => {
    if (rows.length === 0) {
      return [];
    }
    const friendIds = [
      ...new Set(rows.map((r) => (r.requester_id === viewerId ? r.addressee_id : r.requester_id))),
    ];
    const inIds = friendIds.map(encodeURIComponent).join(",");
    const [profilesList, settingsList] = await Promise.all([
      restRequest<Pick<ProfileRow, "user_id" | "display_name" | "handle" | "initials" | "avatar_color">[]>(
        `profiles?user_id=in.(${inIds})&select=user_id,display_name,handle,initials,avatar_color`,
      ),
      restRequest<DbSettingsRow[]>(
        `user_settings?user_id=in.(${inIds})&select=user_id,share_location_on_map`,
      ),
    ]);

    const profileMap = new Map(profilesList.map((p) => [p.user_id, p]));
    const settingsMap = new Map(settingsList.map((s) => [s.user_id, s]));

    return rows.map((row) => {
      const isRequester = row.requester_id === viewerId;
      const friendUserId = isRequester ? row.addressee_id : row.requester_id;
      const profile = profileMap.get(friendUserId);
      const displayName = profile?.display_name ?? "Festival Guest";
      const initials = profile?.initials?.trim() || computeInitials(displayName);
      const pendingDirection =
        row.status === "pending" ? (isRequester ? "outgoing" : "incoming") : null;
      const shareLocation =
        row.status === "accepted" ? settingsMap.get(friendUserId)?.share_location_on_map === true : false;

      return {
        id: row.id,
        requester_id: row.requester_id,
        addressee_id: row.addressee_id,
        friend_user_id: friendUserId,
        display_name: displayName,
        handle: profile?.handle ?? `guest.${friendUserId.slice(-4)}`,
        initials,
        avatar_color: profile?.avatar_color ?? "brand.orchidStart",
        status: row.status,
        pending_direction: pendingDirection,
        share_location_on_map: shareLocation,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    });
  };

  const listFriends = async (params: {
    viewerId: string;
    status?: FriendshipStatus;
  }): Promise<FriendsListResponse> => {
    const encodedViewer = encodeURIComponent(params.viewerId);
    const filters = [
      "select=id,requester_id,addressee_id,status,created_at,updated_at",
      `or=(requester_id.eq.${encodedViewer},addressee_id.eq.${encodedViewer})`,
      "order=updated_at.desc",
    ];
    if (params.status) {
      filters.push(`status=eq.${encodeURIComponent(params.status)}`);
    }

    const rows = await restRequest<DbFriendshipRow[]>(`friendships?${filters.join("&")}`);
    const entries = await enrichFriendships(rows, params.viewerId);
    return buildFriendsListResponse("supabase", entries, params.status);
  };

  const inviteFriend = async (params: {
    viewerId: string;
    addresseeId?: string;
    handle?: string;
  }): Promise<FriendInviteResponse> => {
    const profileQuery = params.addresseeId
      ? `profiles?user_id=eq.${encodeURIComponent(params.addresseeId)}&select=user_id,display_name,handle,initials,avatar_color&limit=1`
      : `profiles?handle=eq.${encodeURIComponent(params.handle ?? "")}&select=user_id,display_name,handle,initials,avatar_color&limit=1`;

    const targets = await restRequest<
      Pick<ProfileRow, "user_id" | "display_name" | "handle" | "initials" | "avatar_color">[]
    >(profileQuery);
    const target = targets[0];
    if (!target) {
      throw new EdgeHttpError(404, "USER_NOT_FOUND");
    }
    if (target.user_id === params.viewerId) {
      throw new EdgeHttpError(400, "CANNOT_FRIEND_SELF");
    }

    const v = encodeURIComponent(params.viewerId);
    const t = encodeURIComponent(target.user_id);
    const existingRows = await restRequest<DbFriendshipRow[]>(
      `friendships?or=(and(requester_id.eq.${v},addressee_id.eq.${t}),and(requester_id.eq.${t},addressee_id.eq.${v}))&select=*`,
    );
    const existing = existingRows[0];
    if (existing) {
      if (existing.status === "accepted") {
        throw new EdgeHttpError(409, "ALREADY_FRIENDS", "Users are already friends");
      }
      if (existing.status === "pending") {
        throw new EdgeHttpError(409, "FRIEND_REQUEST_ALREADY_EXISTS", "Pending invite already exists");
      }
      if (existing.status === "blocked") {
        if (existing.requester_id === params.viewerId) {
          throw new EdgeHttpError(409, "FRIENDSHIP_BLOCKED", "Unblock user before sending an invite");
        }
        throw new EdgeHttpError(403, "FRIENDSHIP_BLOCKED", "Cannot send invite to this user");
      }
    }

    const inserted = await restRequest<DbFriendshipRow[]>("friendships", {
      method: "POST",
      prefer: "return=representation",
      body: {
        requester_id: params.viewerId,
        addressee_id: target.user_id,
        status: "pending",
      },
    });
    const row = inserted[0];
    if (!row) {
      throw new EdgeHttpError(502, "SUPABASE_REST_ERROR", "Failed to create friendship");
    }
    const [entry] = await enrichFriendships([row], params.viewerId);
    return {
      mode: "supabase",
      friendship: entry,
    };
  };

  const updateFriendship = async (params: {
    viewerId: string;
    friendshipId?: string;
    targetUserId?: string;
    action: FriendAction;
  }): Promise<FriendPatchResponse> => {
    const v = encodeURIComponent(params.viewerId);
    let rows: DbFriendshipRow[];
    if (params.friendshipId) {
      rows = await restRequest<DbFriendshipRow[]>(
        `friendships?id=eq.${encodeURIComponent(params.friendshipId)}&select=*&limit=1`,
      );
    } else {
      const t = encodeURIComponent(params.targetUserId ?? "");
      rows = await restRequest<DbFriendshipRow[]>(
        `friendships?or=(and(requester_id.eq.${v},addressee_id.eq.${t}),and(requester_id.eq.${t},addressee_id.eq.${v}))&select=*&limit=1`,
      );
    }

    const existing = rows[0];
    if (!existing) {
      if (params.action === "block" && params.targetUserId) {
        if (params.targetUserId === params.viewerId) {
          throw new EdgeHttpError(400, "CANNOT_FRIEND_SELF");
        }
        const profilesFound = await restRequest<Array<{ user_id: string }>>(
          `profiles?user_id=eq.${encodeURIComponent(params.targetUserId)}&select=user_id&limit=1`,
        );
        if (profilesFound.length === 0) {
          throw new EdgeHttpError(404, "USER_NOT_FOUND");
        }
        const inserted = await restRequest<DbFriendshipRow[]>("friendships", {
          method: "POST",
          prefer: "return=representation",
          body: {
            requester_id: params.viewerId,
            addressee_id: params.targetUserId,
            status: "blocked",
          },
        });
        const created = inserted[0];
        const [entry] = await enrichFriendships([created], params.viewerId);
        return {
          mode: "supabase",
          action: params.action,
          removed: false,
          friendship: entry,
        };
      }
      throw new EdgeHttpError(404, "FRIENDSHIP_NOT_FOUND");
    }

    const decision = resolveFriendshipTransition(existing, params.viewerId, params.action);
    const encodedId = encodeURIComponent(existing.id);

    if (decision.outcome === "delete") {
      await restRequest(`friendships?id=eq.${encodedId}`, {
        method: "DELETE",
        allowEmpty: true,
      });
      return {
        mode: "supabase",
        action: params.action,
        removed: true,
        friendship: null,
      };
    }

    const patchBody: Record<string, unknown> = {
      status: decision.nextStatus,
      updated_at: nowFn().toISOString(),
    };
    if (decision.nextRequesterId && decision.nextAddresseeId) {
      patchBody.requester_id = decision.nextRequesterId;
      patchBody.addressee_id = decision.nextAddresseeId;
    }

    const updated = await restRequest<DbFriendshipRow[]>(`friendships?id=eq.${encodedId}`, {
      method: "PATCH",
      prefer: "return=representation",
      body: patchBody,
    });
    const updatedRow = updated[0] ?? existing;
    const [entry] = await enrichFriendships([updatedRow], params.viewerId);

    return {
      mode: "supabase",
      action: params.action,
      removed: false,
      friendship: entry,
    };
  };

  const fetchVisibleFriendPins = async (viewerId: string, nowMs: number): Promise<FriendPin[]> => {
    const encodedViewer = encodeURIComponent(viewerId);
    const acceptedRows = await restRequest<Array<{ requester_id: string; addressee_id: string }>>(
      `friendships?or=(requester_id.eq.${encodedViewer},addressee_id.eq.${encodedViewer})&status=eq.accepted&select=requester_id,addressee_id`,
    );
    if (acceptedRows.length === 0) {
      return [];
    }

    const friendIds = [
      ...new Set(acceptedRows.map((r) => (r.requester_id === viewerId ? r.addressee_id : r.requester_id))),
    ];
    const inIds = friendIds.map(encodeURIComponent).join(",");
    const cutoffIso = new Date(nowMs - FRIEND_PIN_MAX_AGE_MS).toISOString();

    const [optedInRows, liveRows, profileRows] = await Promise.all([
      restRequest<Array<{ user_id: string }>>(
        `user_settings?user_id=in.(${inIds})&share_location_on_map=eq.true&select=user_id`,
      ),
      restRequest<DbLiveLocationRow[]>(
        `user_live_locations?user_id=in.(${inIds})&updated_at=gt.${encodeURIComponent(cutoffIso)}&select=user_id,lat,lng,accuracy_m,updated_at`,
      ),
      restRequest<Pick<ProfileRow, "user_id" | "display_name" | "handle" | "initials" | "avatar_color">[]>(
        `profiles?user_id=in.(${inIds})&select=user_id,display_name,handle,initials,avatar_color`,
      ),
    ]);

    const optedInSet = new Set(optedInRows.map((s) => s.user_id));
    const profileMap = new Map(profileRows.map((p) => [p.user_id, p]));
    const pins: FriendPin[] = [];

    for (const loc of liveRows) {
      if (!optedInSet.has(loc.user_id) || !isFreshFriendPin(loc.updated_at, nowMs)) {
        continue;
      }
      const profile = profileMap.get(loc.user_id);
      const displayName = profile?.display_name ?? "Festival Guest";
      pins.push({
        user_id: loc.user_id,
        initials: profile?.initials?.trim() || computeInitials(displayName),
        display_name: displayName,
        handle: profile?.handle ?? `guest.${loc.user_id.slice(-4)}`,
        avatar_color: profile?.avatar_color ?? "brand.orchidStart",
        lat: loc.lat,
        lng: loc.lng,
        accuracy_m: loc.accuracy_m,
        updated_at: loc.updated_at,
      });
    }

    return pins;
  };

  const postLocationHeartbeat = async (params: {
    viewerId: string;
    input: LocationHeartbeatInput;
  }): Promise<LocationHeartbeatResponse> => {
    const encodedViewer = encodeURIComponent(params.viewerId);
    const settingsRows = await restRequest<DbSettingsRow[]>(
      `user_settings?user_id=eq.${encodedViewer}&select=user_id,share_location_on_map&limit=1`,
    );
    if (settingsRows[0]?.share_location_on_map !== true) {
      throw new EdgeHttpError(
        403,
        "LOCATION_SHARING_DISABLED",
        "Enable share_location_on_map before sending location heartbeats",
      );
    }

    const nowDate = nowFn();
    const nowMs = nowDate.getTime();
    const sampleTsMs = params.input.timestamp_ms ?? nowMs;
    const sampleIso = new Date(sampleTsMs).toISOString();

    const [prevRows, fogRows, existingFinishers] = await Promise.all([
      restRequest<DbLiveLocationRow[]>(
        `user_live_locations?user_id=eq.${encodedViewer}&select=user_id,lat,lng,accuracy_m,heading_deg,speed_mps,updated_at&limit=1`,
      ),
      restRequest<DbFogCellRow[]>(
        `user_fog_cells?user_id=eq.${encodedViewer}&select=cell_x,cell_y`,
      ),
      restRequest<DbFinisherRow[]>(
        `map_first_100_finishers?user_id=eq.${encodedViewer}&select=user_id,rank,explored_pct,claimed_at&limit=1`,
      ),
    ]);

    const unlockedSet = new Set<string>(fogRows.map((c) => `${c.cell_x},${c.cell_y}`));
    const prevRow = prevRows[0];
    const prevSample: LocationSample | null = prevRow
      ? {
          lat: prevRow.lat,
          lng: prevRow.lng,
          accuracyM: prevRow.accuracy_m,
          timestampMs: Date.parse(prevRow.updated_at),
          speedMps: prevRow.speed_mps ?? undefined,
        }
      : null;

    const currentSample: LocationSample = {
      lat: params.input.lat,
      lng: params.input.lng,
      accuracyM: params.input.accuracy_m,
      timestampMs: sampleTsMs,
      speedMps: params.input.speed_mps,
    };

    const evalResult = evaluateFogSample({
      sample: currentSample,
      unlockedCellKeys: unlockedSet,
      previousSample: prevSample,
    });

    let finisherRank: number | null = existingFinishers[0]?.rank ?? null;

    if (evalResult.accepted) {
      await restRequest("user_live_locations", {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: {
          user_id: params.viewerId,
          lat: params.input.lat,
          lng: params.input.lng,
          accuracy_m: params.input.accuracy_m,
          heading_deg: params.input.heading_deg ?? null,
          speed_mps: params.input.speed_mps ?? null,
          updated_at: sampleIso,
        },
        allowEmpty: true,
      });

      if (evalResult.unlockedCellsAdded > 0) {
        await restRequest("user_fog_cells", {
          method: "POST",
          prefer: "resolution=ignore-duplicates,return=minimal",
          body: evalResult.unlockedCells.map((cell) => ({
            user_id: params.viewerId,
            cell_x: cell.x,
            cell_y: cell.y,
            unlocked_at: sampleIso,
          })),
          allowEmpty: true,
        });
      }

      if (evalResult.isComplete) {
        const rpcResult = await restRequest<DbFinisherRow | DbFinisherRow[] | null>(
          "rpc/claim_map_finisher",
          {
            method: "POST",
            body: {
              p_user_id: params.viewerId,
              p_explored_pct: evalResult.exploredPct,
            },
          },
        );
        const claimedRow = Array.isArray(rpcResult) ? rpcResult[0] : rpcResult;
        finisherRank = typeof claimedRow?.rank === "number" ? claimedRow.rank : finisherRank;
      }
    }

    const friendPins = await fetchVisibleFriendPins(params.viewerId, nowMs);

    return {
      mode: "supabase",
      accepted: evalResult.accepted,
      reason: evalResult.reason,
      unlocked_cells: evalResult.unlockedCells,
      unlocked_cells_added: evalResult.unlockedCellsAdded,
      explored_pct: evalResult.exploredPct,
      finisher_rank: finisherRank,
      friend_pins: friendPins,
    };
  };

  return {
    mode: "supabase",
    resolveAuth,
    getVenueBundle,
    listFriends,
    inviteFriend,
    updateFriendship,
    postLocationHeartbeat,
  };
}
