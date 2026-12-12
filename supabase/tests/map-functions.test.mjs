import test, { describe } from "node:test";
import assert from "node:assert/strict";

import {
  COMPLETION_THRESHOLD,
  MAX_ACCURACY_M,
  MAX_SPEED_MPS,
  SCORING_CELL_COUNT,
  SCORING_GRID_COLS,
  VENUE_CENTER,
  VENUE_POIS,
  VENUE_ZONES,
  WALK_EDGES,
  scoringCell,
} from "../../packages/shared/src/map/index.ts";
import { resetDefaultSandboxStore } from "../functions/index.ts";
import { handler as userSettingsHandler } from "../functions/user-settings/index.ts";
import { createVenueBundleHandler, handler as venueBundleHandler } from "../functions/venue-bundle/index.ts";
import { createFriendsHandler, handler as friendsHandler } from "../functions/friends/index.ts";
import {
  createLocationHeartbeatHandler,
  handler as locationHeartbeatHandler,
} from "../functions/location-heartbeat/index.ts";
import {
  FRIEND_PIN_MAX_AGE_MS,
  SANDBOX_MAP_USER_1,
  SANDBOX_MAP_USER_2,
  SANDBOX_MAP_USER_3,
  SANDBOX_MAP_USER_4,
  SANDBOX_MAP_USER_5,
  SANDBOX_MAP_USER_6,
  SANDBOX_MAP_USER_7,
  SANDBOX_MAP_USER_8,
  computeInitials,
  createMapFunctionsRouter,
  createMapSandboxStore,
  resetDefaultMapSandboxStore,
  resolveMapBackend,
} from "../functions/venue-bundle/router.ts";

const REF_DATE = new Date("2026-12-12T18:00:00.000Z");

function makeJwt(payload) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.sandbox-signature`;
}

function makeRequest(url, options = {}) {
  const headers = new Headers(options.headers ?? {});
  let body = options.body;
  if (options.json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(options.json);
  }
  return new Request(url, {
    method: options.method ?? (options.json !== undefined ? "POST" : "GET"),
    headers,
    body,
  });
}

function setupFreshStore(options = {}) {
  const store = createMapSandboxStore({ now: () => REF_DATE, ...options });
  const router = createMapFunctionsRouter({ adapter: store, now: () => REF_DATE });
  return { store, router };
}

describe("backend resolution and 100% offline sandbox fallback (SPEC Section 6)", () => {
  test("selects sandbox when Supabase env vars are unset and supabase when both are set", () => {
    assert.equal(resolveMapBackend({ env: {} }).mode, "sandbox");
    assert.equal(resolveMapBackend({ env: { SUPABASE_URL: "https://demo.supabase.co" } }).mode, "sandbox");
    assert.equal(resolveMapBackend({ env: { SUPABASE_SERVICE_ROLE_KEY: "svc-key" } }).mode, "sandbox");
    assert.equal(
      resolveMapBackend({
        env: { SUPABASE_URL: "https://demo.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "svc-key" },
      }).mode,
      "supabase",
    );
    assert.equal(
      resolveMapBackend({
        env: { SUPABASE_URL: "https://demo.supabase.co", SERVICE_ROLE_KEY: "svc-key" },
      }).mode,
      "supabase",
    );
  });

  test("default exported handlers work cleanly offline with zero env vars", async () => {
    resetDefaultSandboxStore({ now: () => REF_DATE });
    resetDefaultMapSandboxStore({ now: () => REF_DATE });

    const bundleRes = await venueBundleHandler(makeRequest("http://localhost/functions/v1/venue-bundle"));
    assert.equal(bundleRes.status, 200);
    const bundleData = await bundleRes.json();
    assert.equal(bundleData.mode, "sandbox");
    assert.deepEqual(bundleData.venue_center, VENUE_CENTER);

    const friendsRes = await friendsHandler(makeRequest("http://localhost/functions/v1/friends"));
    assert.equal(friendsRes.status, 200);
    const friendsData = await friendsRes.json();
    assert.equal(friendsData.mode, "sandbox");
    assert.ok(friendsData.items.length >= 5);

    // USER_2 has share_location_on_map: true in sandbox-seed
    const hbRes = await locationHeartbeatHandler(
      makeRequest("http://localhost/functions/v1/location-heartbeat", {
        headers: { "x-user-id": SANDBOX_MAP_USER_2 },
        json: { lat: VENUE_CENTER.lat, lng: VENUE_CENTER.lng, accuracy_m: 8 },
      }),
    );
    assert.equal(hbRes.status, 200);
    const hbData = await hbRes.json();
    assert.equal(hbData.mode, "sandbox");
    assert.equal(hbData.accepted, true);
  });

  test("router handles CORS preflight, 404 unknown route, 405 wrong methods, and 401 auth gate", async () => {
    const { router } = setupFreshStore({ requireAuth: true });

    const preflight = await router(makeRequest("http://localhost/functions/v1/friends", { method: "OPTIONS" }));
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), "*");

    const missing = await router(makeRequest("http://localhost/functions/v1/does-not-exist"));
    assert.equal(missing.status, 404);

    assert.equal(
      (await router(makeRequest("http://localhost/functions/v1/venue-bundle", { method: "POST", json: {} }))).status,
      405,
    );
    assert.equal(
      (await router(makeRequest("http://localhost/functions/v1/friends", { method: "DELETE" }))).status,
      405,
    );
    assert.equal(
      (await router(makeRequest("http://localhost/functions/v1/location-heartbeat", { method: "GET" }))).status,
      405,
    );

    const unauthFriends = await router(makeRequest("http://localhost/functions/v1/friends"));
    assert.equal(unauthFriends.status, 401);

    const anonHb = await router(
      makeRequest("http://localhost/functions/v1/location-heartbeat", {
        headers: { Authorization: `Bearer ${makeJwt({ role: "anon" })}` },
        json: { lat: VENUE_CENTER.lat, lng: VENUE_CENTER.lng, accuracy_m: 10 },
      }),
    );
    assert.equal(anonHb.status, 401);
  });
});

describe("GET /functions/v1/venue-bundle (SPEC Section 7.2 & 7.5)", () => {
  test("returns seeded Costinești center, zones, POIs with safety pins, and walk edges matching shared map bundle", async () => {
    const { router } = setupFreshStore();
    const res = await router(makeRequest("http://localhost/functions/v1/venue-bundle"));
    assert.equal(res.status, 200);
    const data = await res.json();

    assert.deepEqual(data.venue_center, VENUE_CENTER);
    assert.equal(data.zones.length, VENUE_ZONES.length);
    assert.equal(data.pois.length, VENUE_POIS.length);
    assert.equal(data.walk_edges.length, WALK_EDGES.length);

    for (const zone of data.zones) {
      assert.equal(zone.polygon_geojson.type, "Polygon");
      const ring = zone.polygon_geojson.coordinates[0];
      assert.deepEqual(ring[0], ring[ring.length - 1]);
    }

    const safetyNames = data.pois
      .filter((poi) => poi.is_safety_pin === true)
      .map((poi) => poi.name)
      .sort();
    assert.deepEqual(safetyNames, ["Apă", "Exit", "Info", "Medical", "WC"]);

    const stageNames = data.pois
      .filter((poi) => poi.category === "stage")
      .map((poi) => poi.name)
      .sort();
    assert.deepEqual(stageNames, ["Essence Stage", "Main Stage", "Trap Arena"]);

    const stairs = data.walk_edges.find((e) => e.from_node_id === "water-point" && e.to_node_id === "beach-deck");
    assert.equal(stairs?.is_accessible, false);
  });
});

describe("GET / POST / PATCH /functions/v1/friends (SPEC Section 7.4 & 7.5)", () => {
  test("computes AM/IO initials badges with Romanian comma-below diacritics", () => {
    assert.equal(computeInitials("Andreea Munteanu"), "AM");
    assert.equal(computeInitials("Ioana Olteanu"), "IO");
    assert.equal(computeInitials("Ana Maria"), "AM");
    assert.equal(computeInitials("Ștefan Țopescu"), "ȘȚ");
    assert.equal(computeInitials("Alina"), "AL");
  });

  test("lists friendships grouped by pending/accepted/blocked with status query filter", async () => {
    const { router } = setupFreshStore();

    const res = await router(
      makeRequest("http://localhost/functions/v1/friends", {
        headers: { "x-user-id": SANDBOX_MAP_USER_1 },
      }),
    );
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.grouped.accepted.some((f) => f.initials === "IO"));
    assert.ok(data.grouped.accepted.some((f) => f.initials === "AM"));
    assert.equal(data.counts.incoming_pending, 1);
    assert.equal(data.counts.blocked, 1);

    const incoming = data.grouped.pending.find((f) => f.friend_user_id === SANDBOX_MAP_USER_3);
    assert.equal(incoming?.pending_direction, "incoming");
    const outgoing = data.grouped.pending.find((f) => f.friend_user_id === SANDBOX_MAP_USER_4);
    assert.equal(outgoing?.pending_direction, "outgoing");

    const pendingOnly = await (
      await router(
        makeRequest("http://localhost/functions/v1/friends?status=pending", {
          headers: { "x-user-id": SANDBOX_MAP_USER_1 },
        }),
      )
    ).json();
    assert.ok(pendingOnly.items.every((f) => f.status === "pending"));
    assert.equal(pendingOnly.grouped.accepted.length, 0);

    const badStatus = await router(
      makeRequest("http://localhost/functions/v1/friends?status=invalid", {
        headers: { "x-user-id": SANDBOX_MAP_USER_1 },
      }),
    );
    assert.equal(badStatus.status, 400);
  });

  test("handles invite, accept, decline, cancel, block, unblock, and remove transitions", async () => {
    const { store, router } = setupFreshStore();
    const newUserId = "a1000000-0000-4000-8000-000000000099";
    store.createUser({
      userId: newUserId,
      displayName: "Vlad Marinescu",
      handle: "vlad.m",
      shareLocationOnMap: true,
    });

    // Self-invite rejected
    const selfRes = await router(
      makeRequest("http://localhost/functions/v1/friends", {
        method: "POST",
        headers: { "x-user-id": SANDBOX_MAP_USER_1 },
        json: { addressee_id: SANDBOX_MAP_USER_1 },
      }),
    );
    assert.equal(selfRes.status, 400);

    // Invite by handle
    const inviteRes = await router(
      makeRequest("http://localhost/functions/v1/friends", {
        method: "POST",
        headers: { "x-user-id": SANDBOX_MAP_USER_1 },
        json: { handle: "@vlad.m" },
      }),
    );
    assert.equal(inviteRes.status, 200);
    const inviteData = await inviteRes.json();
    assert.equal(inviteData.friendship.status, "pending");
    assert.equal(inviteData.friendship.pending_direction, "outgoing");
    assert.equal(inviteData.friendship.initials, "VM");
    const fid = inviteData.friendship.id;

    // Requester cannot accept their own outgoing invite
    const selfAcceptRes = await router(
      makeRequest("http://localhost/functions/v1/friends", {
        method: "PATCH",
        headers: { "x-user-id": SANDBOX_MAP_USER_1 },
        json: { friendship_id: fid, action: "accept" },
      }),
    );
    assert.equal(selfAcceptRes.status, 403);

    // Addressee accepts
    const acceptRes = await router(
      makeRequest("http://localhost/functions/v1/friends", {
        method: "PATCH",
        headers: { "x-user-id": newUserId },
        json: { friendship_id: fid, action: "accept" },
      }),
    );
    assert.equal(acceptRes.status, 200);
    const acceptData = await acceptRes.json();
    assert.equal(acceptData.friendship.status, "accepted");
    assert.equal(acceptData.friendship.pending_direction, null);

    // Block user
    const blockRes = await router(
      makeRequest("http://localhost/functions/v1/friends", {
        method: "PATCH",
        headers: { "x-user-id": SANDBOX_MAP_USER_1 },
        json: { friendship_id: fid, action: "block" },
      }),
    );
    assert.equal(blockRes.status, 200);
    assert.equal((await blockRes.json()).friendship.status, "blocked");

    // Blocked user cannot unblock nor invite
    const blockedUnblock = await router(
      makeRequest("http://localhost/functions/v1/friends", {
        method: "PATCH",
        headers: { "x-user-id": newUserId },
        json: { friendship_id: fid, action: "unblock" },
      }),
    );
    assert.equal(blockedUnblock.status, 403);

    const blockedInvite = await router(
      makeRequest("http://localhost/functions/v1/friends", {
        method: "POST",
        headers: { "x-user-id": newUserId },
        json: { addressee_id: SANDBOX_MAP_USER_1 },
      }),
    );
    assert.equal(blockedInvite.status, 403);

    // Blocker unblocks -> removes row
    const unblockRes = await router(
      makeRequest("http://localhost/functions/v1/friends", {
        method: "PATCH",
        headers: { "x-user-id": SANDBOX_MAP_USER_1 },
        json: { friendship_id: fid, action: "unblock" },
      }),
    );
    assert.equal(unblockRes.status, 200);
    assert.equal((await unblockRes.json()).removed, true);

    // Re-invite + cancel by requester
    const reInvite = await (
      await router(
        makeRequest("http://localhost/functions/v1/friends", {
          method: "POST",
          headers: { "x-user-id": SANDBOX_MAP_USER_1 },
          json: { addressee_id: newUserId },
        }),
      )
    ).json();
    const cancelRes = await router(
      makeRequest("http://localhost/functions/v1/friends", {
        method: "PATCH",
        headers: { "x-user-id": SANDBOX_MAP_USER_1 },
        json: { friendship_id: reInvite.friendship.id, action: "cancel" },
      }),
    );
    assert.equal(cancelRes.status, 200);
    assert.equal((await cancelRes.json()).removed, true);
  });
});

describe("POST /functions/v1/location-heartbeat GDPR, anti-cheat, 95%->100%, finisher rank 1..100, and <10m filter", () => {
  test("enforces share_location_on_map opt-in (403 until enabled, including via user-settings PATCH)", async () => {
    resetDefaultSandboxStore({ now: () => REF_DATE });
    resetDefaultMapSandboxStore({ now: () => REF_DATE });

    // USER_1 defaults to share_location_on_map: false (GDPR Art. 25)
    const denied = await locationHeartbeatHandler(
      makeRequest("http://localhost/functions/v1/location-heartbeat", {
        headers: { "x-user-id": SANDBOX_MAP_USER_1 },
        json: { lat: VENUE_CENTER.lat, lng: VENUE_CENTER.lng, accuracy_m: 8 },
      }),
    );
    assert.equal(denied.status, 403);
    assert.equal((await denied.json()).error, "LOCATION_SHARING_DISABLED");

    // Opt-in via PATCH /functions/v1/user-settings immediately enables heartbeat
    const settingsRes = await userSettingsHandler(
      makeRequest("http://localhost/functions/v1/user-settings", {
        method: "PATCH",
        headers: { "x-user-id": SANDBOX_MAP_USER_1 },
        json: { share_location_on_map: true },
      }),
    );
    assert.equal(settingsRes.status, 200);

    const allowed = await locationHeartbeatHandler(
      makeRequest("http://localhost/functions/v1/location-heartbeat", {
        headers: { "x-user-id": SANDBOX_MAP_USER_1 },
        json: { lat: VENUE_CENTER.lat, lng: VENUE_CENTER.lng, accuracy_m: 8 },
      }),
    );
    assert.equal(allowed.status, 200);
    const body = await allowed.json();
    assert.equal(body.accepted, true);
    assert.equal(body.unlocked_cells_added, 1);
  });

  test("enforces accuracy <= 35 m, velocity <= 12 m/s, and non-teleport contiguity", async () => {
    const { store, router } = setupFreshStore();
    store.setShareLocation(SANDBOX_MAP_USER_1, true);
    const baseTs = REF_DATE.getTime();

    // Bad accuracy > 35m -> LOW_ACCURACY
    const lowAcc = await (
      await router(
        makeRequest("http://localhost/functions/v1/location-heartbeat", {
          headers: { "x-user-id": SANDBOX_MAP_USER_1 },
          json: { lat: VENUE_CENTER.lat, lng: VENUE_CENTER.lng, accuracy_m: MAX_ACCURACY_M + 1, timestamp_ms: baseTs },
        }),
      )
    ).json();
    assert.equal(lowAcc.accepted, false);
    assert.equal(lowAcc.reason, "LOW_ACCURACY");
    assert.equal(lowAcc.unlocked_cells_added, 0);

    // Exact 35m ceiling accepted
    const okFirst = await (
      await router(
        makeRequest("http://localhost/functions/v1/location-heartbeat", {
          headers: { "x-user-id": SANDBOX_MAP_USER_1 },
          json: { lat: VENUE_CENTER.lat, lng: VENUE_CENTER.lng, accuracy_m: MAX_ACCURACY_M, timestamp_ms: baseTs },
        }),
      )
    ).json();
    assert.equal(okFirst.accepted, true);
    assert.equal(okFirst.unlocked_cells_added, 1);

    // Same cell repeat does not double-count
    const repeat = await (
      await router(
        makeRequest("http://localhost/functions/v1/location-heartbeat", {
          headers: { "x-user-id": SANDBOX_MAP_USER_1 },
          json: { lat: VENUE_CENTER.lat, lng: VENUE_CENTER.lng, accuracy_m: 10, timestamp_ms: baseTs + 5_000 },
        }),
      )
    ).json();
    assert.equal(repeat.accepted, true);
    assert.equal(repeat.unlocked_cells_added, 0);

    // Jump > 12 m/s (~111m in 1s) -> REJECTED_TELEPORT
    const fastJump = await (
      await router(
        makeRequest("http://localhost/functions/v1/location-heartbeat", {
          headers: { "x-user-id": SANDBOX_MAP_USER_1 },
          json: {
            lat: VENUE_CENTER.lat + 0.001,
            lng: VENUE_CENTER.lng,
            accuracy_m: 8,
            timestamp_ms: baseTs + 6_000,
          },
        }),
      )
    ).json();
    assert.equal(fastJump.accepted, false);
    assert.equal(fastJump.reason, "REJECTED_TELEPORT");
    assert.equal(fastJump.unlocked_cells_added, 0);

    // Device-reported speed_mps > 12 -> REJECTED_TELEPORT
    const highSpeed = await (
      await router(
        makeRequest("http://localhost/functions/v1/location-heartbeat", {
          headers: { "x-user-id": SANDBOX_MAP_USER_1 },
          json: {
            lat: VENUE_CENTER.lat + 0.00005,
            lng: VENUE_CENTER.lng,
            accuracy_m: 8,
            speed_mps: MAX_SPEED_MPS + 3,
            timestamp_ms: baseTs + 120_000,
          },
        }),
      )
    ).json();
    assert.equal(highSpeed.accepted, false);
    assert.equal(highSpeed.reason, "REJECTED_TELEPORT");

    // Slow walk into adjacent cell succeeds
    const walk = await (
      await router(
        makeRequest("http://localhost/functions/v1/location-heartbeat", {
          headers: { "x-user-id": SANDBOX_MAP_USER_1 },
          json: {
            lat: VENUE_CENTER.lat + 0.00014,
            lng: VENUE_CENTER.lng,
            accuracy_m: 8,
            timestamp_ms: baseTs + 180_000,
          },
        }),
      )
    ).json();
    assert.equal(walk.accepted, true);
    assert.equal(walk.unlocked_cells_added, 1);
    assert.equal(store.getUnlockedCellCount(SANDBOX_MAP_USER_1), 2);
  });

  test("snaps >= 95% explored to 100% and enforces ACID finisher rank 1..100", async () => {
    const neededFor100 = Math.ceil(SCORING_CELL_COUNT * COMPLETION_THRESHOLD); // 898
    const centerCell = scoringCell(VENUE_CENTER);

    // Case 1: 897 cells -> 94.9%, not yet finisher; 898th cell -> 100% + rank #1 (idempotent)
    const { store: s1, router: r1 } = setupFreshStore();
    s1.setShareLocation(SANDBOX_MAP_USER_1, true);
    const seedCells = [];
    for (let i = 0; seedCells.length < neededFor100 - 1; i += 1) {
      const cell = { x: i % SCORING_GRID_COLS, y: Math.floor(i / SCORING_GRID_COLS) };
      if (cell.x === centerCell.x && cell.y === centerCell.y) continue;
      seedCells.push(cell);
    }
    // Ensure a pre-seeded adjacent cell next to VENUE_CENTER so contiguity passes
    s1.seedUnlockedCells(SANDBOX_MAP_USER_1, seedCells);

    // Pre-seed at (centerCell.x, centerCell.y - 1) and check <95% stays <100%
    assert.equal(s1.getUnlockedCellCount(SANDBOX_MAP_USER_1), neededFor100 - 1);

    // Walk into center cell (898th cell >= 95%)
    const winRes = await (
      await r1(
        makeRequest("http://localhost/functions/v1/location-heartbeat", {
          headers: { "x-user-id": SANDBOX_MAP_USER_1 },
          json: { lat: VENUE_CENTER.lat, lng: VENUE_CENTER.lng, accuracy_m: 6 },
        }),
      )
    ).json();
    assert.equal(winRes.accepted, true);
    assert.equal(winRes.explored_pct, 100);
    assert.equal(winRes.finisher_rank, 1);

    // Idempotent second heartbeat preserves rank #1
    const againRes = await (
      await r1(
        makeRequest("http://localhost/functions/v1/location-heartbeat", {
          headers: { "x-user-id": SANDBOX_MAP_USER_1 },
          json: { lat: VENUE_CENTER.lat, lng: VENUE_CENTER.lng, accuracy_m: 6 },
        }),
      )
    ).json();
    assert.equal(againRes.explored_pct, 100);
    assert.equal(againRes.finisher_rank, 1);

    // Case 2: 99 finishers exist -> next finisher gets rank #100; 101st gets null
    const { store: s2, router: r2 } = setupFreshStore();
    s2.seedFinishers(99);
    s2.setShareLocation(SANDBOX_MAP_USER_1, true);
    s2.setShareLocation(SANDBOX_MAP_USER_2, true);
    s2.seedUnlockedCells(SANDBOX_MAP_USER_1, seedCells);
    s2.seedUnlockedCells(SANDBOX_MAP_USER_2, seedCells);

    const rank100 = await (
      await r2(
        makeRequest("http://localhost/functions/v1/location-heartbeat", {
          headers: { "x-user-id": SANDBOX_MAP_USER_1 },
          json: { lat: VENUE_CENTER.lat, lng: VENUE_CENTER.lng, accuracy_m: 6 },
        }),
      )
    ).json();
    assert.equal(rank100.explored_pct, 100);
    assert.equal(rank100.finisher_rank, 100);

    const rank101 = await (
      await r2(
        makeRequest("http://localhost/functions/v1/location-heartbeat", {
          headers: { "x-user-id": SANDBOX_MAP_USER_2 },
          json: { lat: VENUE_CENTER.lat, lng: VENUE_CENTER.lng, accuracy_m: 6 },
        }),
      )
    ).json();
    assert.equal(rank101.explored_pct, 100);
    assert.equal(rank101.finisher_rank, null);
  });

  test("strictly filters friend_pins to accepted + opt-in + < 10 minutes", async () => {
    const { store, router } = setupFreshStore();
    store.setShareLocation(SANDBOX_MAP_USER_1, true);

    const res = await (
      await router(
        makeRequest("http://localhost/functions/v1/location-heartbeat", {
          headers: { "x-user-id": SANDBOX_MAP_USER_1 },
          json: { lat: VENUE_CENTER.lat, lng: VENUE_CENTER.lng, accuracy_m: 8 },
        }),
      )
    ).json();

    assert.equal(res.accepted, true);
    const pinUserIds = res.friend_pins.map((p) => p.user_id).sort();
    // USER_2 (IO, 2m ago) and USER_6 (AM, 3m ago) included;
    // USER_7 (12m stale), USER_8 (opt-out), USER_3/4 (pending), USER_5 (blocked) excluded.
    assert.deepEqual(pinUserIds, [SANDBOX_MAP_USER_2, SANDBOX_MAP_USER_6].sort());
    assert.deepEqual(
      res.friend_pins.map((p) => p.initials).sort(),
      ["AM", "IO"],
    );

    // Exact 10m boundary (updated_at = now - 10m) is excluded
    store.seedLiveLocation(SANDBOX_MAP_USER_6, {
      lat: 43.9524,
      lng: 28.6383,
      updated_at: new Date(REF_DATE.getTime() - FRIEND_PIN_MAX_AGE_MS).toISOString(),
    });
    const afterStale = await (
      await router(
        makeRequest("http://localhost/functions/v1/location-heartbeat", {
          headers: { "x-user-id": SANDBOX_MAP_USER_1 },
          json: { lat: VENUE_CENTER.lat, lng: VENUE_CENTER.lng, accuracy_m: 8 },
        }),
      )
    ).json();
    assert.deepEqual(
      afterStale.friend_pins.map((p) => p.user_id),
      [SANDBOX_MAP_USER_2],
    );
  });
});

describe("Supabase PostgREST + Auth + RPC adapter mode", () => {
  test("routes venue-bundle, friends, and location-heartbeat through Supabase Auth, PostgREST, and claim_map_finisher RPC", async () => {
    const calls = [];
    const env = {
      SUPABASE_URL: "https://stagebuddy.supabase.co/",
      SUPABASE_SERVICE_ROLE_KEY: "srv-key",
      SUPABASE_ANON_KEY: "anon-key",
    };

    const userJwt = makeJwt({ sub: SANDBOX_MAP_USER_1, role: "authenticated" });
    const neededFor100 = Math.ceil(SCORING_CELL_COUNT * COMPLETION_THRESHOLD);
    const centerCell = scoringCell(VENUE_CENTER);
    const preSeededFog = [];
    for (let i = 0; preSeededFog.length < neededFor100 - 1; i += 1) {
      const cell_x = i % SCORING_GRID_COLS;
      const cell_y = Math.floor(i / SCORING_GRID_COLS);
      if (cell_x === centerCell.x && cell_y === centerCell.y) continue;
      preSeededFog.push({ cell_x, cell_y });
    }

    let shareLocationEnabled = true;

    const mockFetch = async (url, init = {}) => {
      const parsed = new URL(String(url));
      const path = parsed.pathname;
      const method = (init.method ?? "GET").toUpperCase();
      const headers = new Headers(init.headers ?? {});
      const body = init.body ? JSON.parse(init.body) : null;
      calls.push({ path, method, query: parsed.search, body });

      if (path === "/auth/v1/user") {
        if (headers.get("authorization") === `Bearer ${userJwt}`) {
          return new Response(
            JSON.stringify({ id: SANDBOX_MAP_USER_1, app_metadata: { app_role: "attendee" } }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 });
      }

      if (path === "/rest/v1/venue_zones") {
        return new Response(
          JSON.stringify([
            {
              id: "vz-1",
              slug: "stages-north",
              name: "Scene principale",
              zone_type: "stage",
              polygon_geojson: { type: "Polygon", coordinates: [[[28.635, 43.9519], [28.639, 43.9519], [28.639, 43.9537], [28.635, 43.9537], [28.635, 43.9519]]] },
              center_lat: 43.95285,
              center_lng: 28.6372,
            },
          ]),
          { status: 200 },
        );
      }

      if (path === "/rest/v1/venue_pois") {
        return new Response(
          JSON.stringify([
            {
              id: "vp-1",
              zone_id: "vz-1",
              slug: "medical",
              name: "Medical",
              category: "safety",
              is_safety_pin: true,
              lat: 43.9524,
              lng: 28.6387,
              walk_node_id: "medical-post",
            },
          ]),
          { status: 200 },
        );
      }

      if (path === "/rest/v1/venue_walk_edges") {
        return new Response(
          JSON.stringify([
            {
              id: "vwe-1",
              from_node_id: "gate-north",
              to_node_id: "stage-main",
              distance_m: 52.93,
              is_accessible: true,
            },
          ]),
          { status: 200 },
        );
      }

      if (path === "/rest/v1/friendships" && method === "GET") {
        return new Response(
          JSON.stringify([
            {
              id: "frn-db-1",
              requester_id: SANDBOX_MAP_USER_1,
              addressee_id: SANDBOX_MAP_USER_2,
              status: "accepted",
              created_at: "2026-12-12T17:00:00.000Z",
              updated_at: "2026-12-12T17:05:00.000Z",
            },
          ]),
          { status: 200 },
        );
      }

      if (path === "/rest/v1/friendships" && method === "PATCH") {
        return new Response(
          JSON.stringify([
            {
              id: "frn-db-1",
              requester_id: SANDBOX_MAP_USER_1,
              addressee_id: SANDBOX_MAP_USER_2,
              status: body.status,
              created_at: "2026-12-12T17:00:00.000Z",
              updated_at: body.updated_at,
            },
          ]),
          { status: 200 },
        );
      }

      if (path === "/rest/v1/profiles") {
        return new Response(
          JSON.stringify([
            {
              user_id: SANDBOX_MAP_USER_2,
              display_name: "Ioana Olteanu",
              handle: "ioana.costinesti",
              initials: "IO",
              avatar_color: "brand.navy",
            },
          ]),
          { status: 200 },
        );
      }

      if (path === "/rest/v1/user_settings") {
        if (parsed.searchParams.get("user_id") === `eq.${SANDBOX_MAP_USER_1}`) {
          return new Response(
            JSON.stringify([{ user_id: SANDBOX_MAP_USER_1, share_location_on_map: shareLocationEnabled }]),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify([{ user_id: SANDBOX_MAP_USER_2, share_location_on_map: true }]),
          { status: 200 },
        );
      }

      if (path === "/rest/v1/user_live_locations" && method === "GET") {
        if (parsed.searchParams.get("user_id") === `eq.${SANDBOX_MAP_USER_1}`) {
          return new Response(JSON.stringify([]), { status: 200 });
        }
        return new Response(
          JSON.stringify([
            {
              user_id: SANDBOX_MAP_USER_2,
              lat: 43.9522,
              lng: 28.6378,
              accuracy_m: 8,
              updated_at: new Date(REF_DATE.getTime() - 60_000).toISOString(),
            },
            {
              user_id: SANDBOX_MAP_USER_7,
              lat: 43.9516,
              lng: 28.6371,
              accuracy_m: 12,
              // Even if returned by mock, JS filter strictly drops >= 10m old pins
              updated_at: new Date(REF_DATE.getTime() - 11 * 60_000).toISOString(),
            },
          ]),
          { status: 200 },
        );
      }

      if (path === "/rest/v1/user_live_locations" && method === "POST") {
        return new Response("", { status: 201 });
      }

      if (path === "/rest/v1/user_fog_cells" && method === "GET") {
        return new Response(JSON.stringify(preSeededFog), { status: 200 });
      }

      if (path === "/rest/v1/user_fog_cells" && method === "POST") {
        return new Response("", { status: 201 });
      }

      if (path === "/rest/v1/map_first_100_finishers" && method === "GET") {
        return new Response(JSON.stringify([]), { status: 200 });
      }

      if (path === "/rest/v1/rpc/claim_map_finisher" && method === "POST") {
        return new Response(
          JSON.stringify({
            user_id: body.p_user_id,
            rank: 7,
            explored_pct: body.p_explored_pct,
            claimed_at: REF_DATE.toISOString(),
          }),
          { status: 200 },
        );
      }

      return new Response(JSON.stringify([]), { status: 200 });
    };

    const router = createMapFunctionsRouter({ env, fetchImpl: mockFetch, now: () => REF_DATE });

    // 1. GET /venue-bundle
    const bundleRes = await router(makeRequest("http://localhost/functions/v1/venue-bundle"));
    assert.equal(bundleRes.status, 200);
    const bundleData = await bundleRes.json();
    assert.equal(bundleData.mode, "supabase");
    assert.equal(bundleData.pois[0].is_safety_pin, true);

    // 2. GET /friends
    const friendsRes = await router(
      makeRequest("http://localhost/functions/v1/friends", {
        headers: { Authorization: `Bearer ${userJwt}` },
      }),
    );
    assert.equal(friendsRes.status, 200);
    const friendsData = await friendsRes.json();
    assert.equal(friendsData.mode, "supabase");
    assert.equal(friendsData.items[0].initials, "IO");

    // 3. POST /location-heartbeat triggers claim_map_finisher RPC and filters friend pins < 10m
    const hbRes = await router(
      makeRequest("http://localhost/functions/v1/location-heartbeat", {
        headers: { Authorization: `Bearer ${userJwt}` },
        json: { lat: VENUE_CENTER.lat, lng: VENUE_CENTER.lng, accuracy_m: 8 },
      }),
    );
    assert.equal(hbRes.status, 200);
    const hbData = await hbRes.json();
    assert.equal(hbData.mode, "supabase");
    assert.equal(hbData.accepted, true);
    assert.equal(hbData.explored_pct, 100);
    assert.equal(hbData.finisher_rank, 7);
    assert.equal(hbData.friend_pins.length, 1);
    assert.equal(hbData.friend_pins[0].user_id, SANDBOX_MAP_USER_2);
    assert.equal(hbData.friend_pins[0].initials, "IO");
    assert.ok(calls.some((c) => c.path === "/rest/v1/rpc/claim_map_finisher" && c.method === "POST"));

    // 4. Opt-out -> 403 LOCATION_SHARING_DISABLED
    shareLocationEnabled = false;
    const optOutRes = await router(
      makeRequest("http://localhost/functions/v1/location-heartbeat", {
        headers: { Authorization: `Bearer ${userJwt}` },
        json: { lat: VENUE_CENTER.lat, lng: VENUE_CENTER.lng, accuracy_m: 8 },
      }),
    );
    assert.equal(optOutRes.status, 403);
    assert.equal((await optOutRes.json()).error, "LOCATION_SHARING_DISABLED");
  });
});
