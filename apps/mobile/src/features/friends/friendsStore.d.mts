export type FriendshipStatus = "pending" | "accepted" | "blocked";
export type PendingDirection = "incoming" | "outgoing";
export type FriendshipAction =
  | "accept"
  | "decline"
  | "cancel"
  | "block"
  | "unblock"
  | "remove";

export interface FriendLiveLocation {
  readonly lat: number;
  readonly lng: number;
  readonly share_location_on_map: boolean;
  readonly updated_at: string;
}

export interface Friend {
  readonly id: string;
  readonly user_id: string;
  readonly display_name: string;
  readonly handle: string;
  readonly avatar_color_token: string;
  readonly status: FriendshipStatus;
  readonly pending_direction: PendingDirection | null;
  readonly updated_at: string;
  readonly live_location: FriendLiveLocation | null;
}

export interface FriendPin {
  readonly friendship_id: string;
  readonly user_id: string;
  readonly initials: string;
  readonly avatar_color_token: string;
  readonly lat: number;
  readonly lng: number;
  readonly updated_at: string;
}

export interface FriendsGroups {
  readonly pending: readonly Friend[];
  readonly accepted: readonly Friend[];
  readonly blocked: readonly Friend[];
}

export type ApplyFriendshipResult =
  | { readonly ok: true; readonly status: FriendshipStatus }
  | { readonly ok: true; readonly removed: true }
  | { readonly ok: false; readonly reason: string };

export interface ReduceFriendsResult {
  readonly ok: boolean;
  readonly reason?: string;
  readonly friends: readonly Friend[];
}

export interface SandboxFriendsStore {
  friends: Friend[];
  shareLocationOnMap: boolean;
}

export declare const FRIENDSHIP_STATES: readonly FriendshipStatus[];
export declare const PENDING_DIRECTIONS: readonly PendingDirection[];
export declare const LIVE_PIN_MAX_AGE_MS: number;

export declare function computeInitials(displayName: string): string;
export declare function resolveAvatarToken(displayName: string): string;
export declare function applyFriendshipAction(
  friendship: Friend,
  action: FriendshipAction,
): ApplyFriendshipResult;
export declare function reduceFriends(
  friends: readonly Friend[],
  friendshipId: string,
  action: FriendshipAction,
  nowMs?: number,
): ReduceFriendsResult;
export declare function groupFriendsByState(friends: readonly Friend[]): FriendsGroups;
export declare function countIncomingRequests(friends: readonly Friend[]): number;
export declare function selectVisibleFriendPins(
  friends: readonly Friend[],
  viewerSharesLocation: boolean,
  nowMs?: number,
): readonly FriendPin[];
export declare function createSeedFriends(nowMs?: number): Friend[];
export declare function createSandboxFriendsStore(nowMs?: number): SandboxFriendsStore;
export declare function sandboxApplyAction(
  store: SandboxFriendsStore,
  friendshipId: string,
  action: FriendshipAction,
  nowMs?: number,
): ReduceFriendsResult;
export declare function sandboxSetShareLocation(
  store: SandboxFriendsStore,
  shareLocationOnMap: boolean,
): boolean;
export declare function sandboxVisiblePins(
  store: SandboxFriendsStore,
  nowMs?: number,
): readonly FriendPin[];
