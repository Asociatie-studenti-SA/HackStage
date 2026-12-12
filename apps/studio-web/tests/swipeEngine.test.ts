import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createInitialSandboxClips } from "../src/lib/sandboxStore.ts";
import {
  applySwipeAction,
  buildRecutVibeRequest,
  buildSandboxRecutResponse,
  canAccessStudio,
  evaluateClipEligibility,
  filterEligibleClips,
  formatFanCreditHandle,
  getArchivedClips,
  getApprovedArtistQueue,
  getExcludedClipDiagnostics,
  getPendingSwipeDeck,
  getRecutRequestedClips,
  isClipEligible,
  requeueRecutClip,
  undoSwipeAction,
} from "../src/lib/swipeEngine.ts";
import type { StudioVideoClip } from "../src/lib/types.ts";

function makeClip(overrides: Partial<StudioVideoClip> = {}): StudioVideoClip {
  return {
    id: "clip-test-1",
    user_id: "usr-1",
    author_display_name: "Ioana Test",
    author_handle: "ioana.test",
    author_initials: "IT",
    author_avatar_color: "brand.orchidStart",
    artist_id: "artist-1",
    artist_name: "Azteca",
    template_id: "tpl-1",
    trend_id: "trend-squad-01",
    raw_storage_path: "raw/usr-1/clip-1.mp4",
    r2_mp4_url: "https://cdn.stagebuddy.ro/edited/clip-1.mp4",
    caption: "Festival vibe",
    hashtags: ["#stagebuddy", "#beachplease"],
    audio_tier: "TIER_A_GLOBAL",
    audio_label: "Azteca · Vara pe plajă",
    likes_count: 100,
    comments_count: 12,
    saves_count: 9,
    shares_count: 4,
    views_count: 1200,
    is_public: true,
    status: "READY",
    usability_score: 85,
    pr_safety_flag: false,
    artist_pool_opt_in: true,
    swipe_status: "PENDING",
    campaign_id: null,
    created_at: "2026-07-10T00:00:00Z",
    ...overrides,
  };
}

describe("swipeEngine role gate & strict eligibility filter", () => {
  it("allows only artist_manager, wbt_ops, and admin roles", () => {
    assert.equal(canAccessStudio("artist_manager"), true);
    assert.equal(canAccessStudio("wbt_ops"), true);
    assert.equal(canAccessStudio("admin"), true);
    assert.equal(canAccessStudio("attendee"), false);
    assert.equal(canAccessStudio(""), false);
    assert.equal(canAccessStudio(null), false);
    assert.equal(canAccessStudio(undefined), false);
  });

  it("enforces usability_score >= 78 && artist_pool_opt_in && !pr_safety_flag", () => {
    assert.equal(isClipEligible(makeClip({ usability_score: 78 })), true);
    assert.equal(isClipEligible(makeClip({ usability_score: 77 })), false);
    assert.equal(isClipEligible(makeClip({ usability_score: 77.9 })), false);
    assert.equal(isClipEligible(makeClip({ usability_score: Number.NaN })), false);

    assert.equal(isClipEligible(makeClip({ artist_pool_opt_in: false })), false);
    assert.equal(isClipEligible(makeClip({ pr_safety_flag: true })), false);
    assert.equal(isClipEligible(makeClip({ status: "RETAKE_REQUIRED" })), false);
    assert.equal(isClipEligible(makeClip({ status: "BLOCKED_SAFETY" })), false);
    assert.equal(isClipEligible(makeClip({ status: undefined })), true);

    const multiFail = evaluateClipEligibility(
      makeClip({
        usability_score: 60,
        artist_pool_opt_in: false,
        pr_safety_flag: true,
        status: "BLOCKED_SAFETY",
      }),
    );
    assert.equal(multiFail.eligible, false);
    assert.deepEqual(multiFail.reasons, [
      "SCORE_BELOW_THRESHOLD",
      "OPT_IN_REQUIRED",
      "PR_SAFETY_FLAGGED",
      "VIDEO_NOT_READY",
    ]);
  });

  it("separates pending deck, approved queue, and excluded diagnostics cleanly on sandbox seed", () => {
    const seed = createInitialSandboxClips();
    const eligible = filterEligibleClips(seed);
    assert.equal(eligible.length, 5);
    assert.ok(eligible.every((c) => c.usability_score >= 78 && c.artist_pool_opt_in && !c.pr_safety_flag));

    const pending = getPendingSwipeDeck(seed);
    assert.equal(pending.length, 4);
    assert.equal(pending[0]?.usability_score, 92);
    assert.equal(pending[pending.length - 1]?.usability_score, 78);

    const approved = getApprovedArtistQueue(seed);
    assert.equal(approved.length, 1);
    assert.equal(approved[0]?.fan_credit_handle, "@andreea.bp");

    const excluded = getExcludedClipDiagnostics(seed);
    assert.equal(excluded.length, 3);
    const reasonSet = new Set(excluded.flatMap((item) => item.reasons));
    assert.ok(reasonSet.has("OPT_IN_REQUIRED"));
    assert.ok(reasonSet.has("SCORE_BELOW_THRESHOLD"));
    assert.ok(reasonSet.has("PR_SAFETY_FLAGGED"));
  });
});

describe("swipeEngine swipe_status transitions, @fan credit & /v1/recut-vibe", () => {
  it("normalizes @fan credit handles without double @", () => {
    assert.equal(formatFanCreditHandle("ioana.dance"), "@ioana.dance");
    assert.equal(formatFanCreditHandle("@@matei.bp"), "@matei.bp");
    assert.equal(formatFanCreditHandle("   "), "@stagebuddy.fan");
  });

  it("Swipe Right transitions to APPROVED_ARTIST_QUEUE with @fan credit", () => {
    const clips = [makeClip({ id: "c1", author_handle: "elena.bp" })];
    const result = applySwipeAction(clips, {
      clipId: "c1",
      direction: "right",
      actorRole: "artist_manager",
      decidedAt: "2026-07-10T01:00:00Z",
    });

    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.previousStatus, "PENDING");
    assert.equal(result.nextStatus, "APPROVED_ARTIST_QUEUE");
    assert.equal(result.fanCreditHandle, "@elena.bp");
    assert.equal(result.clip.swipe_status, "APPROVED_ARTIST_QUEUE");
    assert.equal(result.clip.fan_credit_handle, "@elena.bp");
    assert.equal(result.clip.approved_by_role, "artist_manager");
    assert.equal(getPendingSwipeDeck(result.clips).length, 0);
    assert.equal(getApprovedArtistQueue(result.clips).length, 1);
  });

  it("Swipe Up transitions to RECUT_REQUESTED and constructs valid /v1/recut-vibe payload", () => {
    const clips = [
      makeClip({
        id: "c2",
        trend_id: "trend-squad-01",
        campaign_id: "cmp_hidden_tier6",
      }),
    ];

    const reqTier1 = buildRecutVibeRequest(clips[0]!, "trend-night-04", [1]);
    assert.equal(reqTier1.campaign_id, null);
    assert.equal(reqTier1.target_trend_id, "trend-night-04");

    const reqTier6 = buildRecutVibeRequest(clips[0]!, "trend-night-04", [1, 6]);
    assert.equal(reqTier6.campaign_id, "cmp_hidden_tier6");

    const result = applySwipeAction(clips, {
      clipId: "c2",
      direction: "up",
      actorRole: "wbt_ops",
      targetTrendId: "trend-night-04",
      enabledTiers: [1],
    });

    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.nextStatus, "RECUT_REQUESTED");
    assert.equal(result.clip.swipe_status, "RECUT_REQUESTED");
    assert.equal(result.clip.recut_target_trend_id, "trend-night-04");
    assert.ok(result.recutRequest);
    assert.equal(result.recutRequest.raw_storage_path, "raw/usr-1/clip-1.mp4");
    assert.equal(result.recutRequest.campaign_id, null);

    const editResp = result.clip.last_edit_response;
    assert.ok(editResp);
    assert.equal(editResp.status, "READY");
    assert.equal(editResp.render_plan.safe_box, "823x960");
    assert.equal(editResp.render_plan.lufs_target, -14);
    assert.equal(editResp.sidecar_json.burn_into_video, false);
    assert.ok(editResp.render_plan.broll_ratio <= 0.3);
    assert.ok(
      editResp.render_plan.real_footage_ratio >= 0.6 &&
        editResp.render_plan.real_footage_ratio <= 0.8,
    );
    assert.equal(getRecutRequestedClips(result.clips).length, 1);

    const requeued = requeueRecutClip(result.clips, "c2", "wbt_ops");
    assert.equal(requeued.ok, true);
    if (!requeued.ok) return;
    assert.equal(requeued.clip.swipe_status, "PENDING");
    assert.equal(requeued.clip.trend_id, "trend-night-04");
  });

  it("Swipe Left transitions to ARCHIVED and supports role-gated undo", () => {
    const clips = [makeClip({ id: "c3" })];
    const result = applySwipeAction(clips, {
      clipId: "c3",
      direction: "left",
      actorRole: "admin",
    });

    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.nextStatus, "ARCHIVED");
    assert.equal(getArchivedClips(result.clips).length, 1);

    // Re-swiping an already ARCHIVED clip is rejected with 409
    const secondSwipe = applySwipeAction(result.clips, {
      clipId: "c3",
      direction: "right",
      actorRole: "admin",
    });
    assert.equal(secondSwipe.ok, false);
    if (!secondSwipe.ok) {
      assert.equal(secondSwipe.status, 409);
      assert.equal(secondSwipe.errorCode, "INVALID_TRANSITION");
    }

    const forbiddenUndo = undoSwipeAction(result.clips, result.historyEntry, "attendee");
    assert.equal(forbiddenUndo.ok, false);

    const undoOk = undoSwipeAction(result.clips, result.historyEntry, "wbt_ops");
    assert.equal(undoOk.ok, true);
    if (!undoOk.ok) return;
    assert.equal(getPendingSwipeDeck(undoOk.clips).length, 1);
  });

  it("blocks attendee mutations (403) and ineligible clips (422)", () => {
    const clips = [
      makeClip({ id: "ok-1" }),
      makeClip({ id: "bad-score", usability_score: 75 }),
      makeClip({ id: "bad-pr", pr_safety_flag: true }),
    ];

    const forbidden = applySwipeAction(clips, {
      clipId: "ok-1",
      direction: "right",
      actorRole: "attendee",
    });
    assert.equal(forbidden.ok, false);
    if (!forbidden.ok) {
      assert.equal(forbidden.status, 403);
      assert.equal(forbidden.errorCode, "FORBIDDEN_ROLE");
    }

    const lowScore = applySwipeAction(clips, {
      clipId: "bad-score",
      direction: "right",
      actorRole: "wbt_ops",
    });
    assert.equal(lowScore.ok, false);
    if (!lowScore.ok) {
      assert.equal(lowScore.status, 422);
      assert.equal(lowScore.errorCode, "INELIGIBLE_CLIP");
      assert.deepEqual(lowScore.reasons, ["SCORE_BELOW_THRESHOLD"]);
    }

    const prBlocked = applySwipeAction(clips, {
      clipId: "bad-pr",
      direction: "left",
      actorRole: "artist_manager",
    });
    assert.equal(prBlocked.ok, false);
    if (!prBlocked.ok) {
      assert.equal(prBlocked.status, 422);
      assert.deepEqual(prBlocked.reasons, ["PR_SAFETY_FLAGGED"]);
    }

    const missing = applySwipeAction(clips, {
      clipId: "does-not-exist",
      direction: "right",
      actorRole: "wbt_ops",
    });
    assert.equal(missing.ok, false);
    if (!missing.ok) {
      assert.equal(missing.status, 404);
    }

    const sandboxRecut = buildSandboxRecutResponse({
      raw_storage_path: "raw/demo/clip-01.mp4",
      target_trend_id: "trend-dance-02",
      campaign_id: "cmp_1",
    });
    assert.equal(sandboxRecut.sidecar_json.disclosure_locked, true);
    assert.ok(sandboxRecut.sidecar_json.hashtags.includes("#publicitate"));
    assert.ok(sandboxRecut.sidecar_json.hashtags.includes("#ad"));
  });
});
