/**
 * Tier 2 Map & Friends Edge Function contracts (docs/SPEC.md Section 7.4 & 7.5).
 */

import type { AuthContext } from "../_shared/types.ts";
import type { PoiCategory, WalkNode } from "../../../packages/shared/src/map/venueData.ts";
import type { Cell, RejectionReason } from "../../../packages/shared/src/map/fogEngine.ts";

export type FriendshipStatus = "pending" | "accepted" | "blocked";
export type PendingDirection = "incoming" | "outgoing" | null;
export type FriendAction = "accept" | "decline" | "cancel" | "block" | "unblock" | "remove";

export interface GeoJsonPolygon {
  type: "Polygon";
  coordinates: ReadonlyArray<ReadonlyArray<readonly [number, number]>>;
}

export interface VenueZoneDto {
  id: string;
  slug: string;
  name: string;
  zone_type: string;
  polygon_geojson: GeoJsonPolygon;
  center_lat: number;
  center_lng: number;
}

export interface VenuePoiDto {
  id: string;
  zone_id: string | null;
  zone_slug?: string;
  slug: string;
  name: string;
  category: PoiCategory;
  is_safety_pin: boolean;
  lat: number;
  lng: number;
  walk_node_id: string;
}

export interface VenueWalkEdgeDto {
  id: string;
  from_node_id: string;
  to_node_id: string;
  distance_m: number;
  is_accessible: boolean;
}

export interface VenueBundleResponse {
  mode: "sandbox" | "supabase";
  venue_center: { lat: number; lng: number };
  zones: VenueZoneDto[];
  pois: VenuePoiDto[];
  walk_edges: VenueWalkEdgeDto[];
  walk_nodes: ReadonlyArray<WalkNode>;
}

export interface FriendEntry {
  id: string;
  requester_id: string;
  addressee_id: string;
  friend_user_id: string;
  display_name: string;
  handle: string;
  initials: string;
  avatar_color: string;
  status: FriendshipStatus;
  pending_direction: PendingDirection;
  share_location_on_map: boolean;
  created_at: string;
  updated_at: string;
}

export interface FriendsListResponse {
  mode: "sandbox" | "supabase";
  items: FriendEntry[];
  grouped: {
    pending: FriendEntry[];
    accepted: FriendEntry[];
    blocked: FriendEntry[];
  };
  counts: {
    pending: number;
    incoming_pending: number;
    accepted: number;
    blocked: number;
  };
}

export interface FriendInviteResponse {
  mode: "sandbox" | "supabase";
  friendship: FriendEntry;
}

export interface FriendPatchResponse {
  mode: "sandbox" | "supabase";
  action: FriendAction;
  removed: boolean;
  friendship: FriendEntry | null;
}

export interface FriendPin {
  user_id: string;
  initials: string;
  display_name: string;
  handle: string;
  avatar_color: string;
  lat: number;
  lng: number;
  accuracy_m: number;
  updated_at: string;
}

export interface LocationHeartbeatInput {
  lat: number;
  lng: number;
  accuracy_m: number;
  timestamp_ms?: number;
  speed_mps?: number;
  heading_deg?: number;
}

export interface LocationHeartbeatResponse {
  mode: "sandbox" | "supabase";
  accepted: boolean;
  reason: RejectionReason | null;
  unlocked_cells: Cell[];
  unlocked_cells_added: number;
  explored_pct: number;
  finisher_rank: number | null;
  friend_pins: FriendPin[];
}

export interface MapBackendAdapter {
  readonly mode: "sandbox" | "supabase";
  resolveAuth(request: Request, options: { required: boolean }): Promise<AuthContext | null>;
  getVenueBundle(): Promise<VenueBundleResponse>;
  listFriends(params: { viewerId: string; status?: FriendshipStatus }): Promise<FriendsListResponse>;
  inviteFriend(params: {
    viewerId: string;
    addresseeId?: string;
    handle?: string;
  }): Promise<FriendInviteResponse>;
  updateFriendship(params: {
    viewerId: string;
    friendshipId?: string;
    targetUserId?: string;
    action: FriendAction;
  }): Promise<FriendPatchResponse>;
  postLocationHeartbeat(params: {
    viewerId: string;
    input: LocationHeartbeatInput;
  }): Promise<LocationHeartbeatResponse>;
}

export interface MapHandlerDependencies {
  adapter?: MapBackendAdapter;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}
