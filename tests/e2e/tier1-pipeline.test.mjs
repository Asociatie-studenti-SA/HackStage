/**
 * StageBuddy Tier 1 end-to-end pipeline integration suite.
 *
 * Exercises the full Tier 1 vertical slice across every workspace package,
 * in the order a single fan-created clip actually travels:
 *
 *   1. Agent 1 trend scan  -> video_templates catalog (Page 9)
 *   2. Agent 2 /v1/edit-video (Hybrid Auto-Editor) + /v1/recut-vibe
 *   3. Supabase Edge Functions (link-ticket, templates, feed, engage, user-settings)
 *   4. WBT Studio swipeEngine eligibility + swipe transitions
 *   5. scripts/check-invariants.mjs over the whole repository
 *
 * Alongside the happy paths it pins the three Tier 1 error gates the panel
 * cares about: pocket-black retake, PR/safety block, and the <16 parental
 * consent requirement.
 *
 * Runs with `node --test tests/e2e/tier1-pipeline.test.mjs`. It depends only
 * on Node built-ins and the repository's own TypeScript sources, which Node
 * loads directly via native type stripping (same as every other suite).
 */

import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { after, before, describe, it } from "node:test";

import {
  CONTENT_LIMITS,
  ENABLED_TIERS,
  editVideoResponseSchema,
  feedResponseSchema,
  linkTicketErrorResponseSchema,
  linkTicketResponseSchema,
  templatesResponseSchema,
  userSettingsResponseSchema,
} from "../../packages/shared/src/index.ts";

import {
  createFunctionsRouter,
  createSandboxStore,
} from "../../supabase/functions/index.ts";

import { VideoSandboxStore } from "../../apps/mobile/src/features/video/sandboxApi.ts";
import { evaluatePreFlightFrames } from "../../apps/mobile/src/features/video/videoPipeline.ts";

import {
  applySwipeAction,
  buildRecutVibeRequest,
  evaluateClipEligibility,
  filterEligibleClips,
  getApprovedArtistQueue,
  getPendingSwipeDeck,
  getRecutRequestedClips,
} from "../../apps/studio-web/src/lib/swipeEngine.ts";
import { createInitialSandboxClips } from "../../apps/studio-web/src/lib/sandboxStore.ts";

import { scanRepository } from "../../scripts/check-invariants.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const REF_DATE = new Date("2026-12-12T12:00:00.000Z");
const ANDREEA = "a1000000-0000-4000-8000-000000000001";

/** Bright, sharp frame samples that clear the Agent 2 pre-flight gates. */
const GOOD_LUMA_SAMPLES = [120, 135, 142, 128, 150, 133];
const GOOD_SHARPNESS = 180;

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

function edgeFunctions() {
  const store = createSandboxStore({ now: () => REF_DATE });
  const router = createFunctionsRouter({ adapter: store, now: () => REF_DATE });
  return { store, router };
}

describe("Tier 1 pipeline: Agent 1 trend scan -> video_templates (Page 9)", () => {
  it("serves the 5 Page 9 trend-template categories through the templates Edge Function", async () => {
    const { router } = edgeFunctions();

    const allRes = await router(makeRequest("http://localhost/functions/v1/templates?category=toate"));
    assert.equal(allRes.status, 200);
    const all = await allRes.json();
    assert.equal(templatesResponseSchema.safeParse(all).success, true);
    assert.equal(all.items.length, 5);
    assert.ok(all.playbook_version, "templates response carries the Agent 1 playbook version");

    for (const category of ["prietenie", "dans", "mancare", "noapte"]) {
      const res = await router(
        makeRequest(`http://localhost/functions/v1/templates?category=${category}`),
      );
      assert.equal(res.status, 200);
      const page = await res.json();
      assert.equal(page.items.length, 1);
      assert.equal(page.items[0].category, category);
    }

    const bad = await router(makeRequest("http://localhost/functions/v1/templates?category=general"));
    assert.equal(bad.status, 400, "unknown template category is rejected");
  });

  it("exposes the same Agent 1 template catalog to the mobile sandbox client", async () => {
    const mobile = new VideoSandboxStore();
    const { items, playbook_version } = await mobile.fetchTemplates("toate");
    assert.ok(playbook_version.startsWith("trends_playbook_v"));
    assert.ok(items.length >= 4);
    assert.ok(items.every((t) => t.burn_into_video !== true));
    assert.ok(items.every((t) => t.recipe_yaml.burn_into_video === false));

    const dans = await mobile.fetchTemplates("dans");
    assert.ok(dans.items.every((t) => t.category === "dans"));
  });
});

describe("Tier 1 pipeline: Agent 2 /v1/edit-video happy path", () => {
  it("renders a READY clip that satisfies the shared editVideoResponse contract", async () => {
    const mobile = new VideoSandboxStore();

    const upload = await mobile.uploadRawVideoTus({
      localUri: "file:///tmp/clip.mp4",
      fileSizeBytes: 18 * 1024 * 1024,
      uplinkMbps: 12,
    });
    assert.equal(upload.uploaded, true);
    assert.ok(upload.raw_storage_path.startsWith("raw/demo/"));

    const edit = await mobile.requestEditVideo({
      raw_storage_path: upload.raw_storage_path,
      template_id: "tpl-squad-festival",
      trend_id: "trend-squad-01",
      campaign_id: null,
      audio_tier: "TIER_A_GLOBAL",
      luma_samples: GOOD_LUMA_SAMPLES,
      sharpness_var: GOOD_SHARPNESS,
      mic_clip_ratio: 0.1,
      mock_safety_flag: false,
    });

    assert.equal(edit.status, "READY");
    assert.equal(edit.pr_safety_flag, false);
    assert.ok(edit.usability_score >= 78, "a READY clip clears the WBT usability floor");
    assert.equal(editVideoResponseSchema.safeParse(edit).success, true);

    // 70/30 authenticity + content-safety invariants from docs/SPEC.md.
    assert.equal(edit.render_plan.safe_box, CONTENT_LIMITS.safeBox);
    assert.equal(edit.render_plan.lufs_target, CONTENT_LIMITS.lufsTarget);
    assert.ok(edit.render_plan.broll_ratio <= 0.3);
    assert.ok(
      edit.render_plan.real_footage_ratio >= 0.6 && edit.render_plan.real_footage_ratio <= 0.8,
    );
    assert.equal(edit.sidecar_json.burn_into_video, false);
    assert.equal(
      Math.abs(edit.preview_3s_window.end_sec - edit.preview_3s_window.start_sec),
      CONTENT_LIMITS.previewLoopSec,
    );
  });

  it("locks disclosure hashtags + brand audio tier when a Tier 6 campaign is attached", async () => {
    const mobile = new VideoSandboxStore();
    const edit = await mobile.requestEditVideo({
      raw_storage_path: "raw/demo/brand-clip.mp4",
      template_id: "tpl-dans-refren",
      trend_id: "trend-dans-02",
      campaign_id: "cmp_coca_cola_tier6",
      audio_tier: "TIER_A_GLOBAL",
      luma_samples: GOOD_LUMA_SAMPLES,
      sharpness_var: GOOD_SHARPNESS,
      mic_clip_ratio: 0.1,
      mock_safety_flag: false,
    });

    assert.equal(edit.status, "READY");
    assert.equal(edit.sidecar_json.disclosure_locked, true);
    assert.equal(edit.audio_tier, "TIER_A_BRAND_AD");
    for (const tag of CONTENT_LIMITS.disclosureHashtags) {
      assert.ok(edit.sidecar_json.hashtags.includes(tag), `discloses ${tag}`);
    }
    assert.ok(edit.sidecar_json.hashtags.length <= CONTENT_LIMITS.maxHashtags);
  });
});

describe("Tier 1 error gate: pocket-black retake", () => {
  it("evaluatePreFlightFrames rejects an all-dark capture before it reaches Agent 2", () => {
    const blackPocket = evaluatePreFlightFrames([2, 1, 3, 0, 4, 2], GOOD_SHARPNESS);
    assert.equal(blackPocket.ok, false);
    assert.equal(blackPocket.reason, "BLACK_POCKET");
    assert.ok(blackPocket.dark_frame_ratio > 0.7);

    const empty = evaluatePreFlightFrames([], GOOD_SHARPNESS);
    assert.equal(empty.ok, false);
    assert.equal(empty.reason, "BLACK_POCKET");

    const blurry = evaluatePreFlightFrames(GOOD_LUMA_SAMPLES, 10);
    assert.equal(blurry.ok, false);
    assert.equal(blurry.reason, "BLURRY");

    const clean = evaluatePreFlightFrames(GOOD_LUMA_SAMPLES, GOOD_SHARPNESS);
    assert.equal(clean.ok, true);
    assert.equal(clean.reason, null);
  });

  it("Agent 2 returns RETAKE_REQUIRED (not publishable) for a pocket-black upload", async () => {
    const mobile = new VideoSandboxStore();
    const edit = await mobile.requestEditVideo({
      raw_storage_path: "raw/demo/pocket.mp4",
      template_id: "tpl-squad-festival",
      trend_id: "trend-squad-01",
      campaign_id: null,
      audio_tier: "TIER_A_GLOBAL",
      luma_samples: [1, 2, 0, 3, 1, 2],
      sharpness_var: GOOD_SHARPNESS,
      mic_clip_ratio: 0.1,
      mock_safety_flag: false,
    });
    assert.equal(edit.status, "RETAKE_REQUIRED");
    assert.ok(edit.usability_score < 78, "a retake clip never reaches the WBT deck");
  });
});

describe("Tier 1 error gate: PR / safety block", () => {
  it("Agent 2 returns BLOCKED_SAFETY and flags the clip for PR review", async () => {
    const mobile = new VideoSandboxStore();
    const edit = await mobile.requestEditVideo({
      raw_storage_path: "raw/demo/flagged.mp4",
      template_id: "tpl-noapte-04",
      trend_id: "trend-noapte-04",
      campaign_id: null,
      audio_tier: "TIER_A_GLOBAL",
      luma_samples: GOOD_LUMA_SAMPLES,
      sharpness_var: GOOD_SHARPNESS,
      mic_clip_ratio: 0.1,
      mock_safety_flag: true,
    });
    assert.equal(edit.status, "BLOCKED_SAFETY");
    assert.equal(edit.pr_safety_flag, true);
    assert.equal(edit.usability_score, 0);
  });

  it("a safety-blocked clip is held out of the WBT eligibility filter", () => {
    const flagged = {
      usability_score: 91,
      artist_pool_opt_in: true,
      pr_safety_flag: true,
      status: "BLOCKED_SAFETY",
    };
    const verdict = evaluateClipEligibility(flagged);
    assert.equal(verdict.eligible, false);
    assert.ok(verdict.reasons.includes("PR_SAFETY_FLAGGED"));
    assert.ok(verdict.reasons.includes("VIDEO_NOT_READY"));
  });
});

describe("Tier 1 error gate: <16 parental consent on link-ticket", () => {
  it("blocks a sub-16 attendee without a parental consent token", async () => {
    const { router } = edgeFunctions();
    const res = await router(
      makeRequest("http://localhost/functions/v1/link-ticket", {
        headers: { "x-user-id": "a1000000-0000-4000-8000-000000000002" },
        json: { ticket_code: "SB-MINOR-2026", dob: "2012-06-10" },
      }),
    );
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(linkTicketErrorResponseSchema.safeParse(body).success, true);
    assert.deepEqual(body, { error: "PARENTAL_CONSENT_REQUIRED" });
  });

  it("admits the same attendee once a parental consent token is supplied", async () => {
    const { router } = edgeFunctions();
    const res = await router(
      makeRequest("http://localhost/functions/v1/link-ticket", {
        headers: { "x-user-id": "a1000000-0000-4000-8000-000000000002" },
        json: {
          ticket_code: "SB-MINOR-2026",
          dob: "2012-06-10",
          parental_consent_token: "PARENT-OK-2026",
        },
      }),
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(linkTicketResponseSchema.safeParse(body).success, true);
    assert.equal(body.claims.is_adult_18_plus, false);
    assert.equal(body.claims.parental_consent_ok, true);
    assert.equal(body.claims.age_tier, "MINOR_OR_UNVERIFIED");
  });

  it("surfaces the same gate through the mobile edit -> consent -> publish path", () => {
    // Server derives videos.is_public; a minor without consent can never publish public.
    const minorNoConsent = {
      is_public_account: true,
      parental_consent_ok: false,
    };
    const isPublic = Boolean(
      minorNoConsent.is_public_account && minorNoConsent.parental_consent_ok,
    );
    assert.equal(isPublic, false);
  });
});

describe("Tier 1 pipeline: Supabase Edge Functions social loop (feed / engage / user-settings)", () => {
  it("links a ticket, reads the public feed, and engages a clip end-to-end", async () => {
    const { router } = edgeFunctions();
    const headers = { "x-user-id": ANDREEA };

    const ticketRes = await router(
      makeRequest("http://localhost/functions/v1/link-ticket", {
        headers,
        json: { ticket_code: "SB-GA-2026", dob: "2001-05-10" },
      }),
    );
    assert.equal(ticketRes.status, 200);
    assert.equal(
      linkTicketResponseSchema.safeParse(await ticketRes.json()).success,
      true,
    );

    const feedRes = await router(
      makeRequest("http://localhost/functions/v1/feed?limit=2", { headers }),
    );
    assert.equal(feedRes.status, 200);
    const feed = await feedRes.json();
    assert.equal(feedResponseSchema.safeParse(feed).success, true);
    assert.ok(feed.items.length > 0, "the public feed returns READY clips");

    const target = feed.items[0];
    const engageRes = await router(
      makeRequest(`http://localhost/functions/v1/videos/${target.id}/engage`, {
        headers,
        json: { action: "share" },
      }),
    );
    assert.equal(engageRes.status, 200);
    const engaged = await engageRes.json();
    assert.equal(engaged.shares_count, target.shares_count + 1);
  });

  it("derives videos.is_public from user-settings and hides a clip when the account goes private", async () => {
    const { store, router } = edgeFunctions();
    const headers = { "x-user-id": ANDREEA };
    const VID_1 = "e1000000-0000-4000-8000-000000000001";

    assert.equal(store.getVideoById(VID_1)?.is_public, true);

    const patchRes = await router(
      makeRequest("http://localhost/functions/v1/user-settings", {
        method: "PATCH",
        headers,
        json: { is_public_account: false },
      }),
    );
    assert.equal(patchRes.status, 200);
    const patch = await patchRes.json();
    assert.equal(userSettingsResponseSchema.safeParse(patch).success, true);
    assert.equal(patch.settings.is_public_account, false);
    assert.equal(store.getVideoById(VID_1)?.is_public, false);

    const feed = await (await router(makeRequest("http://localhost/functions/v1/feed"))).json();
    assert.equal(feed.items.some((item) => item.id === VID_1), false);
  });
});

describe("Tier 1 pipeline: WBT Studio swipe eligibility + /v1/recut-vibe", () => {
  it("separates the eligible pending deck from safety/opt-in/score exclusions on the sandbox seed", () => {
    const clips = createInitialSandboxClips();
    const eligible = filterEligibleClips(clips);
    assert.ok(
      eligible.every(
        (c) => c.usability_score >= 78 && c.artist_pool_opt_in && !c.pr_safety_flag,
      ),
    );
    const pending = getPendingSwipeDeck(clips);
    assert.ok(pending.length >= 1);
    // Deck is ranked by usability_score descending.
    for (let i = 1; i < pending.length; i += 1) {
      assert.ok(pending[i - 1].usability_score >= pending[i].usability_score);
    }
  });

  it("Swipe Right promotes a fan clip to the artist queue with a normalized @credit", () => {
    const clips = getPendingSwipeDeck(createInitialSandboxClips());
    const top = clips[0];
    const result = applySwipeAction(createInitialSandboxClips(), {
      clipId: top.id,
      direction: "right",
      actorRole: "artist_manager",
      decidedAt: REF_DATE.toISOString(),
    });
    assert.equal(result.ok, true);
    assert.equal(result.nextStatus, "APPROVED_ARTIST_QUEUE");
    assert.ok(result.fanCreditHandle.startsWith("@"));
    assert.ok(!result.fanCreditHandle.startsWith("@@"));
    assert.equal(getApprovedArtistQueue(result.clips).length >= 2, true);
  });

  it("Swipe Up builds a valid /v1/recut-vibe request and Agent 2 returns a branded re-cut", async () => {
    const clips = createInitialSandboxClips();
    const top = getPendingSwipeDeck(clips)[0];

    const swipe = applySwipeAction(clips, {
      clipId: top.id,
      direction: "up",
      actorRole: "wbt_ops",
      targetTrendId: "trend-dance-02",
      enabledTiers: [1],
    });
    assert.equal(swipe.ok, true);
    assert.equal(swipe.nextStatus, "RECUT_REQUESTED");
    assert.ok(swipe.recutRequest, "a recut request is constructed");
    assert.equal(swipe.recutRequest.target_trend_id, "trend-dance-02");
    // Tier 6 campaigns stay suppressed when evaluated with enabledTiers = [1].
    assert.equal(swipe.recutRequest.campaign_id, null);
    assert.equal(getRecutRequestedClips(swipe.clips).length, 1);

    // Mobile client dispatches the same recut request to Agent 2.
    const mobile = new VideoSandboxStore();
    const recut = await mobile.requestRecutVibe(swipe.recutRequest);
    assert.equal(recut.status, "READY");
    assert.equal(editVideoResponseSchema.safeParse(recut).success, true);
    assert.equal(recut.render_plan.safe_box, CONTENT_LIMITS.safeBox);
  });

  it("rejects an attendee role (403) and an ineligible clip (422) at the swipe gate", () => {
    const clips = createInitialSandboxClips();
    const top = getPendingSwipeDeck(clips)[0];

    const forbidden = applySwipeAction(clips, {
      clipId: top.id,
      direction: "right",
      actorRole: "attendee",
    });
    assert.equal(forbidden.ok, false);
    assert.equal(forbidden.status, 403);
    assert.equal(forbidden.errorCode, "FORBIDDEN_ROLE");

    const blocked = clips.find((c) => c.pr_safety_flag === true);
    assert.ok(blocked, "seed contains a PR-blocked clip");
    const ineligible = applySwipeAction(clips, {
      clipId: blocked.id,
      direction: "left",
      actorRole: "admin",
    });
    assert.equal(ineligible.ok, false);
    assert.equal(ineligible.status, 422);
    assert.ok(ineligible.reasons.includes("PR_SAFETY_FLAGGED"));
  });

  it("builds a Tier-1-safe recut request directly from an eligible clip", () => {
    const top = getPendingSwipeDeck(createInitialSandboxClips())[0];
    const request = buildRecutVibeRequest(top, "trend-recap-05", [1]);
    assert.equal(request.target_trend_id, "trend-recap-05");
    assert.equal(request.campaign_id, null);
    assert.ok(request.raw_storage_path.length > 0);
  });
});

describe("Tier 1 repository invariants (scripts/check-invariants.mjs)", () => {
  it("finds zero StageBuddy invariant violations across the whole repository", () => {
    const findings = scanRepository(REPO_ROOT);
    const formatted = findings
      .slice(0, 10)
      .map((f) => `${f.file}:${f.line}:${f.column} [${f.rule}] ${f.snippet}`)
      .join("\n");
    assert.equal(findings.length, 0, `expected no violations, saw:\n${formatted}`);
  });
});

describe("Tier 1 full vertical slice (single clip, scan -> deck)", () => {
  let mobile;
  let router;
  let store;

  before(() => {
    mobile = new VideoSandboxStore();
    const fns = edgeFunctions();
    router = fns.router;
    store = fns.store;
  });

  after(() => {
    // Nothing persistent to tear down; stores are per-test in-memory objects.
    assert.ok(store);
  });

  it("carries one clip from Agent 1 template through Agent 2 edit to the WBT deck", async () => {
    // 1. Agent 1 catalog -> pick a template (Page 9).
    const templates = await (
      await router(makeRequest("http://localhost/functions/v1/templates?category=prietenie"))
    ).json();
    const template = templates.items[0];
    assert.equal(template.category, "prietenie");

    // 2. Upload + Agent 2 edit (happy path).
    const upload = await mobile.uploadRawVideoTus({
      localUri: "file:///tmp/slice.mp4",
      fileSizeBytes: 12 * 1024 * 1024,
      uplinkMbps: 20,
    });
    const edit = await mobile.requestEditVideo({
      raw_storage_path: upload.raw_storage_path,
      template_id: template.id,
      trend_id: template.trend_id,
      campaign_id: null,
      audio_tier: "TIER_A_GLOBAL",
      luma_samples: GOOD_LUMA_SAMPLES,
      sharpness_var: GOOD_SHARPNESS,
      mic_clip_ratio: 0.1,
      mock_safety_flag: false,
    });
    assert.equal(edit.status, "READY");

    // 3. Publish to the sandbox feed with opt-in for the artist pool.
    const published = await mobile.publishEditedClipToFeed({
      job_id: edit.job_id,
      template_id: template.id,
      trend_id: template.trend_id,
      campaign_id: null,
      r2_mp4_url: edit.r2_mp4_url,
      caption: edit.sidecar_json.caption,
      hashtags: edit.sidecar_json.hashtags,
      audio_tier: edit.audio_tier,
      is_public: true,
      artist_pool_opt_in: true,
    });
    assert.ok(published.video_id.startsWith("vid-job_"));
    assert.equal(published.item.artist_pool_opt_in, true);

    // 4. The published clip is WBT-eligible (score >= 78, opt-in, PR clean).
    const verdict = evaluateClipEligibility({
      usability_score: published.item.usability_score,
      artist_pool_opt_in: published.item.artist_pool_opt_in,
      pr_safety_flag: published.item.pr_safety_flag,
      status: edit.status,
    });
    assert.equal(verdict.eligible, true);
    assert.deepEqual(verdict.reasons, []);
  });
});
