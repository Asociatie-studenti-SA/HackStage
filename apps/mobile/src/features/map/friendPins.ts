/**
 * Z-4 friend avatar pins (docs/SPEC.md Section 7.3, Skill Block 4 GDPR RLS).
 *
 * A friend pin renders ONLY when the friendship is `accepted`, the friend's
 * `share_location_on_map === true`, and their location is fresh (updated within
 * 10 minutes). Toggling the viewer's own `share_location_on_map` OFF never hides
 * friends — it hides the viewer's beacon from others — so that rule lives in the
 * location-heartbeat contract, not here.
 */

export type FriendshipStatus = "pending" | "accepted" | "blocked";

/** Stale pins older than this are dropped from the map. */
export const FRIEND_PIN_FRESHNESS_MS = 10 * 60 * 1000;

export interface FriendLocation {
  readonly userId: string;
  readonly displayName: string;
  readonly friendshipStatus: FriendshipStatus;
  readonly shareLocationOnMap: boolean;
  readonly lat: number;
  readonly lng: number;
  readonly updatedAtMs: number;
}

export interface FriendPin {
  readonly userId: string;
  readonly initials: string;
  readonly lat: number;
  readonly lng: number;
}

/** `Ana Maria -> AM`, `Ion Onea -> IO`; single word falls back to two letters. */
export function computeInitials(displayName: string): string {
  const words = displayName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "??";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

export function isFriendPinVisible(friend: FriendLocation, nowMs: number): boolean {
  return (
    friend.friendshipStatus === "accepted" &&
    friend.shareLocationOnMap === true &&
    nowMs - friend.updatedAtMs <= FRIEND_PIN_FRESHNESS_MS
  );
}

/** Filters a roster to the pins the map may legally draw at `nowMs`. */
export function visibleFriendPins(
  friends: readonly FriendLocation[],
  nowMs: number,
): FriendPin[] {
  return friends
    .filter((friend) => isFriendPinVisible(friend, nowMs))
    .map((friend) => ({
      userId: friend.userId,
      initials: computeInitials(friend.displayName),
      lat: friend.lat,
      lng: friend.lng,
    }));
}
