import test, { describe } from "node:test";
import assert from "node:assert/strict";

import {
  createBrandCampaignsHandler,
  handler as brandCampaignsHandler,
} from "../functions/brand-campaigns/index.ts";
import {
  createYouTubeVerifyHandler,
  handler as youtubeVerifyHandler,
} from "../functions/youtube-verify/index.ts";
import {
  createCampaignClaimHandler,
  handler as campaignClaimHandler,
} from "../functions/campaign-claim/index.ts";
import {
  createCampaignEscrowHandler,
  handler as campaignEscrowHandler,
} from "../functions/campaign-escrow/index.ts";
import { resolvePartnersBackend } from "../functions/brand-campaigns/backend.ts";
import {
  CAMP_BT_ID,
  CAMP_COCA_COLA_ID,
  CAMP_FANTA_ID,
  CAMP_MICRO_PERK_ID,
  CAMP_URSUS_ID,
  PartnersSandboxStore,
  USER_ADULT_CREATOR,
  USER_BOT_CREATOR,
  USER_CASUAL_ADULT,
  USER_MINOR_16,
  USER_STRETCH_CREATOR,
  resetDefaultPartnersSandboxStore,
} from "../functions/brand-campaigns/store.ts";

const START_TIME = Date.parse("2026-12-12T20:00:00.000Z");

function makeJwt(payload) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.sandbox-sig`;
}

function getReq(url, headers = {}) {
  return new Request(url, { method: "GET", headers });
}

function postReq(url, jsonBody, headers = {}) {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(jsonBody),
  });
}

describe("offline sandbox backend resolution (docs/SPEC.md Section 6)", () => {
  test("selects sandbox when Supabase env vars are missing or partial", () => {
    assert.equal(resolvePartnersBackend({ env: {} }).mode, "sandbox");
    assert.equal(resolvePartnersBackend({ env: { SUPABASE_URL: "https://demo.supabase.co" } }).mode, "sandbox");
    assert.equal(resolvePartnersBackend({ env: { SUPABASE_SERVICE_ROLE_KEY: "svc" } }).mode, "sandbox");
  });

  test("selects supabase when URL and service-role key are both set", () => {
    assert.equal(
      resolvePartnersBackend({
        env: { SUPABASE_URL: "https://demo.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "svc" },
      }).mode,
      "supabase",
    );
    assert.equal(
      resolvePartnersBackend({
        env: { SUPABASE_URL: "https://demo.supabase.co", SERVICE_ROLE_KEY: "svc" },
      }).mode,
      "supabase",
    );
  });

  test("default exported handlers work cleanly offline with zero env vars", async () => {
    resetDefaultPartnersSandboxStore();
    const listRes = await brandCampaignsHandler(getReq("http://edge/functions/v1/brand-campaigns"));
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.mode, "sandbox");
    assert.equal(listBody.alcohol_excluded, true);
    assert.equal(listBody.campaigns.some((c) => c.is_alcohol), false);

    const ytRes = await youtubeVerifyHandler(
      postReq(
        "http://edge/functions/v1/youtube-verify",
        { action: "challenge", handle: "@andrei.vibe" },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    assert.equal(ytRes.status, 200);

    const claimRes = await campaignClaimHandler(
      postReq(
        "http://edge/functions/v1/campaign-claim",
        { campaign_id: CAMP_FANTA_ID },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    assert.equal(claimRes.status, 201);

    const escrowRes = await campaignEscrowHandler(
      getReq("http://edge/functions/v1/campaign-escrow", { "x-user-id": USER_ADULT_CREATOR }),
    );
    assert.equal(escrowRes.status, 200);
  });
});

describe("GET /functions/v1/brand-campaigns (<18 alcohol RLS, 3-tier ranking, bookmarks)", () => {
  test("<18 callers (seed minor, minor JWT, and unauthenticated) receive ZERO alcohol campaigns", async () => {
    const store = new PartnersSandboxStore();
    const handle = createBrandCampaignsHandler({ backend: store });

    // 1. Anonymous caller
    const anonBody = await (await handle(getReq("http://edge/functions/v1/brand-campaigns"))).json();
    assert.equal(anonBody.age_tier, "MINOR_OR_UNVERIFIED");
    assert.equal(anonBody.alcohol_excluded, true);
    assert.equal(anonBody.campaigns.filter((c) => c.is_alcohol).length, 0);
    assert.equal(anonBody.campaigns.some((c) => c.id === CAMP_URSUS_ID), false);

    // 2. Seeded 16yo minor
    const minorBody = await (
      await handle(getReq("http://edge/functions/v1/brand-campaigns", { "x-user-id": USER_MINOR_16 }))
    ).json();
    assert.equal(minorBody.age_tier, "MINOR_OR_UNVERIFIED");
    assert.equal(minorBody.alcohol_excluded, true);
    assert.equal(minorBody.campaigns.filter((c) => c.is_alcohol).length, 0);
    assert.equal(minorBody.campaigns.some((c) => c.brand_name === "Ursus"), false);
    assert.ok(minorBody.tiers.micro_perks.some((c) => c.id === CAMP_MICRO_PERK_ID && c.can_claim));

    // 3. Minor JWT even on instagram filter
    const minorJwt = makeJwt({
      sub: "jwt-minor-user",
      app_metadata: { is_adult_18_plus: false, age_tier: "MINOR_OR_UNVERIFIED", ticket_id: "tk-99" },
    });
    const minorIgBody = await (
      await handle(
        getReq("http://edge/functions/v1/brand-campaigns?platform=instagram", {
          Authorization: `Bearer ${minorJwt}`,
        }),
      )
    ).json();
    assert.equal(minorIgBody.campaigns.filter((c) => c.is_alcohol).length, 0);
  });

  test("18_PLUS_VERIFIED adult creator sees Ursus with Romanian alcohol health warning and Tier 1 ranking", async () => {
    const store = new PartnersSandboxStore();
    const handle = createBrandCampaignsHandler({ backend: store });

    const adultBody = await (
      await handle(getReq("http://edge/functions/v1/brand-campaigns", { "x-user-id": USER_ADULT_CREATOR }))
    ).json();

    assert.equal(adultBody.age_tier, "18_PLUS_VERIFIED");
    assert.equal(adultBody.alcohol_excluded, false);
    const ursus = adultBody.campaigns.find((c) => c.id === CAMP_URSUS_ID);
    assert.ok(ursus);
    assert.equal(ursus.is_alcohol, true);
    assert.ok(ursus.alcohol_warning_i18n.ro.includes("18 ani"));
    assert.equal(ursus.tier, 1);

    // Tier 1 scores strictly in [100, 200]
    for (const deal of adultBody.tiers.tier1_qualified) {
      assert.ok(deal.rank_score >= 100 && deal.rank_score <= 200);
      assert.equal(deal.can_claim, true);
    }
  });

  test("3-tier lexicographic ranking places Tier 1 > Tier 2 Stretch (with exact unlock delta) > Tier 3", async () => {
    const store = new PartnersSandboxStore();
    const handle = createBrandCampaignsHandler({ backend: store });

    const body = await (
      await handle(getReq("http://edge/functions/v1/brand-campaigns", { "x-user-id": USER_STRETCH_CREATOR }))
    ).json();

    // Verify monotonic lexicographic sort
    for (let i = 1; i < body.campaigns.length; i += 1) {
      assert.ok(body.campaigns[i - 1].rank_score >= body.campaigns[i].rank_score);
    }

    const cocaCola = body.campaigns.find((c) => c.id === CAMP_COCA_COLA_ID);
    assert.ok(cocaCola);
    assert.equal(cocaCola.tier, 2);
    assert.equal(cocaCola.tier_label, "TIER_2_STRETCH");
    assert.ok(cocaCola.rank_score >= 10 && cocaCola.rank_score <= 99);
    const followerDelta = cocaCola.unlock_deltas.find((d) => d.metric === "followers");
    assert.ok(followerDelta);
    assert.equal(followerDelta.delta, 28_000);

    // BT requires Instagram which stretch creator hasn't verified -> Tier 3
    const bt = body.campaigns.find((c) => c.id === CAMP_BT_ID);
    assert.equal(bt.tier, 3);
    assert.equal(bt.locked_reason, "PLATFORM_NOT_VERIFIED");
  });

  test("bot creator fails anti-fake baselines and is locked in Tier 3", async () => {
    const store = new PartnersSandboxStore();
    const handle = createBrandCampaignsHandler({ backend: store });
    const body = await (
      await handle(getReq("http://edge/functions/v1/brand-campaigns", { "x-user-id": USER_BOT_CREATOR }))
    ).json();

    assert.equal(body.tiers.tier1_qualified.length, 0);
    const fanta = body.campaigns.find((c) => c.id === CAMP_FANTA_ID);
    assert.equal(fanta.tier, 3);
    assert.equal(fanta.locked_reason, "ANTI_FAKE_BASELINE_FAILED");
  });

  test("saved bookmark toggles persist and filter cleanly with ?saved_only=true; minors cannot bookmark alcohol", async () => {
    const store = new PartnersSandboxStore();
    const handle = createBrandCampaignsHandler({ backend: store });

    const saveRes = await handle(
      postReq(
        "http://edge/functions/v1/brand-campaigns",
        { campaign_id: CAMP_COCA_COLA_ID, action: "save" },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    assert.equal(saveRes.status, 200);
    assert.equal((await saveRes.json()).saved, true);

    const savedList = await (
      await handle(
        getReq("http://edge/functions/v1/brand-campaigns?saved_only=true", {
          "x-user-id": USER_ADULT_CREATOR,
        }),
      )
    ).json();
    assert.deepEqual(
      savedList.campaigns.map((c) => c.id),
      [CAMP_COCA_COLA_ID],
    );

    const toggleOff = await handle(
      postReq(
        "http://edge/functions/v1/brand-campaigns",
        { campaign_id: CAMP_COCA_COLA_ID, action: "toggle" },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    assert.equal((await toggleOff.json()).saved, false);

    // Minor cannot bookmark Ursus
    const minorBookmark = await handle(
      postReq(
        "http://edge/functions/v1/brand-campaigns",
        { campaign_id: CAMP_URSUS_ID, action: "save" },
        { "x-user-id": USER_MINOR_16 },
      ),
    );
    assert.equal(minorBookmark.status, 404);
  });

  test("rejects self-declared 18+ age fields per EU DSA Art. 28", async () => {
    const handle = createBrandCampaignsHandler({ backend: new PartnersSandboxStore() });
    const res = await handle(
      postReq(
        "http://edge/functions/v1/brand-campaigns",
        { campaign_id: CAMP_COCA_COLA_ID, am_18_ani: true },
        { "x-user-id": USER_MINOR_16 },
      ),
    );
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, "SELF_DECLARED_AGE_FORBIDDEN");
  });
});

describe("POST /functions/v1/youtube-verify (<500ms Bio-Code challenge & verification)", () => {
  test("issues SB-XXXX challenge and verifies offline in <500ms", async () => {
    const store = new PartnersSandboxStore();
    const handle = createYouTubeVerifyHandler({ backend: store });

    const chalRes = await handle(
      postReq(
        "http://edge/functions/v1/youtube-verify",
        { action: "challenge", handle: "@andrei.vibe" },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    assert.equal(chalRes.status, 200);
    const chalBody = await chalRes.json();
    assert.match(chalBody.bio_code, /^SB-[A-Z0-9]{4}$/);
    assert.ok(chalBody.latency_ms < 500);

    const verRes = await handle(
      postReq(
        "http://edge/functions/v1/youtube-verify",
        { action: "verify", handle: "@andrei.vibe", bio_code: chalBody.bio_code },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    assert.equal(verRes.status, 200);
    const verBody = await verRes.json();
    assert.equal(verBody.verified, true);
    assert.equal(verBody.source, "sandbox");
    assert.equal(verBody.anti_fake.passed, true);
    assert.ok(verBody.latency_ms < 500);
  });

  test("rejects verification when SB-XXXX Bio-Code is missing from channel bio", async () => {
    const store = new PartnersSandboxStore();
    const handle = createYouTubeVerifyHandler({ backend: store });

    const chalBody = await (
      await handle(
        postReq(
          "http://edge/functions/v1/youtube-verify",
          { action: "challenge", handle: "@nomatch.channel" },
          { "x-user-id": USER_ADULT_CREATOR },
        ),
      )
    ).json();

    const failRes = await handle(
      postReq(
        "http://edge/functions/v1/youtube-verify",
        { action: "verify", handle: "@nomatch.channel", bio_code: chalBody.bio_code },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    assert.equal(failRes.status, 422);
    assert.equal((await failRes.json()).error, "BIO_CODE_NOT_FOUND");

    // Once creator updates YouTube bio in sandbox, verification succeeds immediately
    store.simulateYouTubeBioUpdate("@nomatch.channel", `Festival creator ${chalBody.bio_code}`);
    const okRes = await handle(
      postReq(
        "http://edge/functions/v1/youtube-verify",
        { action: "verify", handle: "@nomatch.channel", bio_code: chalBody.bio_code },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    assert.equal(okRes.status, 200);
  });

  test("uses YouTube Data API v3 channels.list when YOUTUBE_API_KEY is set without leaking key", async () => {
    const secretKey = "AIzaSy-SECRET-YT-KEY-999";
    let capturedUrl = "";

    const mockFetch = async (url) => {
      capturedUrl = String(url);
      return new Response(
        JSON.stringify({
          items: [
            {
              id: "UC_LIVE_API_01",
              snippet: { description: "Official StageBuddy creator SB-7F4K" },
              statistics: { subscriberCount: "45000", viewCount: "600000", videoCount: "40" },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const handle = createYouTubeVerifyHandler({
      env: { YOUTUBE_API_KEY: secretKey },
      fetchImpl: mockFetch,
    });

    const chalBody = await (
      await handle(
        postReq(
          "http://edge/functions/v1/youtube-verify",
          { action: "challenge", handle: "@andrei.vibe" },
          { "x-user-id": USER_ADULT_CREATOR },
        ),
      )
    ).json();

    const verRes = await handle(
      postReq(
        "http://edge/functions/v1/youtube-verify",
        { action: "verify", handle: "@andrei.vibe", bio_code: chalBody.bio_code },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    assert.equal(verRes.status, 200);
    const rawText = await verRes.text();
    assert.equal(rawText.includes(secretKey), false);
    const parsed = JSON.parse(rawText);
    assert.equal(parsed.source, "youtube_api");
    assert.equal(parsed.channel_id, "UC_LIVE_API_01");
    assert.ok(capturedUrl.includes("googleapis.com/youtube/v3/channels"));
    assert.ok(capturedUrl.includes("forHandle=andrei.vibe"));

    // Verify error paths also never leak YOUTUBE_API_KEY
    const failingHandle = createYouTubeVerifyHandler({
      env: { YOUTUBE_API_KEY: secretKey },
      fetchImpl: async () => new Response("Forbidden", { status: 403 }),
    });
    const c2 = await (
      await failingHandle(
        postReq(
          "http://edge/functions/v1/youtube-verify",
          { action: "challenge", handle: "@andrei.vibe" },
          { "x-user-id": USER_ADULT_CREATOR },
        ),
      )
    ).json();
    const errRes = await failingHandle(
      postReq(
        "http://edge/functions/v1/youtube-verify",
        { action: "verify", handle: "@andrei.vibe", bio_code: c2.bio_code },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    assert.equal(errRes.status, 502);
    assert.equal((await errRes.text()).includes(secretKey), false);
  });
});

describe("POST /functions/v1/campaign-claim (atomic slots, 24h TTL, DSA 18+, TIER_A_BRAND_AD)", () => {
  test("decrements slots atomically, locks #publicitate & TIER_A_BRAND_AD, and emits deep link", async () => {
    const store = new PartnersSandboxStore();
    const handle = createCampaignClaimHandler({ backend: store });
    const before = store.getCampaignSnapshot(CAMP_COCA_COLA_ID);

    const res = await handle(
      postReq(
        "http://edge/functions/v1/campaign-claim",
        { campaign_id: CAMP_COCA_COLA_ID, audio_choice: "TIER_A_BRAND_AD" },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    assert.equal(res.status, 201);
    const body = await res.json();

    assert.equal(body.campaign_slots_remaining, before.slots_remaining - 1);
    assert.equal(body.budget_remaining_bani, before.budget_remaining_bani - before.payout_reserve_bani);
    assert.equal(body.ttl_hours, 24);
    assert.equal(body.deep_link, `stagebuddy://create?campaign_id=${CAMP_COCA_COLA_ID}`);
    assert.equal(body.handoff_lock.disclosure_locked, true);
    assert.equal(body.handoff_lock.burn_into_video, false);
    assert.ok(body.handoff_lock.mandatory_hashtags.includes("#publicitate"));
    assert.equal(body.handoff_lock.audio_tier, "TIER_A_BRAND_AD");
    assert.equal(body.handoff_lock.cna_116_2026_notice_required, true); // 125k >= 100k
  });

  test("rejects TIER_A_GLOBAL audio, <18 minors, and anti-fake failing accounts", async () => {
    const store = new PartnersSandboxStore();
    const handle = createCampaignClaimHandler({ backend: store });

    const badAudio = await handle(
      postReq(
        "http://edge/functions/v1/campaign-claim",
        { campaign_id: CAMP_COCA_COLA_ID, audio_tier: "TIER_A_GLOBAL" },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    assert.equal(badAudio.status, 400);
    assert.equal((await badAudio.json()).error, "INVALID_COMMERCIAL_AUDIO");

    const minorClaim = await handle(
      postReq(
        "http://edge/functions/v1/campaign-claim",
        { campaign_id: CAMP_URSUS_ID },
        { "x-user-id": USER_MINOR_16 },
      ),
    );
    assert.equal(minorClaim.status, 403);
    assert.equal((await minorClaim.json()).error, "AGE_18_VERIFIED_REQUIRED");

    const botClaim = await handle(
      postReq(
        "http://edge/functions/v1/campaign-claim",
        { campaign_id: CAMP_FANTA_ID },
        { "x-user-id": USER_BOT_CREATOR },
      ),
    );
    assert.equal(botClaim.status, 403);
    assert.equal((await botClaim.json()).error, "ANTI_FAKE_BASELINE_FAILED");

    const casualClaim = await handle(
      postReq(
        "http://edge/functions/v1/campaign-claim",
        { campaign_id: CAMP_FANTA_ID },
        { "x-user-id": USER_CASUAL_ADULT },
      ),
    );
    assert.equal(casualClaim.status, 403);
    assert.equal((await casualClaim.json()).error, "ANTI_FAKE_BASELINE_FAILED");
  });

  test("expires unclaimed slots automatically at 24h TTL and restores slots_remaining", async () => {
    let clockMs = START_TIME;
    const store = new PartnersSandboxStore({ now: () => new Date(clockMs) });
    const claimHandle = createCampaignClaimHandler({ backend: store });
    const listHandle = createBrandCampaignsHandler({ backend: store });

    const initialSlots = store.getCampaignSnapshot(CAMP_FANTA_ID).slots_remaining;
    const claimRes = await claimHandle(
      postReq(
        "http://edge/functions/v1/campaign-claim",
        { campaign_id: CAMP_FANTA_ID, audio_choice: "ORIGINAL_MIC_VOICE_ONLY" },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    assert.equal(claimRes.status, 201);
    const claimBody = await claimRes.json();
    assert.equal(claimBody.campaign_slots_remaining, initialSlots - 1);
    assert.equal(claimBody.claim.audio_label, "Original Mic / Voice Only");

    // Still active at +23h59m
    clockMs += 23 * 60 * 60 * 1000 + 59 * 60 * 1000;
    assert.equal(store.getCampaignSnapshot(CAMP_FANTA_ID).slots_remaining, initialSlots - 1);

    // Expires cleanly at +24h
    clockMs += 2 * 60 * 1000;
    const listBody = await (
      await listHandle(getReq("http://edge/functions/v1/brand-campaigns", { "x-user-id": USER_ADULT_CREATOR }))
    ).json();
    const fantaAfter = listBody.campaigns.find((c) => c.id === CAMP_FANTA_ID);
    assert.equal(fantaAfter.slots_remaining, initialSlots);
  });

  test("concurrent claims respect remaining slots without ever dropping below zero", async () => {
    const store = new PartnersSandboxStore();
    const claimHandle = createCampaignClaimHandler({ backend: store });
    const campBefore = store.getCampaignSnapshot(CAMP_MICRO_PERK_ID);
    const totalRemaining = campBefore.slots_remaining; // 88

    // Claim 85 slots first so only 3 slots remain
    const warmupCallers = Array.from({ length: totalRemaining - 3 }, (_, i) => `warmup-user-${i}`);
    await Promise.all(
      warmupCallers.map((uid) =>
        claimHandle(
          postReq("http://edge/functions/v1/campaign-claim", { campaign_id: CAMP_MICRO_PERK_ID }, { "x-user-id": uid }),
        ),
      ),
    );
    assert.equal(store.getCampaignSnapshot(CAMP_MICRO_PERK_ID).slots_remaining, 3);

    // Fire 8 concurrent claims for the last 3 slots -> exactly 3 succeed (201) and 5 get 409
    const raceCallers = Array.from({ length: 8 }, (_, i) => `race-user-${i}`);
    const results = await Promise.all(
      raceCallers.map((uid) =>
        claimHandle(
          postReq("http://edge/functions/v1/campaign-claim", { campaign_id: CAMP_MICRO_PERK_ID }, { "x-user-id": uid }),
        ),
      ),
    );
    const succeeded = results.filter((r) => r.status === 201).length;
    const exhausted = results.filter((r) => r.status === 409).length;
    assert.equal(succeeded, 3);
    assert.equal(exhausted, 5);
    assert.equal(store.getCampaignSnapshot(CAMP_MICRO_PERK_ID).slots_remaining, 0);
  });
});

describe("GET / POST /functions/v1/campaign-escrow (T+24/48/72h, Vision, Art. 114 10% vs Wristband 0-RON)", () => {
  test("enforces Legea 363/2007 #publicitate, OUG 18/2026 anti-greenwashing, and Vision competitor guard", async () => {
    const store = new PartnersSandboxStore();
    const claimHandle = createCampaignClaimHandler({ backend: store });
    const escrowHandle = createCampaignEscrowHandler({ backend: store });

    const claimBody = await (
      await claimHandle(
        postReq(
          "http://edge/functions/v1/campaign-claim",
          { campaign_id: CAMP_URSUS_ID },
          { "x-user-id": USER_ADULT_CREATOR },
        ),
      )
    ).json();
    const claimId = claimBody.claim.id;

    // Missing #publicitate / brand_content_toggle
    const missingDisc = await escrowHandle(
      postReq(
        "http://edge/functions/v1/campaign-escrow",
        {
          action: "submit_deliverable",
          claim_id: claimId,
          caption: "Vibing at Main Stage #UrsusStage",
          hashtags: ["#UrsusStage"],
          brand_content_toggle: false,
        },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    assert.equal(missingDisc.status, 422);
    assert.equal((await missingDisc.json()).error, "DISCLOSURE_MISSING");

    // Greenwashing OUG 18/2026
    const greenwash = await escrowHandle(
      postReq(
        "http://edge/functions/v1/campaign-escrow",
        {
          action: "submit_deliverable",
          claim_id: claimId,
          caption: "100% eco friendly festival cup #publicitate",
          hashtags: ["#publicitate"],
          brand_content_toggle: true,
        },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    assert.equal(greenwash.status, 422);
    assert.equal((await greenwash.json()).error, "GREENWASHING_BLOCKED");

    // Competitor beer brand detected in Vision OCR
    const competitor = await escrowHandle(
      postReq(
        "http://edge/functions/v1/campaign-escrow",
        {
          action: "submit_deliverable",
          claim_id: claimId,
          caption: "Sunset cu @ursusro #publicitate #UrsusStage",
          hashtags: ["#publicitate", "#UrsusStage"],
          brand_content_toggle: true,
          detected_brands: ["heineken"],
        },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    assert.equal(competitor.status, 422);
    assert.equal((await competitor.json()).error, "VISION_COMPETITOR_DETECTED");
  });

  test("executes T+0 -> T24 -> T48 -> T72 transitions and settles wristband (0 fee) vs Stripe/IBAN (Art. 114 10% tax)", async () => {
    let clockMs = START_TIME;
    const store = new PartnersSandboxStore({ now: () => new Date(clockMs) });
    const claimHandle = createCampaignClaimHandler({ backend: store });
    const escrowHandle = createCampaignEscrowHandler({ backend: store });

    // Claim 1: Wristband settlement (0 RON fee, 0 tax)
    const claim1 = (
      await (
        await claimHandle(
          postReq(
            "http://edge/functions/v1/campaign-claim",
            { campaign_id: CAMP_COCA_COLA_ID },
            { "x-user-id": USER_ADULT_CREATOR },
          ),
        )
      ).json()
    ).claim;

    const t0Res = await escrowHandle(
      postReq(
        "http://edge/functions/v1/campaign-escrow",
        {
          action: "submit_deliverable",
          claim_id: claim1.id,
          caption: "Festival clip @cocacolaro #publicitate #ad #NIBIRU",
          hashtags: ["#publicitate", "#ad", "#NIBIRU"],
          brand_content_toggle: true,
          detected_brands: ["coca-cola"],
        },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    assert.equal(t0Res.status, 200);
    const t0Body = await t0Res.json();
    assert.equal(t0Body.escrow.status, "BLOCAT");
    assert.match(t0Body.escrow.tag_snapshot_sha256, /^[a-f0-9]{64}$/);

    // Premature T24 rejected
    const earlyT24 = await escrowHandle(
      postReq(
        "http://edge/functions/v1/campaign-escrow",
        { action: "checkpoint", claim_id: claim1.id, checkpoint: "T24" },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    assert.equal(earlyT24.status, 409);
    assert.equal((await earlyT24.json()).error, "CHECKPOINT_TOO_EARLY");

    // Advance +24h -> T24_OK
    clockMs += 24 * 60 * 60 * 1000;
    const t24Body = await (
      await escrowHandle(
        postReq(
          "http://edge/functions/v1/campaign-escrow",
          { action: "checkpoint", claim_id: claim1.id, checkpoint: "T24" },
          { "x-user-id": USER_ADULT_CREATOR },
        ),
      )
    ).json();
    assert.equal(t24Body.escrow.status, "T24_OK");

    // Advance +24h (48h total) -> T48_OK
    clockMs += 24 * 60 * 60 * 1000;
    const t48Body = await (
      await escrowHandle(
        postReq(
          "http://edge/functions/v1/campaign-escrow",
          { action: "checkpoint", claim_id: claim1.id, checkpoint: "T48" },
          { "x-user-id": USER_ADULT_CREATOR },
        ),
      )
    ).json();
    assert.equal(t48Body.escrow.status, "T48_OK");

    // Advance +24h (72h total) -> T72_VERIFIED
    clockMs += 24 * 60 * 60 * 1000;
    const t72Body = await (
      await escrowHandle(
        postReq(
          "http://edge/functions/v1/campaign-escrow",
          { action: "checkpoint", claim_id: claim1.id, checkpoint: "T72" },
          { "x-user-id": USER_ADULT_CREATOR },
        ),
      )
    ).json();
    assert.equal(t72Body.escrow.status, "T72_VERIFIED");

    // Settle onto Cashless Wristband (0 RON fee, 0 tax)
    const settleWristband = await (
      await escrowHandle(
        postReq(
          "http://edge/functions/v1/campaign-escrow",
          {
            action: "settle",
            claim_id: claim1.id,
            payout_rail: "wristband",
            gross_amount_bani: 50_000,
          },
          { "x-user-id": USER_ADULT_CREATOR },
        ),
      )
    ).json();
    assert.equal(settleWristband.escrow.status, "ELIBERAT");
    assert.equal(settleWristband.settlement.platform_fee_bani, 0);
    assert.equal(settleWristband.settlement.tax_withheld_bani, 0);
    assert.equal(settleWristband.settlement.net_payout_bani, 50_000);
    assert.equal(settleWristband.wristband_balance_bani, 50_000);

    // Claim 2: Stripe / IBAN individual settlement -> Art. 114 10% withholding tax
    const claim2 = (
      await (
        await claimHandle(
          postReq(
            "http://edge/functions/v1/campaign-claim",
            { campaign_id: CAMP_FANTA_ID },
            { "x-user-id": USER_ADULT_CREATOR },
          ),
        )
      ).json()
    ).claim;

    await escrowHandle(
      postReq(
        "http://edge/functions/v1/campaign-escrow",
        {
          action: "submit_deliverable",
          claim_id: claim2.id,
          caption: "Beach vibe @fantaro #publicitate #FantaCostinesti",
          hashtags: ["#publicitate", "#FantaCostinesti"],
          brand_content_toggle: true,
        },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    clockMs += 24 * 60 * 60 * 1000;
    await escrowHandle(
      postReq(
        "http://edge/functions/v1/campaign-escrow",
        { action: "checkpoint", claim_id: claim2.id, checkpoint: "T24" },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    clockMs += 24 * 60 * 60 * 1000;
    await escrowHandle(
      postReq(
        "http://edge/functions/v1/campaign-escrow",
        { action: "checkpoint", claim_id: claim2.id, checkpoint: "T48" },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    clockMs += 24 * 60 * 60 * 1000;
    await escrowHandle(
      postReq(
        "http://edge/functions/v1/campaign-escrow",
        { action: "checkpoint", claim_id: claim2.id, checkpoint: "T72" },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );

    const settleIban = await (
      await escrowHandle(
        postReq(
          "http://edge/functions/v1/campaign-escrow",
          {
            action: "settle",
            claim_id: claim2.id,
            payout_rail: "iban",
            tax_regime: "individual",
            gross_amount_bani: 50_000,
          },
          { "x-user-id": USER_ADULT_CREATOR },
        ),
      )
    ).json();
    assert.equal(settleIban.escrow.status, "ELIBERAT");
    assert.equal(settleIban.settlement.tax_rate_bps, 1000);
    assert.equal(settleIban.settlement.tax_withheld_bani, 5_000);
    assert.equal(settleIban.settlement.net_payout_bani, 45_000);
    assert.equal(settleIban.settlement.legal_basis, "COD_FISCAL_ART_114_10PCT");

    const ledgerRes = await escrowHandle(
      getReq("http://edge/functions/v1/campaign-escrow", { "x-user-id": USER_ADULT_CREATOR }),
    );
    assert.equal(ledgerRes.status, 200);
    assert.equal((await ledgerRes.json()).entries.length, 2);
  });

  test("marks escrow DISPUTED_TAG_REMOVED when paid partnership tag is removed before T+72h", async () => {
    let clockMs = START_TIME;
    const store = new PartnersSandboxStore({ now: () => new Date(clockMs) });
    const claimHandle = createCampaignClaimHandler({ backend: store });
    const escrowHandle = createCampaignEscrowHandler({ backend: store });

    const claim = (
      await (
        await claimHandle(
          postReq(
            "http://edge/functions/v1/campaign-claim",
            { campaign_id: CAMP_COCA_COLA_ID },
            { "x-user-id": USER_ADULT_CREATOR },
          ),
        )
      ).json()
    ).claim;

    await escrowHandle(
      postReq(
        "http://edge/functions/v1/campaign-escrow",
        {
          action: "submit_deliverable",
          claim_id: claim.id,
          caption: "Reel @cocacolaro #publicitate #NIBIRU",
          hashtags: ["#publicitate", "#NIBIRU"],
          brand_content_toggle: true,
        },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );

    clockMs += 24 * 60 * 60 * 1000;
    const disputeRes = await escrowHandle(
      postReq(
        "http://edge/functions/v1/campaign-escrow",
        {
          action: "checkpoint",
          claim_id: claim.id,
          checkpoint: "T24",
          tag_still_present: false,
        },
        { "x-user-id": USER_ADULT_CREATOR },
      ),
    );
    assert.equal(disputeRes.status, 409);
    const disputeBody = await disputeRes.json();
    assert.equal(disputeBody.error, "DISCLOSURE_TAG_REMOVED");
    assert.equal(disputeBody.details.escrow.status, "DISPUTED_TAG_REMOVED");
  });
});

describe("Supabase REST adapter path (mocked PostgREST + Auth)", () => {
  test("filters <18 alcohol server-side even when SUPABASE_URL + service-role key are configured", async () => {
    const minorToken = makeJwt({
      sub: "sb-minor-01",
      app_metadata: { is_adult_18_plus: false, age_tier: "MINOR_OR_UNVERIFIED" },
    });

    const queries = [];
    const mockFetch = async (url) => {
      const target = String(url);
      queries.push(target);
      if (target.endsWith("/auth/v1/user")) {
        return new Response(
          JSON.stringify({
            id: "sb-minor-01",
            app_metadata: { is_adult_18_plus: false, age_tier: "MINOR_OR_UNVERIFIED" },
          }),
          { status: 200 },
        );
      }
      if (target.includes("/rest/v1/tickets")) {
        return new Response(
          JSON.stringify([{ id: "tk-minor", ticket_status: "VALID", is_adult_18_plus: false, age_tier: "MINOR_OR_UNVERIFIED" }]),
          { status: 200 },
        );
      }
      if (target.includes("/rest/v1/campaign_claims")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (target.includes("/rest/v1/brand_campaigns")) {
        // Even if PostgREST mock returned an alcohol row, adapter double-guards and drops it
        return new Response(
          JSON.stringify([
            {
              id: CAMP_COCA_COLA_ID,
              slug: "coca-cola",
              brand_name: "Coca-Cola",
              brand_handle: "@cocacolaro",
              platform: "tiktok",
              logo_plate_bg: "#FFFFFF",
              logo_url: "https://cdn.stagebuddy.ro/brands/coca-cola.webp",
              payout_rate_eur_cents: 2000,
              payout_label_i18n: { ro: "până la 20 € / 10K", en: "up to €20 / 10K" },
              total_budget_bani: 500000,
              budget_remaining_bani: 500000,
              payout_reserve_bani: 25000,
              slots_total: 20,
              slots_remaining: 14,
              min_followers: 100000,
              min_median_views: 5000,
              min_engagement_rate: 3.0,
              min_posts_90d: 3,
              target_age_range: "23-35",
              is_alcohol: false,
              requires_18_plus: true,
              is_micro_perk: false,
              required_hashtag: "#NIBIRU",
              licensed_track_label: "Coca-Cola Summer Beat",
              competitor_exclusions: ["pepsi"],
              cerinte_summary_i18n: { ro: "#publicitate", en: "#publicitate" },
              alcohol_warning_i18n: null,
              sponsor_cui_vat: "RO474152",
              niche_tags: ["festival"],
              is_active: true,
            },
            {
              id: CAMP_URSUS_ID,
              slug: "ursus",
              brand_name: "Ursus",
              brand_handle: "@ursusro",
              platform: "instagram",
              logo_plate_bg: "#F8F5EE",
              logo_url: "https://cdn.stagebuddy.ro/brands/ursus.webp",
              payout_rate_eur_cents: 2200,
              payout_label_i18n: { ro: "până la 22 € / 10K", en: "up to €22 / 10K" },
              total_budget_bani: 440000,
              budget_remaining_bani: 440000,
              payout_reserve_bani: 22000,
              slots_total: 10,
              slots_remaining: 6,
              min_followers: 10000,
              min_median_views: 1500,
              min_engagement_rate: 3.5,
              min_posts_90d: 3,
              target_age_range: "18-35",
              is_alcohol: true,
              requires_18_plus: true,
              is_micro_perk: false,
              required_hashtag: "#UrsusStage",
              licensed_track_label: "Ursus Beat",
              competitor_exclusions: ["heineken"],
              cerinte_summary_i18n: { ro: "#publicitate", en: "#publicitate" },
              alcohol_warning_i18n: { ro: "18+", en: "18+" },
              sponsor_cui_vat: "RO199095",
              niche_tags: ["music"],
              is_active: true,
            },
          ]),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify([]), { status: 200 });
    };

    const handle = createBrandCampaignsHandler({
      env: { SUPABASE_URL: "https://demo.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "svc-secret-key" },
      fetchImpl: mockFetch,
    });

    const res = await handle(
      getReq("http://edge/functions/v1/brand-campaigns", { Authorization: `Bearer ${minorToken}` }),
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.mode, "supabase");
    assert.equal(body.alcohol_excluded, true);
    assert.equal(body.campaigns.some((c) => c.is_alcohol), false);
    assert.ok(queries.some((q) => q.includes("is_alcohol=eq.false")));
  });
});
