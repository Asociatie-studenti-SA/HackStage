import test, { describe } from "node:test";
import assert from "node:assert/strict";

import {
  deleteAccountResponseSchema,
  engageResponseSchema,
  feedResponseSchema,
  followResponseSchema,
  linkTicketErrorResponseSchema,
  linkTicketResponseSchema,
  markNotificationsReadResponseSchema,
  templatesResponseSchema,
  userSettingsResponseSchema,
} from "../../packages/shared/src/index.ts";
import {
  createFunctionsRouter,
  createSandboxStore,
  deleteAccountHandler,
  deriveVideoIsPublic,
  engageHandler,
  feedHandler,
  followHandler,
  linkTicketHandler,
  markNotificationsReadHandler,
  resetDefaultSandboxStore,
  resolveBackend,
  templatesHandler,
  userSettingsHandler,
} from "../functions/index.ts";

const USER_1 = "a1000000-0000-4000-8000-000000000001"; // Andreea (18+, public, VIP)
const USER_2 = "a1000000-0000-4000-8000-000000000002"; // Ioana (18+, public, GA)
const USER_3 = "a1000000-0000-4000-8000-000000000003"; // Radu (18+, private, PROMENADE)
const USER_4 = "a1000000-0000-4000-8000-000000000004"; // Bianca (15yo, no consent, public=true)
const VID_1 = "e1000000-0000-4000-8000-000000000001";
const VID_2 = "e1000000-0000-4000-8000-000000000002";
const VID_3 = "e1000000-0000-4000-8000-000000000003";
const VID_4 = "e1000000-0000-4000-8000-000000000004";
const VID_5 = "e1000000-0000-4000-8000-000000000005";
const REF_DATE = new Date("2026-12-12T12:00:00.000Z");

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

describe("backend resolution and default offline sandbox exports", () => {
  test("selects sandbox mode when SUPABASE_URL or service role key is unset", () => {
    assert.equal(resolveBackend({ env: {} }).mode, "sandbox");
    assert.equal(resolveBackend({ env: { SUPABASE_URL: "https://demo.supabase.co" } }).mode, "sandbox");
    assert.equal(resolveBackend({ env: { SUPABASE_SERVICE_ROLE_KEY: "svc-key" } }).mode, "sandbox");
    assert.equal(
      resolveBackend({
        env: { SUPABASE_URL: "https://demo.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "svc-key" },
      }).mode,
      "supabase",
    );
    assert.equal(
      resolveBackend({
        env: { SUPABASE_URL: "https://demo.supabase.co", SERVICE_ROLE_KEY: "svc-key" },
      }).mode,
      "supabase",
    );
  });

  test("default exported handlers work cleanly offline with zero env vars", async () => {
    resetDefaultSandboxStore({ now: () => REF_DATE });

    const feedRes = await feedHandler(makeRequest("http://localhost/functions/v1/feed"));
    assert.equal(feedRes.status, 200);
    assert.equal(feedResponseSchema.safeParse(await readJson(feedRes)).success, true);

    const tplRes = await templatesHandler(makeRequest("http://localhost/functions/v1/templates"));
    assert.equal(tplRes.status, 200);
    assert.equal(templatesResponseSchema.safeParse(await readJson(tplRes)).success, true);

    const engageRes = await engageHandler(
      makeRequest(`http://localhost/functions/v1/videos/${VID_1}/engage`, { json: { action: "like" } }),
    );
    assert.equal(engageRes.status, 200);
    assert.equal(engageResponseSchema.safeParse(await readJson(engageRes)).success, true);

    const followRes = await followHandler(
      makeRequest(`http://localhost/functions/v1/users/${USER_3}/follow`, { json: { action: "follow" } }),
    );
    assert.equal(followRes.status, 200);
    assert.equal(followResponseSchema.safeParse(await readJson(followRes)).success, true);

    const settingsRes = await userSettingsHandler(
      makeRequest("http://localhost/functions/v1/user-settings", {
        method: "PATCH",
        json: { locale: "en" },
      }),
    );
    assert.equal(settingsRes.status, 200);
    assert.equal(userSettingsResponseSchema.safeParse(await readJson(settingsRes)).success, true);

    const notifRes = await markNotificationsReadHandler(
      makeRequest("http://localhost/functions/v1/mark-notifications-read", { json: { all: true } }),
    );
    assert.equal(notifRes.status, 200);
    assert.equal(markNotificationsReadResponseSchema.safeParse(await readJson(notifRes)).success, true);

    const ticketRes = await linkTicketHandler(
      makeRequest("http://localhost/functions/v1/link-ticket", {
        json: { ticket_code: "SB-GA-2026", dob: "2001-05-10" },
      }),
    );
    assert.equal(ticketRes.status, 200);
    assert.equal(linkTicketResponseSchema.safeParse(await readJson(ticketRes)).success, true);

    const delRes = await deleteAccountHandler(
      makeRequest("http://localhost/functions/v1/delete-account", { method: "DELETE" }),
    );
    assert.equal(delRes.status, 200);
    assert.equal(deleteAccountResponseSchema.safeParse(await readJson(delRes)).success, true);
  });

  test("router handles CORS preflight, 404 unknown route, and 405 wrong methods", async () => {
    const store = createSandboxStore({ now: () => REF_DATE });
    const router = createFunctionsRouter({ adapter: store, now: () => REF_DATE });

    const preflight = await router(makeRequest("http://localhost/functions/v1/feed", { method: "OPTIONS" }));
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), "*");

    const missing = await router(makeRequest("http://localhost/functions/v1/does-not-exist"));
    assert.equal(missing.status, 404);

    const wrongMethods = [
      ["http://localhost/functions/v1/feed", "POST"],
      ["http://localhost/functions/v1/templates", "DELETE"],
      [`http://localhost/functions/v1/videos/${VID_1}/engage`, "GET"],
      [`http://localhost/functions/v1/users/${USER_2}/follow`, "GET"],
      ["http://localhost/functions/v1/user-settings", "POST"],
      ["http://localhost/functions/v1/mark-notifications-read", "PATCH"],
      ["http://localhost/functions/v1/delete-account", "POST"],
      ["http://localhost/functions/v1/link-ticket", "GET"],
    ];
    for (const [url, method] of wrongMethods) {
      const res = await router(makeRequest(url, { method }));
      assert.equal(res.status, 405, `Expected 405 for ${method} ${url}`);
    }
  });
});

describe("GET /functions/v1/feed", () => {
  test("returns only public READY clips, respects viewer state, and paginates deterministically", async () => {
    const store = createSandboxStore({ now: () => REF_DATE });
    const router = createFunctionsRouter({ adapter: store, now: () => REF_DATE });

    const page1Res = await router(
      makeRequest("http://localhost/functions/v1/feed?limit=2", {
        headers: { "x-user-id": USER_1 },
      }),
    );
    assert.equal(page1Res.status, 200);
    const page1 = await readJson(page1Res);
    assert.equal(feedResponseSchema.safeParse(page1).success, true);
    assert.deepEqual(
      page1.items.map((item) => item.id),
      [VID_2, VID_1],
    );
    assert.ok(page1.next_cursor);

    // USER_1 (Andreea) likes VID_2, saves VID_2, and follows USER_2 (Ioana)
    assert.equal(page1.items[0].viewer_liked, true);
    assert.equal(page1.items[0].viewer_saved, true);
    assert.equal(page1.items[0].viewer_following, true);
    assert.equal(page1.items[1].author_handle, "andreea.bp");
    assert.equal(page1.items[1].likes_count, 3);
    assert.equal(page1.items[1].comments_count, 2);
    assert.equal(page1.items[1].saves_count, 1);

    const page2Res = await router(
      makeRequest(`http://localhost/functions/v1/feed?limit=2&cursor=${encodeURIComponent(page1.next_cursor)}`, {
        headers: { "x-user-id": USER_1 },
      }),
    );
    assert.equal(page2Res.status, 200);
    const page2 = await readJson(page2Res);
    assert.equal(feedResponseSchema.safeParse(page2).success, true);
    assert.deepEqual(
      page2.items.map((item) => item.id),
      [VID_3],
    );
    assert.equal(page2.next_cursor, null);

    // Anonymous requests receive public clips with false viewer flags
    const anonRes = await router(
      makeRequest("http://localhost/functions/v1/feed", {
        headers: { Authorization: `Bearer ${makeJwt({ role: "anon" })}` },
      }),
    );
    assert.equal(anonRes.status, 200);
    const anonFeed = await readJson(anonRes);
    assert.equal(anonFeed.items.length, 3);
    for (const item of anonFeed.items) {
      assert.equal(item.viewer_liked, false);
      assert.equal(item.viewer_saved, false);
      assert.equal(item.viewer_following, false);
    }

    // Reject malformed cursor or invalid limit
    const badCursorRes = await router(makeRequest("http://localhost/functions/v1/feed?cursor=not-valid-base64"));
    assert.equal(badCursorRes.status, 400);
    const badLimitRes = await router(makeRequest("http://localhost/functions/v1/feed?limit=0"));
    assert.equal(badLimitRes.status, 400);

    // Reject explicit invalid Bearer token even on optional-auth feed
    const badJwtRes = await router(
      makeRequest("http://localhost/functions/v1/feed", {
        headers: { Authorization: "Bearer invalid" },
      }),
    );
    assert.equal(badJwtRes.status, 401);
  });

  test("handles keyset pagination stability when multiple clips share identical created_at", async () => {
    const store = createSandboxStore({ now: () => REF_DATE });
    const router = createFunctionsRouter({ adapter: store, now: () => REF_DATE });
    const sharedTimestamp = "2026-07-11T12:00:00.000Z";

    store.createVideo({ id: "vid-tie-a", user_id: USER_1, created_at: sharedTimestamp });
    store.createVideo({ id: "vid-tie-b", user_id: USER_1, created_at: sharedTimestamp });
    store.createVideo({ id: "vid-tie-c", user_id: USER_1, created_at: sharedTimestamp });
    store.publishVideo(USER_1, "vid-tie-a");
    store.publishVideo(USER_1, "vid-tie-b");
    store.publishVideo(USER_1, "vid-tie-c");

    const seen = [];
    let cursor = null;
    do {
      const url = cursor
        ? `http://localhost/functions/v1/feed?limit=2&cursor=${encodeURIComponent(cursor)}`
        : "http://localhost/functions/v1/feed?limit=2";
      const res = await router(makeRequest(url));
      assert.equal(res.status, 200);
      const data = await readJson(res);
      seen.push(...data.items.map((item) => item.id));
      cursor = data.next_cursor;
    } while (cursor);

    assert.deepEqual(seen, ["vid-tie-c", "vid-tie-b", "vid-tie-a", VID_2, VID_1, VID_3]);
  });
});

describe("GET /functions/v1/templates", () => {
  test("filters by the 5 Page 9 categories and rejects unknown categories", async () => {
    const store = createSandboxStore({ now: () => REF_DATE });
    const router = createFunctionsRouter({ adapter: store, now: () => REF_DATE });

    const allRes = await router(makeRequest("http://localhost/functions/v1/templates?category=toate"));
    assert.equal(allRes.status, 200);
    const allData = await readJson(allRes);
    assert.equal(templatesResponseSchema.safeParse(allData).success, true);
    assert.equal(allData.items.length, 5);
    assert.equal(allData.playbook_version, "2026-07-09T06:00Z");

    for (const category of ["prietenie", "dans", "mancare", "noapte"]) {
      const catRes = await router(makeRequest(`http://localhost/functions/v1/templates?category=${category}`));
      assert.equal(catRes.status, 200);
      const catData = await readJson(catRes);
      assert.equal(templatesResponseSchema.safeParse(catData).success, true);
      assert.equal(catData.items.length, 1);
      assert.equal(catData.items[0].category, category);
    }

    const badRes = await router(makeRequest("http://localhost/functions/v1/templates?category=general"));
    assert.equal(badRes.status, 400);
  });
});

describe("POST /functions/v1/videos/:id/engage", () => {
  test("supports like/unlike/save/unsave/comment/share idempotently and rejects invalid payloads", async () => {
    const store = createSandboxStore({ now: () => REF_DATE });
    const router = createFunctionsRouter({ adapter: store, now: () => REF_DATE });
    const headers = { "x-user-id": USER_1 };

    // Like VID_1 (Andreea has not liked VID_1 yet; seeded count is 3)
    const like1 = await readJson(
      await router(makeRequest(`http://localhost/functions/v1/videos/${VID_1}/engage`, { headers, json: { action: "like" } })),
    );
    assert.equal(engageResponseSchema.safeParse(like1).success, true);
    assert.equal(like1.likes_count, 4);
    assert.equal(like1.viewer_liked, true);

    // Idempotent second like does not double count
    const like2 = await readJson(
      await router(makeRequest(`http://localhost/functions/v1/videos/${VID_1}/engage`, { headers, json: { action: "like" } })),
    );
    assert.equal(like2.likes_count, 4);

    // Unlike via direct /engage route with video_id in body
    const unlike = await readJson(
      await router(makeRequest("http://localhost/functions/v1/engage", { headers, json: { video_id: VID_1, action: "unlike" } })),
    );
    assert.equal(unlike.likes_count, 3);
    assert.equal(unlike.viewer_liked, false);

    // Save + unsave
    const save = await readJson(
      await router(makeRequest(`http://localhost/functions/v1/videos/${VID_1}/engage`, { headers, json: { action: "save" } })),
    );
    assert.equal(save.saves_count, 2);
    assert.equal(save.viewer_saved, true);

    const unsave = await readJson(
      await router(makeRequest(`http://localhost/functions/v1/videos/${VID_1}/engage`, { headers, json: { action: "unsave" } })),
    );
    assert.equal(unsave.saves_count, 1);
    assert.equal(unsave.viewer_saved, false);

    // Comment
    const comment = await readJson(
      await router(
        makeRequest(`http://localhost/functions/v1/videos/${VID_1}/engage`, {
          headers,
          json: { action: "comment", comment_text: "  Super drop!  " },
        }),
      ),
    );
    assert.equal(comment.comments_count, 3);
    assert.equal(store.listComments(VID_1).at(-1)?.body, "Super drop!");

    // Share
    const share = await readJson(
      await router(makeRequest(`http://localhost/functions/v1/videos/${VID_1}/engage`, { headers, json: { action: "share" } })),
    );
    assert.equal(share.shares_count, 87);

    // Validation and authorization checks
    const emptyComment = await router(
      makeRequest(`http://localhost/functions/v1/videos/${VID_1}/engage`, {
        headers,
        json: { action: "comment", comment_text: "   " },
      }),
    );
    assert.equal(emptyComment.status, 400);

    const unknownField = await router(
      makeRequest(`http://localhost/functions/v1/videos/${VID_1}/engage`, {
        headers,
        json: { action: "like", likes_count: 999 },
      }),
    );
    assert.equal(unknownField.status, 400);

    const privateOther = await router(
      makeRequest(`http://localhost/functions/v1/videos/${VID_4}/engage`, {
        headers,
        json: { action: "like" },
      }),
    );
    assert.equal(privateOther.status, 404);
  });
});

describe("POST /functions/v1/users/:id/follow", () => {
  test("toggles follow state, forbids self-follow, and reflects in feed", async () => {
    const store = createSandboxStore({ now: () => REF_DATE });
    const router = createFunctionsRouter({ adapter: store, now: () => REF_DATE });
    const headers = { "x-user-id": USER_1 };

    const selfFollow = await router(
      makeRequest(`http://localhost/functions/v1/users/${USER_1}/follow`, {
        headers,
        json: { action: "follow" },
      }),
    );
    assert.equal(selfFollow.status, 400);

    const missingUser = await router(
      makeRequest("http://localhost/functions/v1/users/user-missing/follow", {
        headers,
        json: { action: "follow" },
      }),
    );
    assert.equal(missingUser.status, 404);

    // Unfollow USER_2 (currently followed by USER_1)
    const unfollowRes = await router(
      makeRequest(`http://localhost/functions/v1/users/${USER_2}/follow`, {
        headers,
        json: { action: "unfollow" },
      }),
    );
    assert.equal(unfollowRes.status, 200);
    const unfollowData = await readJson(unfollowRes);
    assert.equal(followResponseSchema.safeParse(unfollowData).success, true);
    assert.deepEqual(unfollowData, { target_user_id: USER_2, following: false });

    const feedAfterUnfollow = await readJson(
      await router(makeRequest("http://localhost/functions/v1/feed", { headers })),
    );
    assert.equal(feedAfterUnfollow.items.find((v) => v.user_id === USER_2)?.viewer_following, false);

    // Re-follow via direct /follow route with body target_user_id
    const followRes = await router(
      makeRequest("http://localhost/functions/v1/follow", {
        headers,
        json: { target_user_id: USER_2, action: "follow" },
      }),
    );
    assert.equal(followRes.status, 200);
    assert.deepEqual(await readJson(followRes), { target_user_id: USER_2, following: true });
  });
});

describe("PATCH /functions/v1/user-settings & server-side videos.is_public derivation", () => {
  test("derives videos.is_public strictly from user_settings.is_public_account && parental_consent_ok", async () => {
    const store = createSandboxStore({ now: () => REF_DATE });
    const router = createFunctionsRouter({ adapter: store, now: () => REF_DATE });

    // Seed check: Radu (private) and Bianca (<16 without consent) stay hidden even though READY
    assert.equal(store.getVideoById(VID_4)?.is_public, false);
    assert.equal(store.getVideoById(VID_5)?.is_public, false);
    assert.equal(deriveVideoIsPublic({ isPublicAccount: true, parentalConsentOk: false }), false);
    assert.equal(deriveVideoIsPublic({ isPublicAccount: false, parentalConsentOk: true }), false);
    assert.equal(deriveVideoIsPublic({ isPublicAccount: true, parentalConsentOk: true }), true);

    // 1. New clip starts private by default (GDPR Art. 25)
    const newClip = store.createVideo({ id: "vid-bianca-new", user_id: USER_4 });
    assert.equal(newClip.is_public, false);

    // 2. Bianca has is_public_account=true, age 15, parental_consent_ok=false -> stays private
    const biAttempt = store.publishVideo(USER_4, "vid-bianca-new");
    assert.equal(biAttempt.is_public, false);

    // 3. Radu has parental_consent_ok=true, is_public_account=false -> stays private
    const raduNew = store.createVideo({ id: "vid-radu-new", user_id: USER_3 });
    assert.equal(raduNew.is_public, false);
    assert.equal(store.publishVideo(USER_3, "vid-radu-new").is_public, false);

    // 4. Bianca links parental consent token -> publish now succeeds (is_public=true)
    const consentRes = await router(
      makeRequest("http://localhost/functions/v1/link-ticket", {
        headers: { "x-user-id": USER_4 },
        json: {
          ticket_code: "BP26-GA-120911",
          dob: "2011-03-09",
          parental_consent_token: "PARINTI-OK-2026",
        },
      }),
    );
    assert.equal(consentRes.status, 200);
    const biPublished = store.publishVideo(USER_4, "vid-bianca-new");
    assert.equal(biPublished.is_public, true);

    // 5. Andreea turns is_public_account=false -> her public clip immediately hides from feed
    const patchRes = await router(
      makeRequest("http://localhost/functions/v1/user-settings", {
        method: "PATCH",
        headers: { "x-user-id": USER_1 },
        json: { is_public_account: false, theme_mode: "night_oled", locale: "en" },
      }),
    );
    assert.equal(patchRes.status, 200);
    const patchData = await readJson(patchRes);
    assert.equal(userSettingsResponseSchema.safeParse(patchData).success, true);
    assert.equal(patchData.settings.is_public_account, false);
    assert.equal(patchData.settings.theme_mode, "night_oled");
    assert.equal(patchData.settings.locale, "en");
    assert.equal(store.getVideoById(VID_1)?.is_public, false);

    const feedAfterHide = await readJson(await router(makeRequest("http://localhost/functions/v1/feed")));
    assert.equal(feedAfterHide.items.some((item) => item.id === VID_1), false);
    assert.equal(feedAfterHide.items.some((item) => item.id === "vid-bianca-new"), true);

    // 6. Strict validation rejects empty or unknown/server-owned fields
    const emptyPatch = await router(
      makeRequest("http://localhost/functions/v1/user-settings", {
        method: "PATCH",
        headers: { "x-user-id": USER_1 },
        json: {},
      }),
    );
    assert.equal(emptyPatch.status, 400);

    const forbiddenField = await router(
      makeRequest("http://localhost/functions/v1/user-settings", {
        method: "PATCH",
        headers: { "x-user-id": USER_1 },
        json: { is_public: true },
      }),
    );
    assert.equal(forbiddenField.status, 400);
  });
});

describe("POST /functions/v1/mark-notifications-read", () => {
  test("marks requested IDs or all notifications for caller only and validates inputs", async () => {
    const store = createSandboxStore({ now: () => REF_DATE });
    const router = createFunctionsRouter({ adapter: store, now: () => REF_DATE });
    const headers = { "x-user-id": USER_1 };

    // Mark specific unread notification (and attempt to mark another user's notification)
    const partialRes = await router(
      makeRequest("http://localhost/functions/v1/mark-notifications-read", {
        headers,
        json: { notification_ids: ["notif-0002", "notif-0005"] },
      }),
    );
    assert.equal(partialRes.status, 200);
    const partialData = await readJson(partialRes);
    assert.equal(markNotificationsReadResponseSchema.safeParse(partialData).success, true);
    assert.equal(partialData.updated_count, 1);

    // User 2's notification remains unread
    assert.equal(store.getUserNotifications(USER_2).find((n) => n.id === "notif-0005")?.is_read, false);

    // Mark all remaining unread for USER_1 (notif-0003 and notif-0004)
    const allRes = await router(
      makeRequest("http://localhost/functions/v1/mark-notifications-read", {
        headers,
        json: { all: true },
      }),
    );
    assert.equal(allRes.status, 200);
    assert.deepEqual(await readJson(allRes), { updated_count: 2 });

    // Idempotent second call
    const repeatRes = await router(
      makeRequest("http://localhost/functions/v1/mark-notifications-read", {
        headers,
        json: { all: true },
      }),
    );
    assert.deepEqual(await readJson(repeatRes), { updated_count: 0 });

    // Invalid shapes rejected
    for (const invalidBody of [{}, { all: false }, { notification_ids: [] }, { all: true, notification_ids: ["x"] }]) {
      const badRes = await router(
        makeRequest("http://localhost/functions/v1/mark-notifications-read", {
          headers,
          json: invalidBody,
        }),
      );
      assert.equal(badRes.status, 400);
    }
  });
});

describe("DELETE /functions/v1/delete-account", () => {
  test("cascades user records, scrubs linked ticket PII, updates engagement counts, and revokes access", async () => {
    const store = createSandboxStore({ now: () => REF_DATE });
    const router = createFunctionsRouter({ adapter: store, now: () => REF_DATE });
    const headers = { "x-user-id": USER_1 };

    // Before deletion: VID_2 has 2 likes (USER_1, USER_3), 1 comment (USER_1), 2 saves (USER_1, USER_4)
    assert.equal(store.getVideoById(VID_2)?.likes_count, 2);
    assert.equal(store.getVideoById(VID_2)?.comments_count, 1);
    assert.equal(store.getVideoById(VID_2)?.saves_count, 2);

    const delRes = await router(
      makeRequest("http://localhost/functions/v1/delete-account", {
        method: "DELETE",
        headers,
      }),
    );
    assert.equal(delRes.status, 200);
    const delData = await readJson(delRes);
    assert.equal(deleteAccountResponseSchema.safeParse(delData).success, true);
    assert.equal(delData.deleted, true);

    assert.equal(store.getProfile(USER_1), null);
    assert.equal(store.getUserSettings(USER_1), null);
    assert.equal(store.getUserNotifications(USER_1).length, 0);
    assert.equal(store.getVideoById(VID_1), null);
    assert.equal(store.isFollowing(USER_1, USER_2), false);
    assert.equal(store.isFollowing(USER_3, USER_1), false);

    // Engagement counts on remaining videos drop accurately
    assert.equal(store.getVideoById(VID_2)?.likes_count, 1);
    assert.equal(store.getVideoById(VID_2)?.comments_count, 0);
    assert.equal(store.getVideoById(VID_2)?.saves_count, 1);

    // Linked ticket PII scrubbed
    const scrubbedTicket = store.getTicketByCode("BP26-VIP-004821");
    assert.equal(scrubbedTicket?.user_id, null);
    assert.equal(scrubbedTicket?.dob, null);
    assert.equal(scrubbedTicket?.is_adult_18_plus, false);
    assert.equal(scrubbedTicket?.parental_consent_ok, false);

    // Subsequent calls with deleted user return 401
    const afterDeleteRes = await router(
      makeRequest("http://localhost/functions/v1/user-settings", {
        method: "PATCH",
        headers,
        json: { locale: "en" },
      }),
    );
    assert.equal(afterDeleteRes.status, 401);
  });
});

describe("POST /functions/v1/link-ticket", () => {
  test("enforces 404, 409, 403 PARENTAL_CONSENT_REQUIRED, age boundaries, and 200 JWT claims", async () => {
    const store = createSandboxStore({ now: () => REF_DATE });
    const router = createFunctionsRouter({ adapter: store, now: () => REF_DATE });
    const headers = { "x-user-id": USER_2 };

    // 404 unknown ticket
    const notFoundRes = await router(
      makeRequest("http://localhost/functions/v1/link-ticket", {
        headers,
        json: { ticket_code: "UNKNOWN-CODE-999", dob: "2002-01-10" },
      }),
    );
    assert.equal(notFoundRes.status, 404);
    const notFoundData = await readJson(notFoundRes);
    assert.equal(linkTicketErrorResponseSchema.safeParse(notFoundData).success, true);
    assert.deepEqual(notFoundData, { error: "TICKET_NOT_FOUND" });

    // 409 non-VALID statuses (CANCELED, REFUND_REQUESTED, TRANSFERRED, or owned by another user)
    for (const invalidCode of ["BP26-GA-099310", "SB-CANCELED-2026", "SB-REFUND-2026", "SB-TRANSFERRED-2026", "BP26-VIP-004821"]) {
      const conflictRes = await router(
        makeRequest("http://localhost/functions/v1/link-ticket", {
          headers,
          json: { ticket_code: invalidCode, dob: "2002-01-10" },
        }),
      );
      assert.equal(conflictRes.status, 409, `Expected 409 for ${invalidCode}`);
      const conflictData = await readJson(conflictRes);
      assert.equal(linkTicketErrorResponseSchema.safeParse(conflictData).success, true);
      assert.deepEqual(conflictData, { error: "TICKET_NOT_VALID" });
    }

    // 403 PARENTAL_CONSENT_REQUIRED for <16 without consent (turns 16 tomorrow: 2010-12-13)
    const under16Res = await router(
      makeRequest("http://localhost/functions/v1/link-ticket", {
        headers,
        json: { ticket_code: "SB-MINOR-2026", dob: "2010-12-13" },
      }),
    );
    assert.equal(under16Res.status, 403);
    const under16Data = await readJson(under16Res);
    assert.equal(linkTicketErrorResponseSchema.safeParse(under16Data).success, true);
    assert.deepEqual(under16Data, { error: "PARENTAL_CONSENT_REQUIRED" });

    // 403 when parental_consent_token is blank or invalid sentinel
    const blankConsentRes = await router(
      makeRequest("http://localhost/functions/v1/link-ticket", {
        headers,
        json: { ticket_code: "SB-MINOR-2026", dob: "2012-06-10", parental_consent_token: "   " },
      }),
    );
    assert.equal(blankConsentRes.status, 403);

    // 200 for <16 WITH parental_consent_token
    const minorConsentRes = await router(
      makeRequest("http://localhost/functions/v1/link-ticket", {
        headers,
        json: {
          ticket_code: "SB-MINOR-2026",
          dob: "2012-06-10",
          parental_consent_token: "PARENT-OK-2026",
        },
      }),
    );
    assert.equal(minorConsentRes.status, 200);
    const minorConsentData = await readJson(minorConsentRes);
    assert.equal(linkTicketResponseSchema.safeParse(minorConsentData).success, true);
    assert.deepEqual(minorConsentData.claims, {
      ticket_id: "tkt_sb_minor_2026",
      ticket_tier: "GA",
      is_adult_18_plus: false,
      age_tier: "MINOR_OR_UNVERIFIED",
      parental_consent_ok: true,
      app_role: "attendee",
    });

    // 200 for exact 16th birthday without parental_consent_token
    const age16Res = await router(
      makeRequest("http://localhost/functions/v1/link-ticket", {
        headers,
        json: { ticket_code: "SB-PROM-2026", dob: "2010-12-12" },
      }),
    );
    assert.equal(age16Res.status, 200);
    const age16Data = await readJson(age16Res);
    assert.equal(age16Data.claims.is_adult_18_plus, false);
    assert.equal(age16Data.claims.parental_consent_ok, true);

    // 200 for exact 18th birthday (18_PLUS_VERIFIED)
    const age18Res = await router(
      makeRequest("http://localhost/functions/v1/link-ticket", {
        headers,
        json: { ticket_code: "sb-vip-2026", dob: "2008-12-12" },
      }),
    );
    assert.equal(age18Res.status, 200);
    const age18Data = await readJson(age18Res);
    assert.equal(linkTicketResponseSchema.safeParse(age18Data).success, true);
    assert.deepEqual(age18Data.claims, {
      ticket_id: "tkt_sb_vip_2026",
      ticket_tier: "VIP",
      is_adult_18_plus: true,
      age_tier: "18_PLUS_VERIFIED",
      parental_consent_ok: true,
      app_role: "attendee",
    });

    // 400 for invalid calendar DOB
    for (const badDob of ["2005-02-29", "12/05/2004", "2030-01-01"]) {
      const badDobRes = await router(
        makeRequest("http://localhost/functions/v1/link-ticket", {
          headers,
          json: { ticket_code: "BP26-GA-DEMO-0001", dob: badDob },
        }),
      );
      assert.equal(badDobRes.status, 400);
    }
  });
});

describe("Supabase REST/PostgREST adapter mode", () => {
  test("routes all 8 endpoints through Supabase Auth + PostgREST when env vars are set", async () => {
    const calls = [];
    const env = {
      SUPABASE_URL: "https://stagebuddy.supabase.co/",
      SUPABASE_SERVICE_ROLE_KEY: "srv-secret-key",
      SUPABASE_ANON_KEY: "anon-public-key",
    };

    const userJwt = makeJwt({ sub: USER_1, role: "authenticated" });

    const mockFetch = async (url, init = {}) => {
      const method = (init.method ?? "GET").toUpperCase();
      const body = init.body ? JSON.parse(init.body) : null;
      const headers = new Headers(init.headers ?? {});
      calls.push({ url: String(url), method, body, auth: headers.get("authorization"), apikey: headers.get("apikey") });

      const parsedUrl = new URL(String(url));
      const path = parsedUrl.pathname;

      if (path === "/auth/v1/user") {
        if (headers.get("authorization") === `Bearer ${userJwt}`) {
          return new Response(JSON.stringify({ id: USER_1, app_metadata: { app_role: "attendee" } }), { status: 200 });
        }
        return new Response(JSON.stringify({ error: "invalid_jwt" }), { status: 401 });
      }

      if (path === `/auth/v1/admin/users/${USER_1}` && method === "DELETE") {
        return new Response("", { status: 200 });
      }

      if (path === "/rest/v1/videos" && method === "GET") {
        if (parsedUrl.searchParams.get("select") === "id,likes_count,comments_count,saves_count,shares_count") {
          return new Response(
            JSON.stringify([{ id: VID_1, likes_count: 4, comments_count: 2, saves_count: 1, shares_count: 86 }]),
            { status: 200 },
          );
        }
        if (parsedUrl.searchParams.get("id") === `eq.${VID_1}`) {
          return new Response(
            JSON.stringify([
              {
                id: VID_1,
                user_id: USER_1,
                is_public: true,
                status: "READY",
                likes_count: 3,
                comments_count: 2,
                saves_count: 1,
                shares_count: 86,
              },
            ]),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify([
            {
              id: VID_1,
              user_id: USER_1,
              template_id: null,
              trend_id: "trend-squad-01",
              r2_mp4_url: "https://cdn.stagebuddy.ro/edited/job_1.mp4",
              caption: "Squad",
              hashtags: ["#festival"],
              audio_label: "Azteca",
              audio_tier: "TIER_A_GLOBAL",
              likes_count: 3,
              comments_count: 2,
              saves_count: 1,
              shares_count: 86,
              views_count: 12000,
              is_public: true,
              artist_pool_opt_in: true,
              usability_score: 88,
              pr_safety_flag: false,
              swipe_status: "PENDING",
              created_at: "2026-07-09T18:14:00.000Z",
            },
          ]),
          { status: 200 },
        );
      }

      if (path === "/rest/v1/profiles" && method === "GET") {
        if (parsedUrl.searchParams.get("user_id") === `eq.${USER_2}`) {
          return new Response(JSON.stringify([{ user_id: USER_2 }]), { status: 200 });
        }
        return new Response(
          JSON.stringify([{ user_id: USER_1, handle: "andreea.bp", initials: "AM", avatar_color: "brand.orchidStart" }]),
          { status: 200 },
        );
      }

      if (path === "/rest/v1/video_likes") {
        return method === "GET" ? new Response(JSON.stringify([{ video_id: VID_1 }]), { status: 200 }) : new Response("", { status: 201 });
      }
      if (path === "/rest/v1/video_saves") {
        return method === "GET" ? new Response(JSON.stringify([]), { status: 200 }) : new Response("", { status: 201 });
      }
      if (path === "/rest/v1/user_follows") {
        return method === "GET" ? new Response(JSON.stringify([]), { status: 200 }) : new Response("", { status: 201 });
      }

      if (path === "/rest/v1/video_templates") {
        return new Response(
          JSON.stringify([
            {
              id: "tpl-1",
              trend_id: "trend-squad-01",
              trend_rank: 1,
              category: "prietenie",
              title_i18n: { ro: "Squad", en: "Squad" },
              target_age_range: "16-24",
              theme_i18n: { ro: "Prietenie", en: "Friendship" },
              duration_sec: 15,
              preview_video_url: "https://cdn.stagebuddy.ro/templates/trend-squad-01.mp4",
              preview_card_theme: "plum",
              usage_count: 100,
              recipe_yaml: {},
              is_active: true,
              updated_at: "2026-07-09T06:00:00.000Z",
            },
          ]),
          { status: 200 },
        );
      }

      if (path === "/rest/v1/trend_playbooks") {
        return new Response(JSON.stringify([{ playbook_version: "2026-07-09T06:00Z" }]), { status: 200 });
      }

      if (path === "/rest/v1/user_settings" && method === "PATCH") {
        return new Response(
          JSON.stringify([
            {
              user_id: USER_1,
              notif_stages_concerts: true,
              notif_brand_collabs: true,
              notif_food_offers: false,
              locale: "en",
              share_location_on_map: false,
              is_public_account: false,
              theme_mode: "light_plum",
              expo_push_token: null,
              updated_at: REF_DATE.toISOString(),
            },
          ]),
          { status: 200 },
        );
      }

      if (path === "/rest/v1/videos" && method === "PATCH") {
        if (parsedUrl.searchParams.get("shares_count")) {
          return new Response(JSON.stringify([{ shares_count: 87 }]), { status: 200 });
        }
        return new Response(null, { status: 204 });
      }

      if (path === "/rest/v1/notifications" && method === "PATCH") {
        return new Response(JSON.stringify([{ id: "n1" }, { id: "n2" }]), { status: 200 });
      }

      if (path === "/rest/v1/tickets" && method === "GET") {
        if (parsedUrl.searchParams.get("ticket_code") === "eq.UNKNOWN-LIVE") {
          return new Response(JSON.stringify([]), { status: 200 });
        }
        if (parsedUrl.searchParams.get("ticket_code") === "eq.BP26-GA-099310") {
          return new Response(
            JSON.stringify([
              {
                id: "tkt-live-canceled",
                organizer_tenant_id: "b0000000-2026-4000-8000-00000000be01",
                ticket_code: "BP26-GA-099310",
                ticket_status: "CANCELED",
                user_id: null,
                ticket_tier: "GA",
                dob: null,
                is_adult_18_plus: false,
                age_tier: "MINOR_OR_UNVERIFIED",
                parental_consent_ok: false,
                wristband_qr_uid: "WB-LIVE-CAN",
                linked_at: null,
              },
            ]),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify([
            {
              id: "tkt-live-1",
              organizer_tenant_id: "b0000000-2026-4000-8000-00000000be01",
              ticket_code: "BP26-GA-DEMO-0001",
              ticket_status: "VALID",
              user_id: null,
              ticket_tier: "GA",
              dob: null,
              is_adult_18_plus: false,
              age_tier: "MINOR_OR_UNVERIFIED",
              parental_consent_ok: false,
              wristband_qr_uid: "WB-LIVE-1",
              linked_at: null,
            },
          ]),
          { status: 200 },
        );
      }

      if (path === "/rest/v1/tickets" && method === "PATCH") {
        return new Response(null, { status: 204 });
      }

      return new Response("[]", { status: 200 });
    };

    const router = createFunctionsRouter({ env, fetchImpl: mockFetch, now: () => REF_DATE });
    const authHeaders = { Authorization: `Bearer ${userJwt}` };

    // Missing JWT on protected endpoint returns 401
    const unauthSettings = await router(
      makeRequest("http://localhost/functions/v1/user-settings", {
        method: "PATCH",
        json: { locale: "en" },
      }),
    );
    assert.equal(unauthSettings.status, 401);

    // All 8 endpoints succeed against PostgREST + Auth mock
    const feedRes = await router(makeRequest("http://localhost/functions/v1/feed", { headers: authHeaders }));
    assert.equal(feedRes.status, 200);
    assert.equal(feedResponseSchema.safeParse(await readJson(feedRes)).success, true);

    const tplRes = await router(makeRequest("http://localhost/functions/v1/templates"));
    assert.equal(tplRes.status, 200);
    assert.equal(templatesResponseSchema.safeParse(await readJson(tplRes)).success, true);

    const engageRes = await router(
      makeRequest(`http://localhost/functions/v1/videos/${VID_1}/engage`, {
        headers: authHeaders,
        json: { action: "like" },
      }),
    );
    assert.equal(engageRes.status, 200);
    assert.equal(engageResponseSchema.safeParse(await readJson(engageRes)).success, true);

    const shareRes = await router(
      makeRequest(`http://localhost/functions/v1/videos/${VID_1}/engage`, {
        headers: authHeaders,
        json: { action: "share" },
      }),
    );
    assert.equal(shareRes.status, 200);
    assert.equal(engageResponseSchema.safeParse(await readJson(shareRes)).success, true);

    const followRes = await router(
      makeRequest(`http://localhost/functions/v1/users/${USER_2}/follow`, {
        headers: authHeaders,
        json: { action: "follow" },
      }),
    );
    assert.equal(followRes.status, 200);
    assert.equal(followResponseSchema.safeParse(await readJson(followRes)).success, true);

    const settingsRes = await router(
      makeRequest("http://localhost/functions/v1/user-settings", {
        method: "PATCH",
        headers: authHeaders,
        json: { is_public_account: false, locale: "en" },
      }),
    );
    assert.equal(settingsRes.status, 200);
    assert.equal(userSettingsResponseSchema.safeParse(await readJson(settingsRes)).success, true);
    assert.ok(
      calls.some((c) => c.url.includes("/rest/v1/videos?user_id=eq.") && c.method === "PATCH" && c.body?.is_public === false),
      "Expected PATCH user-settings(is_public_account=false) to hide user videos in PostgREST",
    );

    const notifRes = await router(
      makeRequest("http://localhost/functions/v1/mark-notifications-read", {
        headers: authHeaders,
        json: { all: true },
      }),
    );
    assert.equal(notifRes.status, 200);
    assert.deepEqual(await readJson(notifRes), { updated_count: 2 });

    // 404 / 409 / 403 / 200 checks in live PostgREST mode
    const liveNotFound = await router(
      makeRequest("http://localhost/functions/v1/link-ticket", {
        headers: authHeaders,
        json: { ticket_code: "UNKNOWN-LIVE", dob: "2002-01-10" },
      }),
    );
    assert.equal(liveNotFound.status, 404);
    assert.deepEqual(await readJson(liveNotFound), { error: "TICKET_NOT_FOUND" });

    const liveConflict = await router(
      makeRequest("http://localhost/functions/v1/link-ticket", {
        headers: authHeaders,
        json: { ticket_code: "BP26-GA-099310", dob: "2002-01-10" },
      }),
    );
    assert.equal(liveConflict.status, 409);
    assert.deepEqual(await readJson(liveConflict), { error: "TICKET_NOT_VALID" });

    const minorBlocked = await router(
      makeRequest("http://localhost/functions/v1/link-ticket", {
        headers: authHeaders,
        json: { ticket_code: "BP26-GA-DEMO-0001", dob: "2012-06-10" },
      }),
    );
    assert.equal(minorBlocked.status, 403);
    assert.deepEqual(await readJson(minorBlocked), { error: "PARENTAL_CONSENT_REQUIRED" });

    const ticketOk = await router(
      makeRequest("http://localhost/functions/v1/link-ticket", {
        headers: authHeaders,
        json: { ticket_code: "BP26-GA-DEMO-0001", dob: "2002-01-10" },
      }),
    );
    assert.equal(ticketOk.status, 200);
    const ticketOkData = await readJson(ticketOk);
    assert.equal(linkTicketResponseSchema.safeParse(ticketOkData).success, true);
    assert.equal(ticketOkData.claims.ticket_id, "tkt-live-1");
    assert.equal(ticketOkData.claims.is_adult_18_plus, true);

    const delRes = await router(
      makeRequest("http://localhost/functions/v1/delete-account", {
        method: "DELETE",
        headers: authHeaders,
      }),
    );
    assert.equal(delRes.status, 200);
    assert.equal(deleteAccountResponseSchema.safeParse(await readJson(delRes)).success, true);
    assert.ok(
      calls.some((c) => c.url.endsWith(`/auth/v1/admin/users/${USER_1}`) && c.method === "DELETE"),
      "Expected GDPR Art. 17 Auth Admin deletion call",
    );
  });
});
