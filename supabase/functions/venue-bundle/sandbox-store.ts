/**
 * Deterministic offline sandbox store for Tier 2 Map & Friends Edge Functions
 * (venue-bundle, friends, location-heartbeat) when Supabase env vars are unset.
 */

import {
  DEFAULT_SANDBOX_USER_ID,
  createSandboxSeedData,
} from "../_shared/sandbox-seed.ts";
import { getDefaultSandboxStore } from "../_shared/sandbox-store.ts";
import { EdgeHttpError, type AppRole, type AuthContext, type ProfileRow, type UserSettings } from "../_shared/types.ts";
import { sanitizeAppRole } from "../_shared/validation.ts";
import {
  VENUE_CENTER,
  VENUE_POIS,
  VENUE_ZONES,
  WALK_EDGES,
  WALK_NODES,
} from "../../../packages/shared/src/map/venueData.ts";
import {
  SCORING_GRID_COLS,
  SCORING_GRID_ROWS,
  type Cell,
  type LocationSample,
} from "../../../packages/shared/src/map/fogEngine.ts";
import {
  MAX_FINISHER_RANK,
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

export const SANDBOX_MAP_USER_1 = DEFAULT_SANDBOX_USER_ID; // Andreea Munteanu (AM, opt-out default)
export const SANDBOX_MAP_USER_2 = "a1000000-0000-4000-8000-000000000002"; // Ioana Olteanu (IO, opt-in)
export const SANDBOX_MAP_USER_3 = "a1000000-0000-4000-8000-000000000003"; // Radu Popescu (RP)
export const SANDBOX_MAP_USER_4 = "a1000000-0000-4000-8000-000000000004"; // Bianca Ionescu (BI)
export const SANDBOX_MAP_USER_5 = "a1000000-0000-4000-8000-000000000005"; // Mihai Stoica (MS)
export const SANDBOX_MAP_USER_6 = "a1000000-0000-4000-8000-000000000006"; // Ana Maria (AM, opt-in, fresh)
export const SANDBOX_MAP_USER_7 = "a1000000-0000-4000-8000-000000000007"; // Dan Stale (DS, opt-in, 12m stale)
export const SANDBOX_MAP_USER_8 = "a1000000-0000-4000-8000-000000000008"; // Elena Optout (EO, opt-out, fresh)

export interface MapSandboxStoreOptions {
  now?: () => Date;
  defaultUserId?: string;
  requireAuth?: boolean;
  linkToDefaultTier1Store?: boolean;
}

interface SandboxFriendshipRow {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: FriendshipStatus;
  created_at: string;
  updated_at: string;
}

interface SandboxLiveLocationRow {
  user_id: string;
  lat: number;
  lng: number;
  accuracy_m: number;
  heading_deg: number | null;
  speed_mps: number | null;
  updated_at: string;
  sample_timestamp_ms: number;
}

interface SandboxFinisherRow {
  user_id: string;
  rank: number;
  explored_pct: number;
  claimed_at: string;
}

export interface MapSandboxStore extends MapBackendAdapter {
  setShareLocation(userId: string, enabled: boolean): boolean;
  getShareLocation(userId: string): boolean;
  seedUnlockedCells(userId: string, cells: Iterable<Cell>): number;
  getUnlockedCellCount(userId: string): number;
  seedFinishers(count: number): void;
  getFinisherRank(userId: string): number | null;
  seedLiveLocation(
    userId: string,
    loc: {
      lat: number;
      lng: number;
      accuracy_m?: number;
      speed_mps?: number | null;
      heading_deg?: number | null;
      updated_at?: string;
      sample_timestamp_ms?: number;
    },
  ): void;
  createUser(params: {
    userId: string;
    displayName: string;
    handle: string;
    avatarColor?: string;
    shareLocationOnMap?: boolean;
  }): ProfileRow;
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

export function createMapSandboxStore(options: MapSandboxStoreOptions = {}): MapSandboxStore {
  const nowFn = options.now ?? (() => new Date());
  const defaultUserId = options.defaultUserId ?? SANDBOX_MAP_USER_1;
  const requireAuth = options.requireAuth ?? false;
  const linkTier1 = options.linkToDefaultTier1Store ?? false;

  const tier1Seed = createSandboxSeedData();
  const roles = new Map<string, AppRole>(tier1Seed.roles);
  const profiles = new Map<string, ProfileRow>(tier1Seed.profiles);
  const settingsMap = new Map<string, UserSettings>(tier1Seed.settings);

  const initMs = nowFn().getTime();
  const isoAgo = (ms: number): string => new Date(initMs - ms).toISOString();

  // Seed additional Tier 2 users for AM/IO badges, stale >10m filter, and GDPR opt-out filter.
  const extraUsers: Array<{
    userId: string;
    displayName: string;
    handle: string;
    avatarColor: string;
    shareLocation: boolean;
  }> = [
    {
      userId: SANDBOX_MAP_USER_6,
      displayName: "Ana Maria",
      handle: "ana.maria",
      avatarColor: "brand.orchidStart",
      shareLocation: true,
    },
    {
      userId: SANDBOX_MAP_USER_7,
      displayName: "Dan Stale",
      handle: "dan.stale",
      avatarColor: "brand.navy",
      shareLocation: true,
    },
    {
      userId: SANDBOX_MAP_USER_8,
      displayName: "Elena Optout",
      handle: "elena.optout",
      avatarColor: "brand.plum",
      shareLocation: false,
    },
  ];

  for (const extra of extraUsers) {
    roles.set(extra.userId, "attendee");
    profiles.set(extra.userId, {
      user_id: extra.userId,
      display_name: extra.displayName,
      handle: extra.handle,
      avatar_url: null,
      initials: computeInitials(extra.displayName),
      avatar_color: extra.avatarColor,
      updated_at: isoAgo(30 * 60 * 1000),
    });
    settingsMap.set(extra.userId, {
      user_id: extra.userId,
      notif_stages_concerts: true,
      notif_brand_collabs: true,
      notif_food_offers: false,
      locale: "ro",
      share_location_on_map: extra.shareLocation,
      is_public_account: true,
      theme_mode: "light_plum",
      expo_push_token: null,
      updated_at: isoAgo(30 * 60 * 1000),
    });
  }

  // Canonical Costinesti venue bundle from packages/shared/src/map/venueData.ts
  const zoneIdBySlug = new Map<string, string>();
  const zones: VenueZoneDto[] = VENUE_ZONES.map((zone, idx) => {
    const id = `vz-0000-${String(idx + 1).padStart(4, "0")}`;
    zoneIdBySlug.set(zone.slug, id);
    return {
      id,
      slug: zone.slug,
      name: zone.name,
      zone_type: zone.zoneType,
      polygon_geojson: {
        type: "Polygon",
        coordinates: [zone.polygon],
      },
      center_lat: zone.center.lat,
      center_lng: zone.center.lng,
    };
  });

  const pois: VenuePoiDto[] = VENUE_POIS.map((poi, idx) => ({
    id: `vp-0000-${String(idx + 1).padStart(4, "0")}`,
    zone_id: zoneIdBySlug.get(poi.zoneSlug) ?? null,
    zone_slug: poi.zoneSlug,
    slug: poi.slug,
    name: poi.name,
    category: poi.category,
    is_safety_pin: poi.isSafetyPin,
    lat: poi.lat,
    lng: poi.lng,
    walk_node_id: poi.walkNodeId,
  }));

  const walkEdges: VenueWalkEdgeDto[] = WALK_EDGES.map((edge, idx) => ({
    id: `vwe-0000-${String(idx + 1).padStart(4, "0")}`,
    from_node_id: edge.fromNodeId,
    to_node_id: edge.toNodeId,
    distance_m: edge.distanceM,
    is_accessible: edge.isAccessible,
  }));

  const friendships: SandboxFriendshipRow[] = [
    {
      id: "frn-seed-0001",
      requester_id: SANDBOX_MAP_USER_1,
      addressee_id: SANDBOX_MAP_USER_2,
      status: "accepted",
      created_at: isoAgo(120 * 60 * 1000),
      updated_at: isoAgo(60 * 60 * 1000),
    },
    {
      id: "frn-seed-0002",
      requester_id: SANDBOX_MAP_USER_6,
      addressee_id: SANDBOX_MAP_USER_1,
      status: "accepted",
      created_at: isoAgo(110 * 60 * 1000),
      updated_at: isoAgo(50 * 60 * 1000),
    },
    {
      id: "frn-seed-0003",
      requester_id: SANDBOX_MAP_USER_1,
      addressee_id: SANDBOX_MAP_USER_7,
      status: "accepted",
      created_at: isoAgo(100 * 60 * 1000),
      updated_at: isoAgo(40 * 60 * 1000),
    },
    {
      id: "frn-seed-0004",
      requester_id: SANDBOX_MAP_USER_1,
      addressee_id: SANDBOX_MAP_USER_8,
      status: "accepted",
      created_at: isoAgo(90 * 60 * 1000),
      updated_at: isoAgo(30 * 60 * 1000),
    },
    {
      id: "frn-seed-0005",
      requester_id: SANDBOX_MAP_USER_3,
      addressee_id: SANDBOX_MAP_USER_1,
      status: "pending",
      created_at: isoAgo(25 * 60 * 1000),
      updated_at: isoAgo(25 * 60 * 1000),
    },
    {
      id: "frn-seed-0006",
      requester_id: SANDBOX_MAP_USER_1,
      addressee_id: SANDBOX_MAP_USER_4,
      status: "pending",
      created_at: isoAgo(15 * 60 * 1000),
      updated_at: isoAgo(15 * 60 * 1000),
    },
    {
      id: "frn-seed-0007",
      requester_id: SANDBOX_MAP_USER_1,
      addressee_id: SANDBOX_MAP_USER_5,
      status: "blocked",
      created_at: isoAgo(180 * 60 * 1000),
      updated_at: isoAgo(180 * 60 * 1000),
    },
    // Friendships for USER_2 so USER_2 can also run zero-setup heartbeats with visible pins
    {
      id: "frn-seed-0008",
      requester_id: SANDBOX_MAP_USER_2,
      addressee_id: SANDBOX_MAP_USER_6,
      status: "accepted",
      created_at: isoAgo(95 * 60 * 1000),
      updated_at: isoAgo(45 * 60 * 1000),
    },
    {
      id: "frn-seed-0009",
      requester_id: SANDBOX_MAP_USER_2,
      addressee_id: SANDBOX_MAP_USER_7,
      status: "accepted",
      created_at: isoAgo(95 * 60 * 1000),
      updated_at: isoAgo(45 * 60 * 1000),
    },
    {
      id: "frn-seed-0010",
      requester_id: SANDBOX_MAP_USER_2,
      addressee_id: SANDBOX_MAP_USER_8,
      status: "accepted",
      created_at: isoAgo(95 * 60 * 1000),
      updated_at: isoAgo(45 * 60 * 1000),
    },
  ];

  const liveLocations = new Map<string, SandboxLiveLocationRow>([
    [
      SANDBOX_MAP_USER_2,
      {
        user_id: SANDBOX_MAP_USER_2,
        lat: 43.9522,
        lng: 28.6378,
        accuracy_m: 8,
        heading_deg: 90,
        speed_mps: 1.2,
        updated_at: isoAgo(2 * 60 * 1000),
        sample_timestamp_ms: initMs - 2 * 60 * 1000,
      },
    ],
    [
      SANDBOX_MAP_USER_6,
      {
        user_id: SANDBOX_MAP_USER_6,
        lat: 43.9524,
        lng: 28.6383,
        accuracy_m: 10,
        heading_deg: 180,
        speed_mps: 1.0,
        updated_at: isoAgo(3 * 60 * 1000),
        sample_timestamp_ms: initMs - 3 * 60 * 1000,
      },
    ],
    [
      SANDBOX_MAP_USER_7,
      {
        user_id: SANDBOX_MAP_USER_7,
        lat: 43.9516,
        lng: 28.6371,
        accuracy_m: 12,
        heading_deg: 45,
        speed_mps: 0.8,
        // Stale: 12 minutes ago (> 10m limit) -> MUST be filtered out of friend_pins
        updated_at: isoAgo(12 * 60 * 1000),
        sample_timestamp_ms: initMs - 12 * 60 * 1000,
      },
    ],
    [
      SANDBOX_MAP_USER_8,
      {
        user_id: SANDBOX_MAP_USER_8,
        lat: 43.9519,
        lng: 28.6386,
        accuracy_m: 6,
        heading_deg: 0,
        speed_mps: 0.5,
        // Fresh 1m ago, but share_location_on_map is false -> MUST be filtered out
        updated_at: isoAgo(60 * 1000),
        sample_timestamp_ms: initMs - 60 * 1000,
      },
    ],
  ]);

  const fogCellsByUser = new Map<string, Set<string>>();
  const finishersByUser = new Map<string, SandboxFinisherRow>();
  let seqCounter = 100;

  const nextId = (prefix: string): string => {
    seqCounter += 1;
    return `${prefix}-${String(seqCounter).padStart(4, "0")}`;
  };

  const getTier1 = () => (linkTier1 ? getDefaultSandboxStore() : null);

  const getProfile = (userId: string): ProfileRow | null => {
    return profiles.get(userId) ?? getTier1()?.getProfile(userId) ?? null;
  };

  const getShareLocation = (userId: string): boolean => {
    const tier1Settings = getTier1()?.getUserSettings(userId);
    if (tier1Settings !== null && tier1Settings !== undefined) {
      return tier1Settings.share_location_on_map === true;
    }
    return settingsMap.get(userId)?.share_location_on_map === true;
  };

  const setShareLocation = (userId: string, enabled: boolean): boolean => {
    const value = Boolean(enabled);
    const existing = settingsMap.get(userId);
    const updatedAt = nowFn().toISOString();
    if (existing) {
      settingsMap.set(userId, { ...existing, share_location_on_map: value, updated_at: updatedAt });
    } else {
      settingsMap.set(userId, {
        user_id: userId,
        notif_stages_concerts: true,
        notif_brand_collabs: true,
        notif_food_offers: false,
        locale: "ro",
        share_location_on_map: value,
        is_public_account: false,
        theme_mode: "light_plum",
        expo_push_token: null,
        updated_at: updatedAt,
      });
    }
    const tier1 = getTier1();
    if (tier1 && tier1.getUserSettings(userId)) {
      void tier1.updateUserSettings({ viewerId: userId, patch: { share_location_on_map: value } });
    }
    return value;
  };

  const ensureProfile = (userId: string): ProfileRow => {
    const existing = getProfile(userId);
    if (existing) {
      return existing;
    }
    const fallback: ProfileRow = {
      user_id: userId,
      display_name: "Festival Guest",
      handle: `guest.${userId.slice(-4)}`,
      avatar_url: null,
      initials: computeInitials("Festival Guest"),
      avatar_color: "brand.orchidStart",
      updated_at: nowFn().toISOString(),
    };
    profiles.set(userId, fallback);
    return fallback;
  };

  const toFriendEntry = (row: SandboxFriendshipRow, viewerId: string): FriendEntry => {
    const isRequester = row.requester_id === viewerId;
    const friendUserId = isRequester ? row.addressee_id : row.requester_id;
    const profile = ensureProfile(friendUserId);
    const pendingDirection =
      row.status === "pending" ? (isRequester ? "outgoing" : "incoming") : null;
    const shareLocationOnMap =
      row.status === "accepted" ? getShareLocation(friendUserId) : false;

    return {
      id: row.id,
      requester_id: row.requester_id,
      addressee_id: row.addressee_id,
      friend_user_id: friendUserId,
      display_name: profile.display_name,
      handle: profile.handle,
      initials: computeInitials(profile.display_name),
      avatar_color: profile.avatar_color,
      status: row.status,
      pending_direction: pendingDirection,
      share_location_on_map: shareLocationOnMap,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  };

  const getVisibleFriendPins = (viewerId: string, nowMs: number): FriendPin[] => {
    const pins: FriendPin[] = [];
    for (const row of friendships) {
      if (row.status !== "accepted") {
        continue;
      }
      if (row.requester_id !== viewerId && row.addressee_id !== viewerId) {
        continue;
      }
      const friendUserId = row.requester_id === viewerId ? row.addressee_id : row.requester_id;
      if (!getShareLocation(friendUserId)) {
        continue;
      }
      const loc = liveLocations.get(friendUserId);
      if (!loc || !isFreshFriendPin(loc.updated_at, nowMs)) {
        continue;
      }
      const profile = ensureProfile(friendUserId);
      pins.push({
        user_id: friendUserId,
        initials: computeInitials(profile.display_name),
        display_name: profile.display_name,
        handle: profile.handle,
        avatar_color: profile.avatar_color,
        lat: loc.lat,
        lng: loc.lng,
        accuracy_m: loc.accuracy_m,
        updated_at: loc.updated_at,
      });
    }
    return pins;
  };

  const claimFinisherAtomic = (userId: string, exploredPct: number): number | null => {
    const existing = finishersByUser.get(userId);
    if (existing) {
      return existing.rank;
    }
    let maxRank = 0;
    for (const row of finishersByUser.values()) {
      if (row.rank > maxRank) {
        maxRank = row.rank;
      }
    }
    const nextRank = maxRank + 1;
    if (nextRank > MAX_FINISHER_RANK) {
      return null;
    }
    finishersByUser.set(userId, {
      user_id: userId,
      rank: nextRank,
      explored_pct: Math.min(100, Math.max(0, exploredPct)),
      claimed_at: nowFn().toISOString(),
    });
    return nextRank;
  };

  const resolveAuth = async (request: Request, authOptions: { required: boolean }): Promise<AuthContext | null> => {
    const headerUserId = request.headers.get("x-user-id")?.trim();
    const authHeader = request.headers.get("authorization");

    let resolved: AuthContext | null = null;

    if (authHeader) {
      const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
      if (!match || !match[1].trim()) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      const claims = decodeJwtPayloadUnsafe(match[1].trim());
      if (claims && typeof claims.sub === "string" && claims.sub.trim()) {
        const sub = claims.sub.trim();
        const appMetadata = claims.app_metadata as { app_role?: unknown } | undefined;
        resolved = {
          userId: sub,
          appRole: sanitizeAppRole(appMetadata?.app_role ?? roles.get(sub)),
        };
      } else if (claims && claims.role === "anon") {
        resolved = null;
      } else if (!claims) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
    } else if (headerUserId) {
      if (headerUserId.toLowerCase() === "anon") {
        resolved = null;
      } else {
        resolved = {
          userId: headerUserId,
          appRole: roles.get(headerUserId) ?? "attendee",
        };
      }
    } else if (!requireAuth) {
      resolved = {
        userId: defaultUserId,
        appRole: roles.get(defaultUserId) ?? "attendee",
      };
    }

    if (resolved && getTier1()?.isAccountDeleted(resolved.userId)) {
      throw new EdgeHttpError(401, "ACCOUNT_DELETED");
    }

    if (!resolved && authOptions.required) {
      throw new EdgeHttpError(401, "UNAUTHORIZED");
    }

    return resolved;
  };

  const getVenueBundle = async (): Promise<VenueBundleResponse> => ({
    mode: "sandbox",
    venue_center: { ...VENUE_CENTER },
    zones,
    pois,
    walk_edges: walkEdges,
    walk_nodes: WALK_NODES,
  });

  const listFriends = async (params: {
    viewerId: string;
    status?: FriendshipStatus;
  }): Promise<FriendsListResponse> => {
    const entries = friendships
      .filter((row) => row.requester_id === params.viewerId || row.addressee_id === params.viewerId)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .map((row) => toFriendEntry(row, params.viewerId));

    return buildFriendsListResponse("sandbox", entries, params.status);
  };

  const inviteFriend = async (params: {
    viewerId: string;
    addresseeId?: string;
    handle?: string;
  }): Promise<FriendInviteResponse> => {
    let targetProfile: ProfileRow | null = null;
    if (params.addresseeId) {
      targetProfile = getProfile(params.addresseeId);
    } else if (params.handle) {
      const normalizedHandle = params.handle.replace(/^@+/, "").toLowerCase();
      for (const profile of profiles.values()) {
        if (profile.handle.toLowerCase() === normalizedHandle) {
          targetProfile = profile;
          break;
        }
      }
    }

    if (!targetProfile) {
      throw new EdgeHttpError(404, "USER_NOT_FOUND");
    }
    if (targetProfile.user_id === params.viewerId) {
      throw new EdgeHttpError(400, "CANNOT_FRIEND_SELF");
    }

    const existing = friendships.find(
      (row) =>
        (row.requester_id === params.viewerId && row.addressee_id === targetProfile!.user_id) ||
        (row.requester_id === targetProfile!.user_id && row.addressee_id === params.viewerId),
    );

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

    const nowIso = nowFn().toISOString();
    const row: SandboxFriendshipRow = {
      id: nextId("frn"),
      requester_id: params.viewerId,
      addressee_id: targetProfile.user_id,
      status: "pending",
      created_at: nowIso,
      updated_at: nowIso,
    };
    friendships.push(row);

    return {
      mode: "sandbox",
      friendship: toFriendEntry(row, params.viewerId),
    };
  };

  const updateFriendship = async (params: {
    viewerId: string;
    friendshipId?: string;
    targetUserId?: string;
    action: FriendAction;
  }): Promise<FriendPatchResponse> => {
    const index = friendships.findIndex((row) => {
      const involved = row.requester_id === params.viewerId || row.addressee_id === params.viewerId;
      if (!involved) return false;
      if (params.friendshipId) {
        return row.id === params.friendshipId;
      }
      if (params.targetUserId) {
        return (
          (row.requester_id === params.viewerId && row.addressee_id === params.targetUserId) ||
          (row.requester_id === params.targetUserId && row.addressee_id === params.viewerId)
        );
      }
      return false;
    });

    if (index === -1) {
      if (params.action === "block" && params.targetUserId) {
        if (params.targetUserId === params.viewerId) {
          throw new EdgeHttpError(400, "CANNOT_FRIEND_SELF");
        }
        const target = getProfile(params.targetUserId);
        if (!target) {
          throw new EdgeHttpError(404, "USER_NOT_FOUND");
        }
        const nowIso = nowFn().toISOString();
        const created: SandboxFriendshipRow = {
          id: nextId("frn"),
          requester_id: params.viewerId,
          addressee_id: params.targetUserId,
          status: "blocked",
          created_at: nowIso,
          updated_at: nowIso,
        };
        friendships.push(created);
        return {
          mode: "sandbox",
          action: params.action,
          removed: false,
          friendship: toFriendEntry(created, params.viewerId),
        };
      }
      throw new EdgeHttpError(404, "FRIENDSHIP_NOT_FOUND");
    }

    const existing = friendships[index];
    const decision = resolveFriendshipTransition(existing, params.viewerId, params.action);
    if (decision.outcome === "delete") {
      friendships.splice(index, 1);
      return {
        mode: "sandbox",
        action: params.action,
        removed: true,
        friendship: null,
      };
    }

    const updated: SandboxFriendshipRow = {
      ...existing,
      requester_id: decision.nextRequesterId ?? existing.requester_id,
      addressee_id: decision.nextAddresseeId ?? existing.addressee_id,
      status: decision.nextStatus ?? existing.status,
      updated_at: nowFn().toISOString(),
    };
    friendships[index] = updated;

    return {
      mode: "sandbox",
      action: params.action,
      removed: false,
      friendship: toFriendEntry(updated, params.viewerId),
    };
  };

  const postLocationHeartbeat = async (params: {
    viewerId: string;
    input: LocationHeartbeatInput;
  }): Promise<LocationHeartbeatResponse> => {
    if (!getShareLocation(params.viewerId)) {
      throw new EdgeHttpError(
        403,
        "LOCATION_SHARING_DISABLED",
        "Enable share_location_on_map before sending location heartbeats",
      );
    }

    const nowDate = nowFn();
    const nowMs = nowDate.getTime();
    const nowIso = nowDate.toISOString();

    let unlocked = fogCellsByUser.get(params.viewerId);
    if (!unlocked) {
      unlocked = new Set<string>();
      fogCellsByUser.set(params.viewerId, unlocked);
    }

    const prevLoc = liveLocations.get(params.viewerId) ?? null;
    const prevSample: LocationSample | null = prevLoc
      ? {
          lat: prevLoc.lat,
          lng: prevLoc.lng,
          accuracyM: prevLoc.accuracy_m,
          timestampMs: prevLoc.sample_timestamp_ms,
          speedMps: prevLoc.speed_mps ?? undefined,
        }
      : null;

    const currentSample: LocationSample = {
      lat: params.input.lat,
      lng: params.input.lng,
      accuracyM: params.input.accuracy_m,
      timestampMs: params.input.timestamp_ms ?? nowMs,
      speedMps: params.input.speed_mps,
    };

    const evalResult = evaluateFogSample({
      sample: currentSample,
      unlockedCellKeys: unlocked,
      previousSample: prevSample,
    });

    if (evalResult.accepted) {
      for (const cell of evalResult.unlockedCells) {
        unlocked.add(`${cell.x},${cell.y}`);
      }
      liveLocations.set(params.viewerId, {
        user_id: params.viewerId,
        lat: params.input.lat,
        lng: params.input.lng,
        accuracy_m: params.input.accuracy_m,
        heading_deg: params.input.heading_deg ?? null,
        speed_mps: params.input.speed_mps ?? null,
        updated_at: nowIso,
        sample_timestamp_ms: currentSample.timestampMs,
      });

      if (evalResult.isComplete) {
        claimFinisherAtomic(params.viewerId, evalResult.exploredPct);
      }
    }

    const finisherRank = finishersByUser.get(params.viewerId)?.rank ?? null;
    const friendPins = getVisibleFriendPins(params.viewerId, nowMs);

    return {
      mode: "sandbox",
      accepted: evalResult.accepted,
      reason: evalResult.reason,
      unlocked_cells: evalResult.unlockedCells,
      unlocked_cells_added: evalResult.unlockedCellsAdded,
      explored_pct: evalResult.exploredPct,
      finisher_rank: finisherRank,
      friend_pins: friendPins,
    };
  };

  const seedUnlockedCells = (userId: string, cells: Iterable<Cell>): number => {
    let set = fogCellsByUser.get(userId);
    if (!set) {
      set = new Set<string>();
      fogCellsByUser.set(userId, set);
    }
    for (const cell of cells) {
      if (cell.x >= 0 && cell.x < SCORING_GRID_COLS && cell.y >= 0 && cell.y < SCORING_GRID_ROWS) {
        set.add(`${cell.x},${cell.y}`);
      }
    }
    return set.size;
  };

  const seedFinishers = (count: number): void => {
    const capped = Math.max(0, count);
    const nowIso = nowFn().toISOString();
    for (let i = 1; i <= capped; i += 1) {
      const uid = `finisher-${String(i).padStart(4, "0")}`;
      if (!finishersByUser.has(uid) && i <= MAX_FINISHER_RANK) {
        finishersByUser.set(uid, {
          user_id: uid,
          rank: i,
          explored_pct: 100,
          claimed_at: nowIso,
        });
      }
    }
  };

  const seedLiveLocation = (
    userId: string,
    loc: {
      lat: number;
      lng: number;
      accuracy_m?: number;
      speed_mps?: number | null;
      heading_deg?: number | null;
      updated_at?: string;
      sample_timestamp_ms?: number;
    },
  ): void => {
    const updatedAt = loc.updated_at ?? nowFn().toISOString();
    liveLocations.set(userId, {
      user_id: userId,
      lat: loc.lat,
      lng: loc.lng,
      accuracy_m: loc.accuracy_m ?? 8,
      heading_deg: loc.heading_deg ?? null,
      speed_mps: loc.speed_mps ?? null,
      updated_at: updatedAt,
      sample_timestamp_ms: loc.sample_timestamp_ms ?? Date.parse(updatedAt),
    });
  };

  const createUser = (params: {
    userId: string;
    displayName: string;
    handle: string;
    avatarColor?: string;
    shareLocationOnMap?: boolean;
  }): ProfileRow => {
    const nowIso = nowFn().toISOString();
    const profile: ProfileRow = {
      user_id: params.userId,
      display_name: params.displayName,
      handle: params.handle,
      avatar_url: null,
      initials: computeInitials(params.displayName),
      avatar_color: params.avatarColor ?? "brand.orchidStart",
      updated_at: nowIso,
    };
    roles.set(params.userId, "attendee");
    profiles.set(params.userId, profile);
    settingsMap.set(params.userId, {
      user_id: params.userId,
      notif_stages_concerts: true,
      notif_brand_collabs: true,
      notif_food_offers: false,
      locale: "ro",
      share_location_on_map: Boolean(params.shareLocationOnMap),
      is_public_account: false,
      theme_mode: "light_plum",
      expo_push_token: null,
      updated_at: nowIso,
    });
    return profile;
  };

  return {
    mode: "sandbox",
    resolveAuth,
    getVenueBundle,
    listFriends,
    inviteFriend,
    updateFriendship,
    postLocationHeartbeat,
    setShareLocation,
    getShareLocation,
    seedUnlockedCells,
    getUnlockedCellCount: (userId: string) => fogCellsByUser.get(userId)?.size ?? 0,
    seedFinishers,
    getFinisherRank: (userId: string) => finishersByUser.get(userId)?.rank ?? null,
    seedLiveLocation,
    createUser,
  };
}

let defaultMapSandboxStore: MapSandboxStore | null = null;

export function getDefaultMapSandboxStore(): MapSandboxStore {
  if (!defaultMapSandboxStore) {
    defaultMapSandboxStore = createMapSandboxStore({ linkToDefaultTier1Store: true });
  }
  return defaultMapSandboxStore;
}

export function resetDefaultMapSandboxStore(options: MapSandboxStoreOptions = {}): MapSandboxStore {
  defaultMapSandboxStore = createMapSandboxStore({
    linkToDefaultTier1Store: true,
    ...options,
  });
  return defaultMapSandboxStore;
}
