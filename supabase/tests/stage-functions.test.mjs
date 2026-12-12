import test, { describe } from "node:test";
import assert from "node:assert/strict";

import {
  createStageScheduleHandler,
  handler as stageScheduleHandler,
} from "../functions/stage-schedule/index.ts";
import { createStageVoteHandler } from "../functions/stage-vote/index.ts";
import { createLightshowCueHandler } from "../functions/lightshow-cue/index.ts";
import { createStageWeatherHandler } from "../functions/stage-weather/index.ts";
import {
  CUE_LEAD_MS,
  MAX_LIGHTSHOW_HZ,
  QUORUM_MIN,
  SAFE_MOSAIC_PALETTE,
  SPLIT_MAX,
  SPLIT_MIN,
  SHOWCASE_ARTIST_ID,
  StageSandboxStore,
} from "../functions/stage-schedule/store.ts";
import { resolveStageBackend } from "../functions/stage-schedule/backend.ts";

const ENDED_ARTIST_ID = "ar100000-0000-4000-8000-000000000004";
const CANCELED_ARTIST_ID = "ar100000-0000-4000-8000-000000000005";
const PRIVATE_ARTIST_ID = "ar100000-0000-4000-8000-000000000003";
const FROZEN_NOW = () => new Date("2026-12-12T21:45:00.000Z");

function makeStore() {
  return new StageSandboxStore({ now: FROZEN_NOW });
}

function getRequest(path = "http://edge/functions/v1/stage-schedule", headers = {}) {
  return new Request(path, { method: "GET", headers });
}

function postRequest(body, headers = {}) {
  return new Request("http://edge/functions/v1/stage", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const PINGS = [
  { client_sent_ms: 1000, server_recv_ms: 1500, client_recv_ms: 1040 },
  { client_sent_ms: 2000, server_recv_ms: 2505, client_recv_ms: 2030 },
  { client_sent_ms: 3000, server_recv_ms: 3502, client_recv_ms: 3020 },
];

describe("offline sandbox backend resolution (docs/SPEC.md Section 6)", () => {
  test("selects sandbox mode when Supabase env vars are unset", () => {
    assert.equal(resolveStageBackend({ env: {} }).mode, "sandbox");
    assert.equal(
      resolveStageBackend({ env: { SUPABASE_URL: "https://demo.supabase.co" } }).mode,
      "sandbox",
    );
    assert.equal(
      resolveStageBackend({ env: { SUPABASE_SERVICE_ROLE_KEY: "svc" } }).mode,
      "sandbox",
    );
  });

  test("selects supabase mode only when URL and a service-role key are both set", () => {
    assert.equal(
      resolveStageBackend({
        env: { SUPABASE_URL: "https://demo.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "svc" },
      }).mode,
      "supabase",
    );
    assert.equal(
      resolveStageBackend({
        env: { SUPABASE_URL: "https://demo.supabase.co", SERVICE_ROLE_KEY: "svc" },
      }).mode,
      "supabase",
    );
  });
});

describe("GET /functions/v1/stage-schedule", () => {
  test("returns stages, the LIVE artist with its split bar, lineup, tracks, and 2-camera livestreams", async () => {
    const handle = createStageScheduleHandler({ backend: makeStore() });
    const response = await handle(getRequest());
    assert.equal(response.status, 200);
    const body = await response.json();

    assert.equal(body.mode, "sandbox");
    assert.ok(body.stages.some((s) => s.is_main && s.name === "MAIN STAGE"));
    assert.equal(body.live_artist.display_name, "ALBERT NBN");
    assert.equal(body.live_artist.status, "LIVE");
    assert.equal(body.live_artist.voting_visibility, "PUBLIC_BAR");
    assert.deepEqual(body.live_artist.hero_pills, ["Trap", "Română", "✦ Light show", "Clear 20°C"]);

    const lineupNames = body.lineup.map((a) => a.display_name);
    assert.deepEqual(lineupNames, ["ALEX VELEA", "MGK"]);
    assert.ok(body.lineup.every((a) => a.status === "SCHEDULED"));

    assert.ok(body.top_tracks.length >= 3);
    assert.deepEqual(
      body.top_tracks.map((t) => t.rank),
      [...body.top_tracks.map((t) => t.rank)].sort((a, b) => a - b),
    );

    const cameras = body.livestreams.map((l) => l.camera).sort();
    assert.deepEqual(cameras, ["crowd", "stage"]);
  });

  test("the numberless split bar never carries a percent or number shown to the UI, only fractions", async () => {
    const handle = createStageScheduleHandler({ backend: makeStore() });
    const body = await (await handle(getRequest())).json();
    const split = body.live_artist.split;
    assert.ok(split.notch_fraction >= SPLIT_MIN && split.notch_fraction <= SPLIT_MAX);
    assert.ok(Math.abs(split.up_fraction + split.down_fraction - 1) < 1e-9);
  });

  test("exported default handler works with no injected backend (offline)", async () => {
    const response = await stageScheduleHandler(getRequest());
    assert.equal(response.status, 200);
    assert.equal((await response.json()).mode, "sandbox");
  });

  test("rejects non-GET methods", async () => {
    const handle = createStageScheduleHandler({ backend: makeStore() });
    const response = await handle(postRequest({}));
    assert.equal(response.status, 405);
  });
});

describe("showcase LIVE artist quorum and visibility mode (docs/SPEC.md Section 8.2)", () => {
  test("pre-seeds >= 25 verified votes so the split bar is revealed past quorum", async () => {
    const handle = createStageScheduleHandler({ backend: makeStore() });
    const body = await (await handle(getRequest())).json();
    assert.ok(body.live_artist.split.total_votes >= QUORUM_MIN);
    assert.equal(body.live_artist.split.quorum_reached, true);
    assert.equal(body.live_artist.revealed, true);
  });

  test("exposes PUBLIC_BAR for the showcase artist and PRIVATE_FOH_PULSE for the front-of-house set", async () => {
    const store = makeStore();
    const schedule = store.getSchedule();
    assert.equal(schedule.live_artist.voting_visibility, "PUBLIC_BAR");
    const privateArtist = schedule.lineup.find((a) => a.id === PRIVATE_ARTIST_ID);
    assert.equal(privateArtist.voting_visibility, "PRIVATE_FOH_PULSE");
  });
});

describe("POST /functions/v1/stage-vote", () => {
  test("rejects anonymous callers with 401", async () => {
    const handle = createStageVoteHandler({ backend: makeStore() });
    const response = await handle(postRequest({ artist_id: SHOWCASE_ARTIST_ID, direction: "up" }));
    assert.equal(response.status, 401);
  });

  test("enforces the linked-ticket gate with 403 for unlinked users", async () => {
    const handle = createStageVoteHandler({ backend: makeStore() });
    const response = await handle(
      postRequest(
        { artist_id: SHOWCASE_ARTIST_ID, direction: "up" },
        { "x-user-id": "stranger-no-ticket" },
      ),
    );
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, "TICKET_NOT_LINKED");
  });

  test("accepts a linked ticket holder and returns numberless split fractions only", async () => {
    const handle = createStageVoteHandler({ backend: makeStore() });
    const response = await handle(
      postRequest(
        { artist_id: SHOWCASE_ARTIST_ID, direction: "down" },
        { "x-user-id": "seed-fan-0001" },
      ),
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.direction, "down");
    assert.equal(body.voting_visibility, "PUBLIC_BAR");
    assert.equal(body.revealed, true);
    assert.ok(body.split.notch_fraction >= SPLIT_MIN && body.split.notch_fraction <= SPLIT_MAX);
    assert.equal(typeof body.split.up_fraction, "number");
  });

  test("enforces the 5s toggle cooldown with 429", async () => {
    const handle = createStageVoteHandler({ backend: makeStore() });
    const first = await handle(
      postRequest({ artist_id: SHOWCASE_ARTIST_ID, direction: "up" }, { "x-user-id": "seed-fan-0010" }),
    );
    assert.equal(first.status, 200);
    const second = await handle(
      postRequest({ artist_id: SHOWCASE_ARTIST_ID, direction: "down" }, { "x-user-id": "seed-fan-0010" }),
    );
    assert.equal(second.status, 429);
    assert.equal((await second.json()).error, "VOTE_COOLDOWN");
  });

  test("allows a toggle again once the 5s cooldown elapses", async () => {
    let clock = Date.parse("2026-12-12T21:45:00.000Z");
    const store = new StageSandboxStore({ now: () => new Date(clock) });
    const handle = createStageVoteHandler({ backend: store });
    const first = await handle(
      postRequest({ artist_id: SHOWCASE_ARTIST_ID, direction: "up" }, { "x-user-id": "seed-fan-0011" }),
    );
    assert.equal(first.status, 200);
    clock += 6_000;
    const second = await handle(
      postRequest({ artist_id: SHOWCASE_ARTIST_ID, direction: "down" }, { "x-user-id": "seed-fan-0011" }),
    );
    assert.equal(second.status, 200);
  });

  test("returns HTTP 409 'Live set ended — voting closed' on an ENDED set past grace", async () => {
    const handle = createStageVoteHandler({ backend: makeStore() });
    const response = await handle(
      postRequest({ artist_id: ENDED_ARTIST_ID, direction: "up" }, { "x-user-id": "seed-fan-0002" }),
    );
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error, "LIVE_SET_ENDED");
  });

  test("still accepts votes within the +5s ENDED grace window", async () => {
    const graceNow = () => new Date("2026-12-12T21:00:03.000Z"); // 3s after THE MOTANS ended at 21:00
    const store = new StageSandboxStore({ now: graceNow });
    const handle = createStageVoteHandler({ backend: store });
    const response = await handle(
      postRequest({ artist_id: ENDED_ARTIST_ID, direction: "up" }, { "x-user-id": "seed-fan-0003" }),
    );
    assert.equal(response.status, 200);
  });

  test("rejects unknown artists with 404 and bad input with 400", async () => {
    const handle = createStageVoteHandler({ backend: makeStore() });
    const notFound = await handle(
      postRequest({ artist_id: "ar999999-0000-4000-8000-000000009999", direction: "up" }, { "x-user-id": "seed-fan-0004" }),
    );
    assert.equal(notFound.status, 404);
    const badDirection = await handle(
      postRequest({ artist_id: SHOWCASE_ARTIST_ID, direction: "maybe" }, { "x-user-id": "seed-fan-0004" }),
    );
    assert.equal(badDirection.status, 400);
  });
});

describe("POST /functions/v1/lightshow-cue (docs/SPEC.md Section 8.2)", () => {
  test("runs the 3-ping min-RTT handshake and schedules start_at_utc = server_now + 2000ms", async () => {
    const store = makeStore();
    const handle = createLightshowCueHandler({ backend: store });
    const response = await handle(postRequest({ artist_id: SHOWCASE_ARTIST_ID, pings: PINGS }));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.min_rtt_ms, 20); // smallest (client_recv - client_sent)
    const expectedStart = new Date(FROZEN_NOW().getTime() + CUE_LEAD_MS).toISOString();
    assert.equal(body.start_at_utc, expectedStart);
    assert.equal(body.skew_ok, true);
  });

  test("hard clamps the flash frequency to <= 2.5 Hz and emits a red-free safe mosaic palette", async () => {
    const handle = createLightshowCueHandler({ backend: makeStore() });
    const body = await (await handle(postRequest({ artist_id: SHOWCASE_ARTIST_ID, pings: PINGS }))).json();
    assert.ok(body.frequency_hz <= MAX_LIGHTSHOW_HZ);
    assert.deepEqual(body.palette, [...SAFE_MOSAIC_PALETTE]);
    const banned = ["#FF0000", "#DC2626", "#EF4444"];
    assert.ok(body.palette.every((c) => !banned.includes(c.toUpperCase())));
  });

  test("clamps Gentle Glow sets to <= 0.5 Hz", async () => {
    const handle = createLightshowCueHandler({ backend: makeStore() });
    const body = await (await handle(postRequest({ artist_id: PRIVATE_ARTIST_ID, pings: PINGS }))).json();
    assert.equal(body.gentle_glow, true);
    assert.ok(body.frequency_hz <= 0.5);
  });

  test("requires at least 3 pings", async () => {
    const handle = createLightshowCueHandler({ backend: makeStore() });
    const response = await handle(
      postRequest({ artist_id: SHOWCASE_ARTIST_ID, pings: PINGS.slice(0, 2) }),
    );
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "INSUFFICIENT_PINGS");
  });
});

describe("GET /functions/v1/stage-weather (docs/SPEC.md Section 8.2)", () => {
  test("returns the Costinești ALARO-4 forecast with an ~23 KB payload", async () => {
    const handle = createStageWeatherHandler({ backend: makeStore() });
    const response = await handle(getRequest("http://edge/functions/v1/stage-weather"));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.location.name, "Costinești");
    assert.equal(body.source, "ALARO-4");
    assert.ok(body.hourly.length >= 48);
    assert.equal(body.daily.length, 7);
    assert.ok(body.payload_bytes >= 20_000 && body.payload_bytes <= 26_000);
    assert.equal(typeof body.current.temperature_2m, "number");
    assert.equal(typeof body.current.summary_i18n.ro, "string");
  });

  test("daily forecast covers a full 7 days with finite extrema", async () => {
    const body = makeStore().getWeather();
    assert.equal(body.daily.length, 7);
    for (const day of body.daily) {
      assert.ok(Number.isFinite(day.temperature_2m_max));
      assert.ok(Number.isFinite(day.temperature_2m_min));
      assert.ok(day.temperature_2m_max >= day.temperature_2m_min);
    }
  });
});

describe("Fan Relief refund requests (docs/SPEC.md Section 8.2)", () => {
  test("records a refund request for a CANCELED set and rejects a LIVE one", () => {
    const store = makeStore();
    const auth = { userId: "seed-fan-0001", ticketLinked: true, ticketVerified: true };
    const refund = store.requestRefund({ auth, artistId: CANCELED_ARTIST_ID });
    assert.equal(refund.reason, "CANCELED");
    assert.equal(refund.artist_id, CANCELED_ARTIST_ID);
    assert.throws(
      () => store.requestRefund({ auth, artistId: SHOWCASE_ARTIST_ID }),
      (err) => err.code === "SET_NOT_REFUNDABLE" && err.status === 409,
    );
  });
});
