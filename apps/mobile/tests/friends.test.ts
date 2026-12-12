import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  FRIENDSHIP_STATES,
  LIVE_PIN_MAX_AGE_MS,
  applyFriendshipAction,
  computeInitials,
  countIncomingRequests,
  createSandboxFriendsStore,
  createSeedFriends,
  groupFriendsByState,
  reduceFriends,
  resolveAvatarToken,
  sandboxApplyAction,
  sandboxSetShareLocation,
  sandboxVisiblePins,
  selectVisibleFriendPins,
  type Friend,
  type FriendshipAction,
} from "../src/features/friends/friendsStore.mjs";
import { getFriendsCopy } from "../src/features/friends/i18n.ts";
import {
  DEFAULT_THEME_MODE as SHARED_DEFAULT_THEME_MODE,
  ENABLED_TIERS as SHARED_ENABLED_TIERS,
  getThemeTokens as sharedGetThemeTokens,
} from "../../../packages/shared/src/index.ts";
import {
  DEFAULT_THEME_MODE,
  ENABLED_TIERS,
  getThemeTokens,
} from "../src/features/friends/sharedBridge.mjs";
import {
  createDefaultUserSettings,
} from "../src/state/appStateStore.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MOBILE_ROOT = path.resolve(__dirname, "..");
const REF_NOW = Date.parse("2026-12-12T18:00:00.000Z");

function makeFriendFixture(
  overrides: Partial<Friend> & Pick<Friend, "id" | "status" | "pending_direction">,
): Friend {
  return {
    user_id: `u_${overrides.id}`,
    display_name: "Test Friend",
    handle: `@${overrides.id}`,
    avatar_color_token: "brand.orchidStart",
    updated_at: new Date(REF_NOW).toISOString(),
    live_location: null,
    ...overrides,
  };
}

test("Initials pills render the canonical AM/IO badges from display names", () => {
  assert.equal(computeInitials("Andrei Mocanu"), "AM");
  assert.equal(computeInitials("Ioana Olaru"), "IO");
  assert.equal(computeInitials("Albert"), "AL");
  assert.equal(computeInitials("  "), "ST");
  // Comma-below diacritics survive and never become a Turkish cedilla.
  const stefan = computeInitials("\u0218tefan Ciurea");
  assert.equal(stefan, "\u0218C");
  assert.equal(/[\u015E\u015F\u0162\u0163]/.test(stefan), false);
  // Avatar token selection is deterministic for a given name.
  assert.equal(resolveAvatarToken("Andrei Mocanu"), resolveAvatarToken("Andrei Mocanu"));
});

test("Friendship state machine transitions pending/accepted/blocked deterministically", () => {
  assert.deepEqual([...FRIENDSHIP_STATES], ["pending", "accepted", "blocked"]);

  const incoming = makeFriendFixture({
    id: "f1",
    status: "pending",
    pending_direction: "incoming",
  });
  const outgoing = makeFriendFixture({
    id: "f2",
    status: "pending",
    pending_direction: "outgoing",
  });
  const accepted = makeFriendFixture({ id: "f3", status: "accepted", pending_direction: null });
  const blocked = makeFriendFixture({ id: "f4", status: "blocked", pending_direction: null });

  // Accept only legal on incoming pending.
  assert.deepEqual(applyFriendshipAction(incoming, "accept"), { ok: true, status: "accepted" });
  assert.deepEqual(applyFriendshipAction(outgoing, "accept"), {
    ok: false,
    reason: "ACCEPT_REQUIRES_INCOMING_PENDING",
  });

  // Decline / cancel remove the row.
  assert.deepEqual(applyFriendshipAction(incoming, "decline"), { ok: true, removed: true });
  assert.deepEqual(applyFriendshipAction(outgoing, "cancel"), { ok: true, removed: true });
  assert.equal(applyFriendshipAction(incoming, "cancel").ok, false);

  // Block is legal from pending and accepted; unblock only from blocked.
  assert.deepEqual(applyFriendshipAction(accepted, "block"), { ok: true, status: "blocked" });
  assert.deepEqual(applyFriendshipAction(incoming, "block"), { ok: true, status: "blocked" });
  assert.deepEqual(applyFriendshipAction(blocked, "unblock"), { ok: true, removed: true });
  assert.equal(applyFriendshipAction(accepted, "unblock").ok, false);

  // Remove only from accepted; unknown actions rejected.
  assert.deepEqual(applyFriendshipAction(accepted, "remove"), { ok: true, removed: true });
  assert.equal(applyFriendshipAction(accepted, "frobnicate" as unknown as FriendshipAction).ok, false);
  assert.equal(applyFriendshipAction({ status: "weird" } as unknown as Friend, "accept").ok, false);
});

test("reduceFriends mutates the list immutably and groups/counts correctly", () => {
  const seed = createSeedFriends(REF_NOW);
  const groups = groupFriendsByState(seed);
  assert.equal(groups.pending.length, 2);
  assert.equal(groups.accepted.length, 4);
  assert.equal(groups.blocked.length, 1);
  assert.equal(countIncomingRequests(seed), 1);

  // Accept the single incoming request -> moves to accepted, direction cleared.
  const afterAccept = reduceFriends(seed, "frn_pending_incoming", "accept", REF_NOW);
  assert.equal(afterAccept.ok, true);
  const accepted = afterAccept.friends.find((f) => f.id === "frn_pending_incoming");
  assert.ok(accepted);
  assert.equal(accepted.status, "accepted");
  assert.equal(accepted.pending_direction, null);
  assert.equal(groupFriendsByState(afterAccept.friends).accepted.length, 5);
  assert.equal(countIncomingRequests(afterAccept.friends), 0);
  // Original array is untouched (pure reducer).
  const originalPending = seed.find((f) => f.id === "frn_pending_incoming");
  assert.ok(originalPending);
  assert.equal(originalPending.status, "pending");

  // Block an accepted friend and then unblock removes the row entirely.
  const afterBlock = reduceFriends(seed, "frn_am_accepted", "block", REF_NOW);
  assert.equal(groupFriendsByState(afterBlock.friends).blocked.length, 2);
  const afterUnblock = reduceFriends(afterBlock.friends, "frn_am_accepted", "unblock", REF_NOW);
  assert.equal(afterUnblock.friends.some((f) => f.id === "frn_am_accepted"), false);

  // Illegal transition is a no-op; unknown id is rejected.
  const illegal = reduceFriends(seed, "frn_blocked", "accept", REF_NOW);
  assert.equal(illegal.ok, false);
  assert.equal(illegal.friends, seed);
  assert.equal(reduceFriends(seed, "nope", "accept", REF_NOW).ok, false);
});

test("GDPR pin filter hides pins when viewer opt-in is off (default false)", () => {
  assert.equal(createDefaultUserSettings().share_location_on_map, false);
  const seed = createSeedFriends(REF_NOW);
  // Viewer has not opted in -> zero pins regardless of friends sharing.
  assert.deepEqual(selectVisibleFriendPins(seed, false, REF_NOW), []);
  assert.deepEqual(selectVisibleFriendPins(seed, undefined as unknown as boolean, REF_NOW), []);
});

test("GDPR pin filter renders only accepted, sharing, <10 minute friends", () => {
  const seed = createSeedFriends(REF_NOW);
  const pins = selectVisibleFriendPins(seed, true, REF_NOW);
  // AM (90s old) and IO (4 min old) qualify; stale (12 min), opt-out, pending,
  // and blocked friends are all excluded.
  assert.deepEqual(
    pins.map((p) => p.friendship_id).sort(),
    ["frn_am_accepted", "frn_io_accepted"],
  );
  assert.deepEqual(pins.map((p) => p.initials).sort(), ["AM", "IO"]);
  pins.forEach((pin) => {
    assert.equal(typeof pin.lat, "number");
    assert.equal(typeof pin.lng, "number");
    assert.ok(pin.avatar_color_token.includes("."));
  });

  // The 10-minute boundary is strict: a pin exactly at/over the limit drops off.
  const baseBoundaryLive = {
    lat: 1,
    lng: 2,
    share_location_on_map: true,
    updated_at: new Date(REF_NOW - LIVE_PIN_MAX_AGE_MS).toISOString(),
  };
  const baseBoundary = makeFriendFixture({
    id: "edge",
    user_id: "u",
    display_name: "Edge Case",
    status: "accepted",
    pending_direction: null,
    live_location: baseBoundaryLive,
  });
  const boundaryFriend: Friend[] = [baseBoundary];
  assert.deepEqual(selectVisibleFriendPins(boundaryFriend, true, REF_NOW), []);
  // One millisecond fresher is visible.
  const justFresh: Friend[] = [
    {
      ...baseBoundary,
      live_location: {
        ...baseBoundaryLive,
        updated_at: new Date(REF_NOW - LIVE_PIN_MAX_AGE_MS + 1).toISOString(),
      },
    },
  ];
  assert.equal(selectVisibleFriendPins(justFresh, true, REF_NOW).length, 1);
  // Future timestamps (clock skew) are rejected, never shown.
  const future: Friend[] = [
    {
      ...baseBoundary,
      live_location: {
        ...baseBoundaryLive,
        updated_at: new Date(REF_NOW + 5000).toISOString(),
      },
    },
  ];
  assert.deepEqual(selectVisibleFriendPins(future, true, REF_NOW), []);
});

test("Sandbox store defaults share_location OFF and reacts to the opt-in toggle", () => {
  const store = createSandboxFriendsStore(REF_NOW);
  assert.equal(store.shareLocationOnMap, false);
  assert.deepEqual(sandboxVisiblePins(store, REF_NOW), []);

  sandboxSetShareLocation(store, true);
  assert.equal(store.shareLocationOnMap, true);
  assert.equal(sandboxVisiblePins(store, REF_NOW).length, 2);

  // Blocking a friend that is currently on the map removes their pin too.
  const result = sandboxApplyAction(store, "frn_am_accepted", "block", REF_NOW);
  assert.equal(result.ok, true);
  assert.deepEqual(
    sandboxVisiblePins(store, REF_NOW).map((p) => p.friendship_id),
    ["frn_io_accepted"],
  );

  // Turning the opt-in back off hides everything again.
  sandboxSetShareLocation(store, false);
  assert.deepEqual(sandboxVisiblePins(store, REF_NOW), []);
});

test("RO/EN copy carries the GDPR label and no Turkish cedillas", () => {
  const ro = getFriendsCopy("ro");
  const en = getFriendsCopy("en");
  assert.equal(ro.shareLocationLabel, "Locația mea pe hartă");
  assert.equal(en.shareLocationLabel, "My location on the map");
  assert.equal(ro.title, "Prieteni");
  assert.equal(en.title, "Friends");
  const cedilla = /[\u015E\u015F\u0162\u0163]/;
  for (const value of Object.values(ro)) {
    assert.equal(cedilla.test(value), false, `cedilla in RO copy: ${value}`);
  }
});

test("Shared theme bridge matches packages/shared tokens", () => {
  assert.equal(DEFAULT_THEME_MODE, SHARED_DEFAULT_THEME_MODE);
  assert.equal(ENABLED_TIERS, SHARED_ENABLED_TIERS);
  assert.equal(getThemeTokens("night_oled"), sharedGetThemeTokens("night_oled"));
  const light = getThemeTokens("light_plum");
  assert.equal(light.brand.orchidStart, "#9428AA");
  assert.equal(light.accent.coral, "#DF2349");
});

test("Static invariants: zero raw hex, zero className, zero cedillas, zero deprecated libs", () => {
  const ownedFiles = [
    path.join(MOBILE_ROOT, "app", "friends.tsx"),
    path.join(MOBILE_ROOT, "src", "features", "friends", "friendsStore.mjs"),
    path.join(MOBILE_ROOT, "src", "features", "friends", "friendsStore.d.ts"),
    path.join(MOBILE_ROOT, "src", "features", "friends", "friendsStore.d.mts"),
    path.join(MOBILE_ROOT, "src", "features", "friends", "sharedBridge.mjs"),
    path.join(MOBILE_ROOT, "src", "features", "friends", "sharedBridge.d.ts"),
    path.join(MOBILE_ROOT, "src", "features", "friends", "sharedBridge.d.mts"),
    path.join(MOBILE_ROOT, "src", "features", "friends", "i18n.ts"),
    path.join(MOBILE_ROOT, "src", "features", "friends", "Icons.tsx"),
    path.join(MOBILE_ROOT, "src", "features", "friends", "useFriendsStore.ts"),
    path.join(MOBILE_ROOT, "src", "features", "friends", "index.ts"),
    path.join(MOBILE_ROOT, "tests", "friends.test.ts"),
  ];

  const cedillaPattern = new RegExp("[\u015E\u015F\u0162\u0163]");
  const typoLabel = "Urmeaz" + "a:";
  const bannedExpoAudioVideo = "expo-" + "av";
  const rawHexPattern = /(?<![\w&])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?!\w)/i;

  for (const filePath of ownedFiles) {
    const content = fs.readFileSync(filePath, "utf8");
    assert.equal(cedillaPattern.test(content), false, `Turkish cedilla found in ${filePath}`);
    assert.equal(content.includes(typoLabel), false, `Diacritic typo found in ${filePath}`);
    assert.equal(content.includes(bannedExpoAudioVideo), false, `Banned dep in ${filePath}`);

    const rel = path.relative(MOBILE_ROOT, filePath).split(path.sep).join("/");
    if (rel.startsWith("app/") || rel.startsWith("src/")) {
      assert.equal(/\bclassName\s*=/.test(content), false, `className= found in ${rel}`);
      assert.equal(rawHexPattern.test(content), false, `Raw hex literal found in ${rel}`);
    }
  }

  const screen = fs.readFileSync(path.join(MOBILE_ROOT, "app", "friends.tsx"), "utf8");
  assert.ok(screen.includes("react-native-safe-area-context"));
  assert.ok(screen.includes("StyleSheet.create"));
  assert.ok(screen.includes("useFriendsStore"));
  assert.equal(screen.includes("FlatList"), false);
});

test("Friends screen wires the GDPR opt-in through S7 AppStateContext", () => {
  const hookSource = fs.readFileSync(
    path.join(MOBILE_ROOT, "src", "features", "friends", "useFriendsStore.ts"),
    "utf8",
  );
  assert.ok(hookSource.includes('from "../../state/AppStateContext"'));
  assert.ok(hookSource.includes("useAppState()"));
  assert.ok(hookSource.includes("share_location_on_map"));
  assert.ok(hookSource.includes("updateUserSettings"));

  const screenSource = fs.readFileSync(path.join(MOBILE_ROOT, "app", "friends.tsx"), "utf8");
  assert.ok(screenSource.includes('from "../src/state/AppStateContext"'));
});
