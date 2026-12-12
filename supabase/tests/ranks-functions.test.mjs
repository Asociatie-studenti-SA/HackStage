import test, { describe } from "node:test";
import assert from "node:assert/strict";

import { computeLeaderboardScoreFromIso } from "../../packages/shared/src/ranks/index.ts";
import { resetDefaultSandboxStore } from "../functions/index.ts";
import { handler as creatorSyncHandler, createCreatorSyncHandler } from "../functions/creator-sync/index.ts";
import { handler as leaderboardsHandler, createLeaderboardsHandler } from "../functions/leaderboards/index.ts";
import {
  classifyPollTier,
  computeLeaderboardScore,
  createRanksFunctionsRouter,
  createRanksSandboxStore,
  resetDefaultRanksSandboxStore,
  resolveRanksBackend,
  runFiveLayerAntiFraud,
  VIDEO_BOARD_IDS,
  VIDEO_PLATFORMS,
} from "../functions/leaderboards/router.ts";

const USER_1 = "a1000000-0000-4000-8000-000000000001"; // Andreea (18+, VIP)
const USER_2 = "a1000000-0000-4000-8000-000000000002"; // Ioana (18+, GA)
const USER_3 = "a1000000-0000-4000-8000-000000000003"; // Radu (18+, PROMENADE)
const USER_4 = "a1000000-0000-4000-8000-000000000004"; // Bianca (15yo minor)
const USER_5 = "a1000000-0000-4000-8000-000000000005"; // Mihai (wbt_ops, 18+)
const VID_1 = "e1000000-0000-4000-8000-000000000001";
const REF_DATE = new Date("2026-07-10T22:00:00.000Z");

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

async function readJson(response) {
  return response.json();
}

function setupFreshStores() {
  resetDefaultSandboxStore({ now: () => REF_DATE });
  const store = resetDefaultRanksSandboxStore({ now: () => REF_DATE });
  const router = createRanksFunctionsRouter({ ranksAdapter: store, now: () => REF_DATE });
  return { store, router };
}

describe("backend resolution and default offline Tier 4 handlers", () => {
  test("selects sandbox when Supabase env vars are unset and supabase when configured", () => {
    assert.equal(resolveRanksBackend({ env: {} }).mode, "sandbox");
    assert.equal(resolveRanksBackend({ env: { SUPABASE_URL: "https://demo.supabase.co" } }).mode, "sandbox");
    assert.equal(resolveRanksBackend({ env: { SUPABASE_SERVICE_ROLE_KEY: "svc-key" } }).mode, "sandbox");
    assert.equal(
      resolveRanksBackend({
        env: { SUPABASE_URL: "https://demo.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "svc-key" },
      }).mode,
      "supabase",
    );
    assert.equal(
      resolveRanksBackend({
        env: { SUPABASE_URL: "https://demo.supabase.co", SERVICE_ROLE_KEY: "svc-key" },
      }).mode,
      "supabase",
    );
  });

  test("default exported leaderboards and creator-sync handlers run 100% offline with zero env vars", async () => {
    resetDefaultSandboxStore({ now: () => REF_DATE });
    resetDefaultRanksSandboxStore({ now: () => REF_DATE });

    const lbRes = await leaderboardsHandler(makeRequest("http://localhost/functions/v1/leaderboards"));
    assert.equal(lbRes.status, 200);
    const lbData = await readJson(lbRes);
    assert.equal(lbData.is_offline_sandbox, true);
    assert.equal(lbData.overview_cards.length, 6);
    assert.equal(lbData.primii_100.items.length, 100);

    const syncRes = await creatorSyncHandler(
      makeRequest("http://localhost/functions/v1/creator-sync", {
        json: { platform: "youtube", handle: "@andreea.bp" },
      }),
    );
    assert.equal(syncRes.status, 200);
    const syncData = await readJson(syncRes);
    assert.equal(syncData.synced, true);
    assert.equal(syncData.sync_mode, "sandbox");
  });

  test("router handles CORS preflight, 404 unknown routes, and 405 method errors", async () => {
    const { router } = setupFreshStores();

    const preflight = await router(makeRequest("http://localhost/functions/v1/leaderboards", { method: "OPTIONS" }));
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), "*");

    const notFound = await router(makeRequest("http://localhost/functions/v1/non-existent"));
    assert.equal(notFound.status, 404);

    const wrongGetSync = await router(makeRequest("http://localhost/functions/v1/creator-sync", { method: "GET" }));
    assert.equal(wrongGetSync.status, 405);

    const wrongPostLb = await router(
      makeRequest("http://localhost/functions/v1/leaderboards", { method: "POST", json: {} }),
    );
    assert.equal(wrongPostLb.status, 405);
  });
});

describe("IEEE-754 deterministic tie-breaker and 3-tier adaptive polling", () => {
  test("computeLeaderboardScore preserves integer precision up to 10^8 and breaks ties by earlier timestamp", () => {
    const older = computeLeaderboardScore(100_000_000, "2026-07-10T10:00:00.000Z");
    const newer = computeLeaderboardScore(100_000_000, "2026-07-10T10:05:00.000Z");
    assert.ok(older > 100_000_000);
    assert.ok(older < 100_000_001);
    assert.ok(older > newer);

    const higherMetric = computeLeaderboardScore(100_000_001, "2026-07-10T12:00:00.000Z");
    assert.ok(higherMetric > older);
  });

  test("classifyPollTier splits Hot (10m), Warm (30m), and Cold (240m)", () => {
    const hotByRank = classifyPollTier({ rank: 120, createdAtIso: "2026-07-08T00:00:00.000Z", now: REF_DATE });
    assert.deepEqual(hotByRank, { poll_tier: "HOT", poll_interval_minutes: 10 });

    const hotByAge = classifyPollTier({ rank: 3000, createdAtIso: "2026-07-10T20:00:00.000Z", now: REF_DATE });
    assert.deepEqual(hotByAge, { poll_tier: "HOT", poll_interval_minutes: 10 });

    const warm = classifyPollTier({ rank: 900, createdAtIso: "2026-07-09T18:00:00.000Z", now: REF_DATE });
    assert.deepEqual(warm, { poll_tier: "WARM", poll_interval_minutes: 30 });

    const cold = classifyPollTier({ rank: 2500, createdAtIso: "2026-07-08T00:00:00.000Z", now: REF_DATE });
    assert.deepEqual(cold, { poll_tier: "COLD", poll_interval_minutes: 240 });
  });
});

describe("GET /functions/v1/leaderboards 10-board filtering, windows, metrics, and metadata", () => {
  test("filters cleanly across all 10 video boards and all 3 windows (Azi | Săptămâna | Total)", async () => {
    const { router } = setupFreshStores();

    assert.equal(VIDEO_BOARD_IDS.length, 10);

    for (const platform of VIDEO_PLATFORMS) {
      for (const metric of ["Vizualizări", "Aprecieri"]) {
        for (const window of ["Azi", "Săptămâna", "Total"]) {
          const url =
            `http://localhost/functions/v1/leaderboards?platform=${platform}` +
            `&metric=${encodeURIComponent(metric)}&window=${encodeURIComponent(window)}`;
          const res = await router(makeRequest(url, { headers: { "x-user-id": USER_1 } }));
          assert.equal(res.status, 200, `Failed for ${platform} ${metric} ${window}`);
          const data = await readJson(res);

          assert.equal(data.platform, platform);
          assert.equal(data.metric, metric);
          assert.equal(data.window, window);
          assert.equal(data.available_boards.length, 12);
          assert.ok(data.items.length >= 3, `Expected >= 3 items on ${platform} ${metric} ${window}`);
          assert.equal(data.items[0].rank, 1);
          assert.equal(data.items[0].medal_color, "#F5C542");
          assert.equal(data.items[0].medal_ink, "#111827");
          assert.equal(data.items[1].medal_color, "#A8B0BC");
          assert.equal(data.items[1].medal_ink, "#111827");
          assert.equal(data.items[2].medal_color, "#CD853F");
          assert.equal(data.items[2].medal_ink, "#111827");

          for (let i = 1; i < data.items.length; i += 1) {
            assert.ok(
              data.items[i - 1].score >= data.items[i].score,
              `Expected descending score order on ${platform} ${metric} ${window}`,
            );
            assert.equal(data.items[i].rank, i + 1);
          }

          assert.deepEqual(data.items[0].thumbnail_size_pt, { width: 27, height: 48 });
          assert.equal(data.items[0].thumbnail_aspect_ratio, "9:16");
        }
      }
    }

    // Direct board= param works identically for all 10 boards
    for (const boardId of VIDEO_BOARD_IDS) {
      const res = await router(
        makeRequest(`http://localhost/functions/v1/leaderboards?board=${boardId}`, {
          headers: { "x-user-id": USER_1 },
        }),
      );
      assert.equal(res.status, 200);
      const data = await readJson(res);
      assert.equal(data.board_id, boardId);
    }

    // Azi excludes older day-1 clips that appear in Săptămâna and Total
    const inAppToday = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/leaderboards?platform=in_app&window=Azi", {
          headers: { "x-user-id": USER_1 },
        }),
      ),
    );
    const inAppWeek = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/leaderboards?platform=in_app&window=S%C4%83pt%C4%83m%C3%A2na", {
          headers: { "x-user-id": USER_1 },
        }),
      ),
    );
    assert.equal(inAppToday.items.some((item) => item.handle === "@radu.drops"), false);
    assert.equal(inAppWeek.items.some((item) => item.handle === "@radu.drops"), true);

    // Vizualizări vs Aprecieri sort differently on in_app
    const inAppLikes = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/leaderboards?platform=in_app&metric=Aprecieri&window=Azi", {
          headers: { "x-user-id": USER_1 },
        }),
      ),
    );
    const nonAlcoholViewsOrder = inAppToday.items.filter((i) => !i.is_18_plus_alcohol).map((i) => i.handle);
    const nonAlcoholLikesOrder = inAppLikes.items.filter((i) => !i.is_18_plus_alcohol).map((i) => i.handle);
    assert.equal(nonAlcoholViewsOrder[0], "@ioana.costinesti");
    assert.equal(nonAlcoholLikesOrder[0], "@vlad.vlogs");

    // #publicitate badge carries WCAG dark ink on #FCD34D
    const colaItem = inAppLikes.items.find((i) => i.handle === "@vlad.vlogs");
    assert.equal(colaItem?.is_sponsored, true);
    assert.equal(colaItem?.disclosure_badge, "#publicitate");
    assert.deepEqual(colaItem?.disclosure_badge_colors, { bg: "#FCD34D", text: "#111827" });
  });

  test("rejects invalid query params with 400", async () => {
    const { router } = setupFreshStores();

    for (const badUrl of [
      "http://localhost/functions/v1/leaderboards?window=luna",
      "http://localhost/functions/v1/leaderboards?metric=comments",
      "http://localhost/functions/v1/leaderboards?platform=twitch",
      "http://localhost/functions/v1/leaderboards?board=unknown_board",
      "http://localhost/functions/v1/leaderboards?board=tiktok_views&platform=youtube",
      "http://localhost/functions/v1/leaderboards?board=tiktok_views&metric=Aprecieri",
      "http://localhost/functions/v1/leaderboards?limit=0",
      "http://localhost/functions/v1/leaderboards?offset=-1",
    ]) {
      const res = await router(makeRequest(badUrl));
      assert.equal(res.status, 400, `Expected 400 for ${badUrl}`);
    }
  });
});

describe("<18 alcohol exclusion, Primii 100 list, sticky viewer rank, and QUARANTINED_REVIEW gating", () => {
  test("excludes 18+ alcohol clips for <18 minors, unlinked, and anonymous viewers while showing to 18+", async () => {
    const { router } = setupFreshStores();

    // Adult (USER_1) sees 18+ Ursus clips across platforms and overview cards
    const adultRes = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/leaderboards?platform=tiktok&window=Azi", {
          headers: { "x-user-id": USER_1 },
        }),
      ),
    );
    assert.equal(adultRes.viewer_age_tier, "18_PLUS_VERIFIED");
    assert.equal(adultRes.alcohol_excluded, false);
    assert.equal(adultRes.items[0].is_18_plus_alcohol, true);
    assert.equal(adultRes.items[0].handle, "@ursus.night");

    // Minor (USER_4, Bianca 15yo) receives ZERO 18+ alcohol clips across ALL 10 boards + overview cards
    for (const boardId of VIDEO_BOARD_IDS) {
      const minorRes = await readJson(
        await router(
          makeRequest(`http://localhost/functions/v1/leaderboards?board=${boardId}&window=Azi`, {
            headers: { "x-user-id": USER_4 },
          }),
        ),
      );
      assert.equal(minorRes.viewer_age_tier, "MINOR_OR_UNVERIFIED");
      assert.equal(minorRes.alcohol_excluded, true);
      assert.equal(minorRes.items.some((item) => item.is_18_plus_alcohol), false);
      assert.equal(minorRes.items[0].rank, 1);

      for (const card of minorRes.overview_cards) {
        assert.equal(card.top3.some((entry) => entry.is_18_plus_alcohol), false);
      }
    }

    // Non-alcohol #publicitate entries remain visible to minors
    const minorInApp = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/leaderboards?board=in_app_views&window=Azi", {
          headers: { "x-user-id": USER_4 },
        }),
      ),
    );
    assert.equal(minorInApp.items.some((i) => i.is_sponsored && !i.is_18_plus_alcohol), true);

    // Anonymous JWT also excludes 18+ alcohol clips and sets viewer_rank to null
    const anonRes = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/leaderboards?platform=ig_pro&window=Azi", {
          headers: { Authorization: `Bearer ${makeJwt({ role: "anon" })}` },
        }),
      ),
    );
    assert.equal(anonRes.alcohol_excluded, true);
    assert.equal(anonRes.items.some((i) => i.is_18_plus_alcohol), false);
    assert.equal(anonRes.viewer_rank, null);
  });

  test("serves Primii 100 Verificați and Map Exploration boards with #100 cutoff and sticky viewer rank", async () => {
    const { router } = setupFreshStores();

    const primiiRes = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/leaderboards?board=primii_100", {
          headers: { "x-user-id": USER_1 },
        }),
      ),
    );
    assert.equal(primiiRes.board_id, "primii_100");
    assert.equal(primiiRes.items.length, 100);
    assert.equal(primiiRes.primii_100.badge_label, "Primii 100 Verificați");
    assert.equal(primiiRes.primii_100.badge_color, "#38BDF8");
    assert.equal(primiiRes.primii_100.total_claimed, 100);
    assert.equal(primiiRes.viewer_rank.rank, 12);
    assert.equal(primiiRes.viewer_rank.is_first_100, true);
    assert.match(primiiRes.viewer_rank.label_ro, /^Locul tău · #12 · Top \d+%$/);

    // map_exploration includes runners-up past #100 with is_first_100: false (Total window: USER_3 at 88.5% = #102)
    const mapRes = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/leaderboards?board=map_exploration&window=Total&limit=100&offset=98", {
          headers: { "x-user-id": USER_3 },
        }),
      ),
    );
    assert.equal(mapRes.total_entries, 103);
    assert.equal(mapRes.items[0].rank, 99);
    assert.equal(mapRes.items[1].rank, 100);
    assert.equal(mapRes.items[1].is_first_100, true);
    assert.equal(mapRes.items[2].rank, 101);
    assert.equal(mapRes.items[2].is_first_100, false);
    assert.equal(mapRes.viewer_rank.rank, 102);
    assert.equal(mapRes.viewer_rank.is_first_100, false);

    // S20/S21 board aliases & overview scope also resolve cleanly
    for (const aliasQuery of [
      "board=inapp_views",
      "board=instagram_views",
      "board=facebook_views",
      "board=map_first100",
      "board=map_first_100",
      "scope=overview&window=today",
    ]) {
      const aliasRes = await router(makeRequest(`http://localhost/functions/v1/leaderboards?${aliasQuery}`));
      assert.equal(aliasRes.status, 200, `Expected 200 for ${aliasQuery}`);
    }

    // Unranked viewer on fb_pro receives non-punitive sticky footer CTA
    const unrankedRes = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/leaderboards?platform=fb_pro", {
          headers: { "x-user-id": USER_3 },
        }),
      ),
    );
    assert.equal(unrankedRes.viewer_rank.ranked, false);
    assert.equal(unrankedRes.viewer_rank.rank, null);
    assert.equal(unrankedRes.viewer_rank.cta_label_ro, "Creează clip");
  });

  test("gates QUARANTINED_REVIEW entries out of public rankings while showing calm status to owner", async () => {
    const { router } = setupFreshStores();

    // Public viewer (USER_1) never sees USER_5's quarantined 88k clip on public board or quarantined_entries
    const publicRes = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/leaderboards?platform=in_app&window=Azi", {
          headers: { "x-user-id": USER_1 },
        }),
      ),
    );
    assert.equal(publicRes.items.some((item) => item.user_id === USER_5), false);
    assert.equal(publicRes.quarantined_entries.length, 0);

    // Owner (USER_5) sees calm "Verificare automată în curs" in quarantined_entries & sticky footer
    const ownerRes = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/leaderboards?platform=in_app&window=Azi", {
          headers: { "x-user-id": USER_5 },
        }),
      ),
    );
    assert.equal(ownerRes.items.some((item) => item.user_id === USER_5), false);
    assert.equal(ownerRes.quarantined_entries.length, 1);
    assert.equal(ownerRes.quarantined_entries[0].fraud_status, "QUARANTINED_REVIEW");
    assert.equal(ownerRes.quarantined_entries[0].status_badge_ro, "Verificare automată în curs");
    assert.equal(ownerRes.viewer_rank.fraud_status, "QUARANTINED_REVIEW");
    assert.equal(ownerRes.viewer_rank.label_ro, "Verificare automată în curs");
  });
});

describe("POST /functions/v1/creator-sync validation and 5-layer anti-fraud gate", () => {
  test("validates YouTube/TikTok/IG Pro handles, IG Pro / FB Page gates, and 1:1 ticket ownership", async () => {
    const { store, router } = setupFreshStores();

    // Invalid handles rejected with 400
    for (const badHandle of ["", "bad handle", "https://youtube.com/@x", "user..name", "a"]) {
      const badRes = await router(
        makeRequest("http://localhost/functions/v1/creator-sync", {
          headers: { "x-user-id": USER_1 },
          json: { platform: "tiktok", handle: badHandle },
        }),
      );
      assert.equal(badRes.status, 400, `Expected 400 for handle "${badHandle}"`);
    }

    // Personal Instagram account permanently blocked (422 IG_PRO_ACCOUNT_REQUIRED)
    const igPersonalRes = await router(
      makeRequest("http://localhost/functions/v1/creator-sync", {
        headers: { "x-user-id": USER_1 },
        json: { platform: "ig_pro", handle: "@andreea.bp", account_type: "PERSONAL" },
      }),
    );
    assert.equal(igPersonalRes.status, 422);
    const igPersonalBody = await readJson(igPersonalRes);
    assert.equal(igPersonalBody.error, "IG_PRO_ACCOUNT_REQUIRED");

    // Personal/Professional Mode Facebook blocked (422 FB_PAGE_REQUIRED)
    const fbPersonalRes = await router(
      makeRequest("http://localhost/functions/v1/creator-sync", {
        headers: { "x-user-id": USER_1 },
        json: { platform: "fb_pro", handle: "@andreea.page", account_type: "PROFESSIONAL_MODE" },
      }),
    );
    assert.equal(fbPersonalRes.status, 422);
    assert.equal((await readJson(fbPersonalRes)).error, "FB_PAGE_REQUIRED");

    // Unlinked user without festival ticket fails Layer 1 ownership with 403
    const unlinkedRes = await router(
      makeRequest("http://localhost/functions/v1/creator-sync", {
        headers: { "x-user-id": "user-no-ticket" },
        json: { platform: "youtube", handle: "@unlinked.creator" },
      }),
    );
    assert.equal(unlinkedRes.status, 403);
    assert.equal((await readJson(unlinkedRes)).error, "TICKET_LINK_REQUIRED");

    // 1:1 Handle ownership collision rejected with 409 HANDLE_ALREADY_BOUND
    const collisionRes = await router(
      makeRequest("http://localhost/functions/v1/creator-sync", {
        headers: { "x-user-id": USER_2 },
        json: { platform: "tiktok", handle: "@ioana.dance" },
      }),
    );
    assert.equal(collisionRes.status, 409);
    assert.equal((await readJson(collisionRes)).error, "HANDLE_ALREADY_BOUND");

    // Minor cannot sync an 18+ alcohol clip
    const minorAlcoholRes = await router(
      makeRequest("http://localhost/functions/v1/creator-sync", {
        headers: { "x-user-id": USER_4 },
        json: {
          platform: "tiktok",
          handle: "@bianca.vibes",
          external_video_id: "tt-minor-alc",
          caption: "Promo #stagebuddy #publicitate",
          published_at: "2026-07-10T18:00:00.000Z",
          views_count: 1500,
          likes_count: 150,
          tmk_pdqf_hash: "tmk_pdqf_9988776655443322",
          is_18_plus_alcohol: true,
        },
      }),
    );
    assert.equal(minorAlcoholRes.status, 403);
    assert.equal((await readJson(minorAlcoholRes)).error, "AGE_RESTRICTED_18_PLUS");

    // Valid IG Pro & TikTok handle syncs pass cleanly
    const igOk = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/creator-sync", {
          headers: { "x-user-id": USER_2 },
          json: { platform: "ig_pro", handle: "@ioana.costinesti", account_type: "CREATOR_PRO" },
        }),
      ),
    );
    assert.equal(igOk.synced, true);
    assert.equal(igOk.sync_scope, "account");
    assert.equal(igOk.account.account_type, "CREATOR_PRO");
    assert.ok(store.listExternalAccounts().some((acc) => acc.handle === "@ioana.costinesti"));
  });

  test("runs all 5 anti-fraud layers, publishes VERIFIED clips into Top-3 with milestone notification, and quarantines anomalies", async () => {
    const { store, router } = setupFreshStores();

    // 1. Verified clip using Tab 1 video_id lineage (VID_1) enters TikTok Top 3 and triggers milestone notification
    const verifiedRes = await router(
      makeRequest("http://localhost/functions/v1/creator-sync", {
        headers: { "x-user-id": USER_1 },
        json: {
          platform: "tiktok",
          handle: "@andreea.bp",
          external_video_id: "tt-andreea-viral-top1",
          video_id: VID_1,
          caption: "Main stage fireworks #stagebuddy #beachplease",
          published_at: "2026-07-10T21:30:00.000Z",
          views_count: 150000,
          likes_count: 18000,
        },
      }),
    );
    assert.equal(verifiedRes.status, 200);
    const verifiedBody = await readJson(verifiedRes);
    assert.equal(verifiedBody.fraud_status, "VERIFIED");
    assert.equal(verifiedBody.anti_fraud.passed, true);
    assert.equal(verifiedBody.leaderboard_ranks.today, 1);
    assert.equal(verifiedBody.milestone_notification.category, "leaderboard");
    assert.equal(verifiedBody.milestone_notification.rank, 1);

    // Appears immediately on GET /functions/v1/leaderboards
    const lbAfterSync = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/leaderboards?platform=tiktok&window=Azi", {
          headers: { "x-user-id": USER_1 },
        }),
      ),
    );
    assert.equal(lbAfterSync.items[0].handle, "@andreea.bp");
    assert.equal(lbAfterSync.items[0].metric_value, 150000);

    // 2. Layer 2 fail: outside [festival_open, close + 72h]
    const outWindow = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/creator-sync", {
          headers: { "x-user-id": USER_1 },
          json: {
            platform: "youtube",
            handle: "@andreea.bp",
            external_video_id: "yt-late-clip",
            caption: "Late upload #stagebuddy",
            published_at: "2026-07-16T01:00:00.000Z",
            views_count: 10000,
            likes_count: 1000,
            tmk_pdqf_hash: "tmk_pdqf_1234123412341234",
          },
        }),
      ),
    );
    assert.equal(outWindow.fraud_status, "QUARANTINED_REVIEW");
    assert.deepEqual(outWindow.anti_fraud.failed_layers, ["festival_window"]);

    // 3. Layer 3 fail: sponsored clip missing #publicitate / #ad
    const missingAd = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/creator-sync", {
          headers: { "x-user-id": USER_1 },
          json: {
            platform: "tiktok",
            handle: "@andreea.bp",
            external_video_id: "tt-missing-ad",
            caption: "Sponsored drink #stagebuddy",
            published_at: "2026-07-10T18:00:00.000Z",
            views_count: 10000,
            likes_count: 900,
            tmk_pdqf_hash: "tmk_pdqf_2234123412341234",
            is_sponsored: true,
          },
        }),
      ),
    );
    assert.equal(missingAd.fraud_status, "QUARANTINED_REVIEW");
    assert.deepEqual(missingAd.anti_fraud.failed_layers, ["caption_hashtag"]);

    // 4. Layer 4 fail: stolen TMK+PDQF hash belonging to another user (@ioana.dance)
    const stolenLineage = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/creator-sync", {
          headers: { "x-user-id": USER_1 },
          json: {
            platform: "tiktok",
            handle: "@andreea.bp",
            external_video_id: "tt-stolen-clip",
            caption: "Reupload #stagebuddy",
            published_at: "2026-07-10T18:00:00.000Z",
            views_count: 10000,
            likes_count: 900,
            tmk_pdqf_hash: "tmk_pdqf_aa22bb33cc44dd55",
          },
        }),
      ),
    );
    assert.equal(stolenLineage.fraud_status, "QUARANTINED_REVIEW");
    assert.deepEqual(stolenLineage.anti_fraud.failed_layers, ["export_lineage"]);

    // 5a. Layer 5 fail: >35% likes/views ratio
    const highRatio = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/creator-sync", {
          headers: { "x-user-id": USER_1 },
          json: {
            platform: "youtube",
            handle: "@andreea.bp",
            external_video_id: "yt-like-farm",
            caption: "Shorts drop #stagebuddy",
            published_at: "2026-07-10T18:00:00.000Z",
            views_count: 1000,
            likes_count: 420,
            tmk_pdqf_hash: "tmk_pdqf_3234123412341234",
          },
        }),
      ),
    );
    assert.equal(highRatio.fraud_status, "QUARANTINED_REVIEW");
    assert.deepEqual(highRatio.anti_fraud.failed_layers, ["anomaly_check"]);
    assert.equal(highRatio.anti_fraud.shaming, false);
    assert.equal(highRatio.anti_fraud.status_label.ro, "Verificare automată în curs");

    // 5b. Layer 5 fail: <0.1% ratio on >50k view spike
    const botSpike = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/creator-sync", {
          headers: { "x-user-id": USER_1 },
          json: {
            platform: "youtube",
            handle: "@andreea.bp",
            external_video_id: "yt-bot-spike",
            caption: "Shorts spike #stagebuddy",
            published_at: "2026-07-10T18:00:00.000Z",
            views_count: 75000,
            likes_count: 30,
            tmk_pdqf_hash: "tmk_pdqf_4234123412341234",
          },
        }),
      ),
    );
    assert.equal(botSpike.fraud_status, "QUARANTINED_REVIEW");
    assert.deepEqual(botSpike.anti_fraud.failed_layers, ["anomaly_check"]);
    assert.equal(store.listFraudReviews().length, 5);

    // Direct runFiveLayerAntiFraud boundary check: exact 35% and 0.1% pass cleanly
    const boundaryPass = runFiveLayerAntiFraud({
      hasValidTicket: true,
      handleOwnedByOtherUser: false,
      publishedAtIso: "2026-07-15T23:59:59.999Z",
      festivalWindow: {
        openIso: "2026-07-08T00:00:00.000Z",
        closeIso: "2026-07-12T23:59:59.999Z",
        openMs: Date.parse("2026-07-08T00:00:00.000Z"),
        deadlineMs: Date.parse("2026-07-15T23:59:59.999Z"),
      },
      venueAttested: true,
      caption: "Boundary #stagebuddy",
      hashtags: ["#stagebuddy"],
      hasWatermark: false,
      requiresAdDisclosure: false,
      prizeEligible: true,
      tmkPdqfHash: "tmk_pdqf_0000111122223333",
      pdqThumbnailHash: null,
      duplicateLineageOwnerMismatch: false,
      duplicateThumbnailMismatch: false,
      viewsCount: 100_000,
      likesCount: 100,
      zScore: 2.1,
    });
    assert.equal(boundaryPass.passed, true);
    assert.equal(boundaryPass.status, "VERIFIED");
  });
});

describe("YouTube Data API v3 live mode and Supabase PostgREST adapter mode", () => {
  test("queries YouTube Data API v3 when YOUTUBE_API_KEY is configured and handles 404 channels", async () => {
    const store = createRanksSandboxStore({ now: () => REF_DATE });
    const mockYtFetch = async (url) => {
      const u = new URL(String(url));
      const handle = u.searchParams.get("forHandle");
      if (handle === "@missing.yt") {
        return new Response(JSON.stringify({ items: [] }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          items: [
            {
              id: "UC_LIVE_TEST",
              statistics: { subscriberCount: "28500", viewCount: "64000" },
            },
          ],
        }),
        { status: 200 },
      );
    };

    const ytHandler = createCreatorSyncHandler({
      ranksAdapter: store,
      env: { YOUTUBE_API_KEY: "yt-test-key" },
      fetchImpl: mockYtFetch,
      now: () => REF_DATE,
    });

    const okRes = await readJson(
      await ytHandler(
        makeRequest("http://localhost/functions/v1/creator-sync", {
          headers: { "x-user-id": USER_1 },
          json: { platform: "youtube", handle: "@andreea.bp" },
        }),
      ),
    );
    assert.equal(okRes.sync_mode, "live_youtube_v3");
    assert.equal(okRes.account.external_channel_id, "UC_LIVE_TEST");
    assert.equal(okRes.account.followers_count, 28500);

    const missingRes = await ytHandler(
      makeRequest("http://localhost/functions/v1/creator-sync", {
        headers: { "x-user-id": USER_1 },
        json: { platform: "youtube", handle: "@missing.yt" },
      }),
    );
    assert.equal(missingRes.status, 404);
    assert.equal((await readJson(missingRes)).error, "YOUTUBE_CHANNEL_NOT_FOUND");
  });

  test("routes leaderboards and creator-sync through Supabase Auth + PostgREST when env vars are set", async () => {
    const calls = [];
    const env = {
      SUPABASE_URL: "https://stagebuddy.supabase.co/",
      SUPABASE_SERVICE_ROLE_KEY: "srv-secret-key",
      SUPABASE_ANON_KEY: "anon-public-key",
    };

    const minorJwt = makeJwt({ sub: USER_4, role: "authenticated" });
    const adultJwt = makeJwt({ sub: USER_1, role: "authenticated" });

    const mockFetch = async (url, init = {}) => {
      const method = (init.method ?? "GET").toUpperCase();
      const body = init.body ? JSON.parse(init.body) : null;
      const headers = new Headers(init.headers ?? {});
      calls.push({ url: String(url), method, body });

      const parsed = new URL(String(url));
      const path = parsed.pathname;

      if (path === "/auth/v1/user") {
        if (headers.get("authorization") === `Bearer ${minorJwt}`) {
          return new Response(JSON.stringify({ id: USER_4, app_metadata: { app_role: "attendee" } }), { status: 200 });
        }
        if (headers.get("authorization") === `Bearer ${adultJwt}`) {
          return new Response(JSON.stringify({ id: USER_1, app_metadata: { app_role: "attendee" } }), { status: 200 });
        }
        return new Response(JSON.stringify({ error: "invalid_jwt" }), { status: 401 });
      }

      if (path === "/rest/v1/tickets") {
        const isMinor = parsed.searchParams.get("user_id") === `eq.${USER_4}`;
        return new Response(
          JSON.stringify([
            {
              id: isMinor ? "tkt-minor" : "tkt-adult",
              ticket_tier: isMinor ? "GA" : "VIP",
              is_adult_18_plus: !isMinor,
              age_tier: isMinor ? "MINOR_OR_UNVERIFIED" : "18_PLUS_VERIFIED",
              parental_consent_ok: true,
            },
          ]),
          { status: 200 },
        );
      }

      if (path === "/rest/v1/leaderboard_snapshots" && method === "GET") {
        return new Response(
          JSON.stringify([
            {
              id: "snap-alc",
              user_id: USER_2,
              board_id: "tiktok_views",
              platform: "tiktok",
              metric_kind: "views",
              time_window: "today",
              entry_key: "ursus-live-01",
              creator_handle: "@ursus.live",
              creator_display_name: "Ursus",
              creator_initials: "UR",
              is_sponsored: true,
              is_alcohol_content: true,
              is_age_restricted_18_plus: true,
              fraud_status: "VERIFIED",
              metric_value: 99000,
              created_epoch_sec: Math.floor(Date.parse("2026-07-10T20:00:00.000Z") / 1000),
              created_at: "2026-07-10T20:00:00.000Z",
            },
            {
              id: "snap-org",
              user_id: USER_2,
              board_id: "tiktok_views",
              platform: "tiktok",
              metric_kind: "views",
              time_window: "today",
              entry_key: "ioana-dance-01",
              creator_handle: "@ioana.dance",
              creator_display_name: "Ioana",
              creator_initials: "IO",
              is_sponsored: false,
              is_alcohol_content: false,
              is_age_restricted_18_plus: false,
              fraud_status: "VERIFIED",
              metric_value: 75000,
              created_epoch_sec: Math.floor(Date.parse("2026-07-10T18:00:00.000Z") / 1000),
              created_at: "2026-07-10T18:00:00.000Z",
            },
          ]),
          { status: 200 },
        );
      }

      if (path === "/rest/v1/map_first_100_finishers") {
        return new Response(
          JSON.stringify([
            { user_id: USER_1, rank: 1, explored_pct: 100, claimed_at: "2026-07-09T12:01:00.000Z", handle: "@andreea.bp" },
          ]),
          { status: 200 },
        );
      }

      if (path === "/rest/v1/creator_external_accounts" && method === "GET") {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (path === "/rest/v1/creator_external_accounts" && method === "POST") {
        return new Response(JSON.stringify([{ id: "cea-pg-1", ...body }]), { status: 201 });
      }
      if (path === "/rest/v1/profiles" && method === "GET") {
        return new Response(
          JSON.stringify([{ display_name: "Andreea Munteanu", initials: "AM", avatar_color: "brand.orchidStart" }]),
          { status: 200 },
        );
      }
      if (path === "/rest/v1/leaderboard_snapshots" && method === "POST") {
        const rows = Array.isArray(body) ? body : [body];
        return new Response(
          JSON.stringify(rows.map((row, idx) => ({ id: `snap-pg-${idx + 1}`, ...row }))),
          { status: 201 },
        );
      }
      if (path === "/rest/v1/clip_fraud_reviews" && method === "POST") {
        return new Response(JSON.stringify([{ id: "frv-pg-1", ...body }]), { status: 201 });
      }
      if (path === "/rest/v1/notifications" && method === "POST") {
        return new Response("", { status: 201 });
      }

      return new Response("[]", { status: 200 });
    };

    const router = createRanksFunctionsRouter({ env, fetchImpl: mockFetch, now: () => REF_DATE });

    // Protected creator-sync requires JWT in live mode
    const unauthSync = await router(
      makeRequest("http://localhost/functions/v1/creator-sync", {
        json: { platform: "tiktok", handle: "@andreea.bp" },
      }),
    );
    assert.equal(unauthSync.status, 401);

    // Minor JWT excludes 18+ alcohol clip in PostgREST mode
    const minorLb = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/leaderboards?platform=tiktok&window=Azi", {
          headers: { Authorization: `Bearer ${minorJwt}` },
        }),
      ),
    );
    assert.equal(minorLb.is_offline_sandbox, false);
    assert.equal(minorLb.alcohol_excluded, true);
    assert.equal(minorLb.items.length, 1);
    assert.equal(minorLb.items[0].handle, "@ioana.dance");

    // Adult verified creator-sync persists Top-1 snapshot & Top-3 notification via PostgREST
    const syncOk = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/creator-sync", {
          headers: { Authorization: `Bearer ${adultJwt}` },
          json: {
            platform: "tiktok",
            handle: "@andreea.bp",
            external_video_id: "tt-pg-top1",
            caption: "Live PostgREST clip #stagebuddy",
            published_at: "2026-07-10T20:30:00.000Z",
            views_count: 140000,
            likes_count: 16000,
            tmk_pdqf_hash: "tmk_pdqf_556677889900aabb",
          },
        }),
      ),
    );
    assert.equal(syncOk.sync_mode, "supabase");
    assert.equal(syncOk.fraud_status, "VERIFIED");
    assert.equal(syncOk.leaderboard_ranks.today, 1);
    assert.equal(syncOk.milestone_notification.category, "leaderboard");
    assert.ok(calls.some((c) => c.url.includes("/rest/v1/notifications") && c.method === "POST"));

    // Anomalous spike writes clip_fraud_reviews via PostgREST
    const syncFraud = await readJson(
      await router(
        makeRequest("http://localhost/functions/v1/creator-sync", {
          headers: { Authorization: `Bearer ${adultJwt}` },
          json: {
            platform: "tiktok",
            handle: "@andreea.bp",
            external_video_id: "tt-pg-fraud",
            caption: "Spike test #stagebuddy",
            published_at: "2026-07-10T20:30:00.000Z",
            views_count: 80000,
            likes_count: 20,
            tmk_pdqf_hash: "tmk_pdqf_6677889900aabbcc",
          },
        }),
      ),
    );
    assert.equal(syncFraud.fraud_status, "QUARANTINED_REVIEW");
    assert.ok(calls.some((c) => c.url.includes("/rest/v1/clip_fraud_reviews") && c.method === "POST"));
  });
});

describe("direct handler factory exports", () => {
  test("createLeaderboardsHandler and createCreatorSyncHandler work independently", async () => {
    const store = createRanksSandboxStore({ now: () => REF_DATE });
    const lb = createLeaderboardsHandler({ ranksAdapter: store, now: () => REF_DATE });
    const cs = createCreatorSyncHandler({ ranksAdapter: store, now: () => REF_DATE });

    const lbRes = await lb(makeRequest("http://localhost/functions/v1/leaderboards?platform=youtube"));
    assert.equal(lbRes.status, 200);
    assert.equal((await readJson(lbRes)).platform, "youtube");

    const csRes = await cs(
      makeRequest("http://localhost/functions/v1/creator-sync", {
        headers: { "x-user-id": USER_1 },
        json: { platform: "tiktok", handle: "@andreea.bp" },
      }),
    );
    assert.equal(csRes.status, 200);
    const csBody = await readJson(csRes);
    assert.equal(csBody.synced, true);
    assert.equal(csBody.ok, true);
    assert.equal(csBody.polling_tier, "hot");

    // S21 external_handle + account_kind payload format is also accepted
    const s21Res = await cs(
      makeRequest("http://localhost/functions/v1/creator-sync", {
        headers: { "x-user-id": USER_1 },
        json: { platform: "fb_pro", external_handle: "@andreea.page", account_kind: "business_page" },
      }),
    );
    assert.equal(s21Res.status, 200);
    assert.equal((await readJson(s21Res)).account.account_type, "PAGE");

    // Exact IEEE-754 parity with packages/shared/src/ranks/scoring.ts
    const sampleIso = "2026-07-10T18:14:00.000Z";
    assert.equal(
      computeLeaderboardScore(98_765_432, sampleIso),
      Number(computeLeaderboardScoreFromIso(98_765_432, sampleIso).toFixed(7)),
    );
  });
});
