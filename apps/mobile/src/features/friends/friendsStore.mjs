// Pure, deterministic friends domain logic for StageBuddy Tab Harta (docs/SPEC.md
// Section 7.3/7.4 + skill 03). No React / Expo imports so `node --test` runs it
// with zero Metro boot. The mobile screen consumes this through useFriendsStore.ts.

/**
 * Canonical friendship states (docs/SPEC.md Section 7.4 `friendships.status`).
 * @type {readonly ["pending","accepted","blocked"]}
 */
export const FRIENDSHIP_STATES = Object.freeze(["pending", "accepted", "blocked"]);

/**
 * Direction of a pending request relative to the current user. `incoming`
 * requests can be accepted; `outgoing` ones can only be cancelled.
 * @type {readonly ["incoming","outgoing"]}
 */
export const PENDING_DIRECTIONS = Object.freeze(["incoming", "outgoing"]);

/** Live friend pins older than this are stale and never rendered (SPEC 7.3 Z-4). */
export const LIVE_PIN_MAX_AGE_MS = 10 * 60 * 1000;

const CEDILLA_TO_COMMA_BELOW = Object.freeze({
  "\u015E": "\u0218",
  "\u015F": "\u0219",
  "\u0162": "\u021A",
  "\u0163": "\u021B",
});

const TURKISH_CEDILLA = /[\u015E\u015F\u0162\u0163]/g;

function toCommaBelow(text) {
  return text.replace(TURKISH_CEDILLA, (letter) => CEDILLA_TO_COMMA_BELOW[letter] ?? letter);
}

/**
 * Computes a 2-letter initials badge (`AM`, `IO`) from a display name.
 * Uses first + last token when available, otherwise the first two letters.
 * Diacritics are preserved and rewritten to comma-below; cedillas never leak.
 */
export function computeInitials(displayName) {
  const normalized = toCommaBelow(String(displayName ?? "")).trim();
  if (normalized.length === 0) {
    return "ST";
  }
  const tokens = normalized.split(/\s+/).filter((token) => token.length > 0);
  if (tokens.length >= 2) {
    return (tokens[0][0] + tokens[tokens.length - 1][0]).toLocaleUpperCase("ro-RO");
  }
  const single = tokens[0];
  return single.slice(0, 2).toLocaleUpperCase("ro-RO");
}

/** Deterministic avatar token picked from the display name, so a friend's pill colour is stable. */
export function resolveAvatarToken(displayName) {
  const palette = ["brand.orchidStart", "accent.coral", "brand.navy", "brand.plum"];
  const normalized = toCommaBelow(String(displayName ?? ""));
  let hash = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }
  return palette[hash % palette.length];
}

function isFriendshipState(value) {
  return FRIENDSHIP_STATES.includes(value);
}

/**
 * Deterministic friendship state machine (docs/SPEC.md Section 7.4).
 *
 * Allowed transitions:
 *   accept   : pending(incoming) -> accepted
 *   decline  : pending(incoming) -> removed (deleted)
 *   cancel   : pending(outgoing) -> removed (deleted)
 *   block    : pending | accepted -> blocked
 *   unblock  : blocked -> removed (deleted)
 *   remove   : accepted -> removed (deleted)
 *
 * Returns `{ ok, status | removed, reason }`. Illegal transitions are rejected
 * without mutating anything so the UI stays predictable.
 */
export function applyFriendshipAction(friendship, action) {
  if (!friendship || !isFriendshipState(friendship.status)) {
    return { ok: false, reason: "UNKNOWN_FRIENDSHIP" };
  }
  const { status, pending_direction: direction } = friendship;

  switch (action) {
    case "accept":
      if (status === "pending" && direction === "incoming") {
        return { ok: true, status: "accepted" };
      }
      return { ok: false, reason: "ACCEPT_REQUIRES_INCOMING_PENDING" };

    case "decline":
      if (status === "pending" && direction === "incoming") {
        return { ok: true, removed: true };
      }
      return { ok: false, reason: "DECLINE_REQUIRES_INCOMING_PENDING" };

    case "cancel":
      if (status === "pending" && direction === "outgoing") {
        return { ok: true, removed: true };
      }
      return { ok: false, reason: "CANCEL_REQUIRES_OUTGOING_PENDING" };

    case "block":
      if (status === "pending" || status === "accepted") {
        return { ok: true, status: "blocked" };
      }
      return { ok: false, reason: "ALREADY_BLOCKED" };

    case "unblock":
      if (status === "blocked") {
        return { ok: true, removed: true };
      }
      return { ok: false, reason: "UNBLOCK_REQUIRES_BLOCKED" };

    case "remove":
      if (status === "accepted") {
        return { ok: true, removed: true };
      }
      return { ok: false, reason: "REMOVE_REQUIRES_ACCEPTED" };

    default:
      return { ok: false, reason: "UNKNOWN_ACTION" };
  }
}

/**
 * Reduces a friends list by applying one action to a single friendship.
 * Pure: returns a new array. Unknown ids or illegal transitions leave the list intact.
 */
export function reduceFriends(friends, friendshipId, action, nowMs = Date.now()) {
  const list = Array.isArray(friends) ? friends : [];
  const target = list.find((item) => item.id === friendshipId);
  if (!target) {
    return { ok: false, reason: "UNKNOWN_FRIENDSHIP", friends: list };
  }
  const result = applyFriendshipAction(target, action);
  if (!result.ok) {
    return { ok: false, reason: result.reason, friends: list };
  }
  const updatedAt = new Date(nowMs).toISOString();
  if (result.removed) {
    return { ok: true, friends: list.filter((item) => item.id !== friendshipId) };
  }
  const nextFriends = list.map((item) =>
    item.id === friendshipId
      ? {
          ...item,
          status: result.status,
          pending_direction: result.status === "accepted" ? null : item.pending_direction,
          updated_at: updatedAt,
        }
      : item,
  );
  return { ok: true, friends: nextFriends };
}

/** Groups friends into the three Page 5-7 list sections in a stable order. */
export function groupFriendsByState(friends) {
  const list = Array.isArray(friends) ? friends : [];
  return {
    pending: list.filter((item) => item.status === "pending"),
    accepted: list.filter((item) => item.status === "accepted"),
    blocked: list.filter((item) => item.status === "blocked"),
  };
}

/** Count of actionable incoming requests, used for the Friends button badge. */
export function countIncomingRequests(friends) {
  const list = Array.isArray(friends) ? friends : [];
  return list.filter(
    (item) => item.status === "pending" && item.pending_direction === "incoming",
  ).length;
}

function hasFreshLocation(friend, nowMs) {
  const location = friend.live_location;
  if (!location || typeof location.updated_at !== "string") {
    return false;
  }
  const updatedMs = Date.parse(location.updated_at);
  if (!Number.isFinite(updatedMs)) {
    return false;
  }
  const ageMs = nowMs - updatedMs;
  return ageMs >= 0 && ageMs < LIVE_PIN_MAX_AGE_MS;
}

/**
 * GDPR-safe live friend pin filter (docs/SPEC.md Section 7.3 Z-4 / 7.4 RLS).
 *
 * A friend pin renders ONLY when every gate passes:
 *   1. The viewer has opted in (`viewerSharesLocation === true`).
 *   2. The friendship is `accepted`.
 *   3. The friend themselves shares location (`live_location.share_location_on_map === true`).
 *   4. The friend's `live_location.updated_at` is within 10 minutes of `nowMs`.
 *
 * When the viewer's own opt-in is false, zero pins render — StageBuddy never
 * exposes locations for a user who has not shared their own.
 */
export function selectVisibleFriendPins(friends, viewerSharesLocation, nowMs = Date.now()) {
  if (viewerSharesLocation !== true) {
    return [];
  }
  const list = Array.isArray(friends) ? friends : [];
  const pins = [];
  for (const friend of list) {
    if (friend.status !== "accepted") {
      continue;
    }
    const location = friend.live_location;
    if (!location || location.share_location_on_map !== true) {
      continue;
    }
    if (!hasFreshLocation(friend, nowMs)) {
      continue;
    }
    pins.push({
      friendship_id: friend.id,
      user_id: friend.user_id,
      initials: computeInitials(friend.display_name),
      avatar_color_token: friend.avatar_color_token ?? resolveAvatarToken(friend.display_name),
      lat: location.lat,
      lng: location.lng,
      updated_at: location.updated_at,
    });
  }
  return pins;
}

function freshLocation(nowMs, ageMs, overrides = {}) {
  return {
    lat: 43.952,
    lng: 28.638,
    share_location_on_map: true,
    updated_at: new Date(nowMs - ageMs).toISOString(),
    ...overrides,
  };
}

/**
 * Deterministic offline seed used by the sandbox store and the tests.
 * `AM` (Andrei Mocanu, accepted, fresh pin) and `IO` (Ioana Olaru, accepted,
 * sharing) are the two canonical Page 5-7 badges from the skill ASCII map.
 */
export function createSeedFriends(nowMs = Date.parse("2026-12-12T18:00:00.000Z")) {
  return [
    {
      id: "frn_am_accepted",
      user_id: "usr_andrei_mocanu",
      display_name: "Andrei Mocanu",
      handle: "andrei.m",
      avatar_color_token: "brand.orchidStart",
      status: "accepted",
      pending_direction: null,
      updated_at: new Date(nowMs - 3 * 60 * 1000).toISOString(),
      live_location: freshLocation(nowMs, 90 * 1000),
    },
    {
      id: "frn_io_accepted",
      user_id: "usr_ioana_olaru",
      display_name: "Ioana Olaru",
      handle: "ioana.o",
      avatar_color_token: "accent.coral",
      status: "accepted",
      pending_direction: null,
      updated_at: new Date(nowMs - 8 * 60 * 1000).toISOString(),
      live_location: freshLocation(nowMs, 4 * 60 * 1000),
    },
    {
      id: "frn_accepted_stale",
      user_id: "usr_radu_stan",
      display_name: "Radu Stan",
      handle: "radu.s",
      avatar_color_token: "brand.navy",
      status: "accepted",
      pending_direction: null,
      updated_at: new Date(nowMs - 20 * 60 * 1000).toISOString(),
      // Accepted + sharing, but the pin is 12 minutes old -> must be filtered out.
      live_location: freshLocation(nowMs, 12 * 60 * 1000),
    },
    {
      id: "frn_accepted_optout",
      user_id: "usr_elena_vlad",
      display_name: "Elena Vlad",
      handle: "elena.v",
      avatar_color_token: "brand.plum",
      status: "accepted",
      pending_direction: null,
      updated_at: new Date(nowMs - 2 * 60 * 1000).toISOString(),
      // Accepted + fresh, but the friend has NOT opted in -> must be filtered out.
      live_location: freshLocation(nowMs, 60 * 1000, { share_location_on_map: false }),
    },
    {
      id: "frn_pending_incoming",
      user_id: "usr_maria_ene",
      display_name: "Maria Ene",
      handle: "maria.e",
      avatar_color_token: "brand.orchidStart",
      status: "pending",
      pending_direction: "incoming",
      updated_at: new Date(nowMs - 30 * 60 * 1000).toISOString(),
      live_location: null,
    },
    {
      id: "frn_pending_outgoing",
      user_id: "usr_paul_toma",
      display_name: "Paul Toma",
      handle: "paul.t",
      avatar_color_token: "brand.navy",
      status: "pending",
      pending_direction: "outgoing",
      updated_at: new Date(nowMs - 45 * 60 * 1000).toISOString(),
      live_location: null,
    },
    {
      id: "frn_blocked",
      user_id: "usr_george_ilie",
      display_name: "George Ilie",
      handle: "george.i",
      avatar_color_token: "accent.coral",
      status: "blocked",
      pending_direction: null,
      updated_at: new Date(nowMs - 120 * 60 * 1000).toISOString(),
      live_location: null,
    },
  ];
}

/**
 * In-memory sandbox store mirroring the Tier 2 `friends` Edge Function (SPEC 7.5).
 * Keeps tests and Guest Mode fully offline. `share_location_on_map` defaults
 * false (GDPR Art. 25) and is the single viewer opt-in gating every pin.
 */
export function createSandboxFriendsStore(nowMs = Date.parse("2026-12-12T18:00:00.000Z")) {
  return {
    friends: createSeedFriends(nowMs),
    shareLocationOnMap: false,
  };
}

/** Applies a friendship action to the sandbox store and returns the transition result. */
export function sandboxApplyAction(store, friendshipId, action, nowMs = Date.now()) {
  const result = reduceFriends(store.friends, friendshipId, action, nowMs);
  if (result.ok) {
    store.friends = result.friends;
  }
  return result;
}

/** Mirrors the GDPR `Locatia mea pe harta` opt-in into the sandbox store. */
export function sandboxSetShareLocation(store, shareLocationOnMap) {
  store.shareLocationOnMap = Boolean(shareLocationOnMap);
  return store.shareLocationOnMap;
}

/** Visible pins for the sandbox store, honouring the viewer opt-in and 10-minute filter. */
export function sandboxVisiblePins(store, nowMs = Date.now()) {
  return selectVisibleFriendPins(store.friends, store.shareLocationOnMap, nowMs);
}
