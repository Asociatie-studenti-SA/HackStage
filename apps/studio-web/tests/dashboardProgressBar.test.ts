import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  clamp,
  computeDemoFlowProgress,
  computeReviewProgress,
  toPercent,
} from "../src/lib/progressMetrics.ts";
import {
  STUDIO_COPY,
  containsTurkishCedilla,
  formatCountPercent,
  formatDemoStepAria,
  formatDemoStepValue,
  formatReadyRatio,
  formatReviewProgressAria,
} from "../src/lib/i18n.ts";

describe("progressMetrics.toPercent & clamp primitives", () => {
  it("returns an integer 0..100 and clamps out-of-range inputs", () => {
    assert.equal(toPercent(0, 10), 0);
    assert.equal(toPercent(5, 10), 50);
    assert.equal(toPercent(10, 10), 100);
    assert.equal(toPercent(20, 10), 100); // done above total clamps to 100
    assert.equal(toPercent(-5, 10), 0); // negative done clamps to 0
  });

  it("defines the empty-queue edge case (0/0) as 0% and never NaN/Infinity", () => {
    const zero = toPercent(0, 0);
    assert.equal(zero, 0);
    assert.ok(Number.isFinite(zero));
    assert.ok(!Number.isNaN(zero));
    assert.equal(toPercent(3, 0), 0);
    assert.equal(toPercent(Number.NaN, 10), 0);
    assert.equal(toPercent(5, Number.POSITIVE_INFINITY), 0);
  });

  it("clamps non-finite values to the lower bound", () => {
    assert.equal(clamp(Number.NaN, 0, 100), 0);
    assert.equal(clamp(150, 0, 100), 100);
    assert.equal(clamp(-3, 0, 100), 0);
    assert.equal(clamp(42, 0, 100), 42);
  });
});

describe("progressMetrics.computeReviewProgress", () => {
  it("counts reviewed as approved + recut + archived out of total eligible", () => {
    const m = computeReviewProgress({ approved: 3, recut: 1, archived: 2, pending: 4 });
    assert.equal(m.reviewed, 6);
    assert.equal(m.totalEligible, 10);
    assert.equal(m.percent, 60);
    assert.equal(m.isEmpty, false);
    assert.deepEqual(m.counts, { approved: 3, recut: 1, archived: 2, pending: 4 });
  });

  it("produces segment percentages that sum to exactly 100 on a non-empty queue", () => {
    const m = computeReviewProgress({ approved: 1, recut: 1, archived: 1, pending: 0 });
    const total = m.segments.reduce((sum, s) => sum + s.percent, 0);
    assert.equal(total, 100);
    // Largest-remainder keeps thirds clean (34/33/33/0).
    assert.deepEqual(
      m.segments.map((s) => s.percent),
      [34, 33, 33, 0],
    );
  });

  it("orders segments approved, recut, archived, pending and carries counts", () => {
    const m = computeReviewProgress({ approved: 5, recut: 2, archived: 1, pending: 2 });
    assert.deepEqual(
      m.segments.map((s) => s.key),
      ["approved", "recut", "archived", "pending"],
    );
    assert.deepEqual(
      m.segments.map((s) => s.count),
      [5, 2, 1, 2],
    );
    assert.equal(
      m.segments.reduce((sum, s) => sum + s.percent, 0),
      100,
    );
  });

  it("handles the empty queue as 0% with all-zero segments and isEmpty true", () => {
    const m = computeReviewProgress({ approved: 0, recut: 0, archived: 0, pending: 0 });
    assert.equal(m.reviewed, 0);
    assert.equal(m.totalEligible, 0);
    assert.equal(m.percent, 0);
    assert.equal(m.isEmpty, true);
    assert.deepEqual(
      m.segments.map((s) => s.percent),
      [0, 0, 0, 0],
    );
    for (const s of m.segments) assert.ok(Number.isFinite(s.percent));
  });

  it("reaches 100% once the pending queue is drained", () => {
    const m = computeReviewProgress({ approved: 4, recut: 2, archived: 2, pending: 0 });
    assert.equal(m.percent, 100);
    assert.equal(
      m.segments.reduce((sum, s) => sum + s.percent, 0),
      100,
    );
  });

  it("sanitizes negative and fractional raw counts to non-negative integers", () => {
    const m = computeReviewProgress({ approved: -3, recut: 2.9, archived: 0, pending: 1 });
    assert.equal(m.counts.approved, 0);
    assert.equal(m.counts.recut, 2);
    assert.equal(m.reviewed, 2);
    assert.equal(m.totalEligible, 3);
    assert.ok(Number.isFinite(m.percent));
  });

  it("updates live as a single swipe moves a clip from pending to approved", () => {
    const before = computeReviewProgress({ approved: 0, recut: 0, archived: 0, pending: 8 });
    const after = computeReviewProgress({ approved: 1, recut: 0, archived: 0, pending: 7 });
    assert.equal(before.percent, 0);
    assert.equal(after.percent, 13); // 1/8 rounded
    assert.equal(after.reviewed, 1);
    assert.equal(after.totalEligible, 8);
  });
});

describe("progressMetrics.computeDemoFlowProgress", () => {
  it("computes (activeStepIndex + 1) / totalSteps as an integer percentage", () => {
    const m = computeDemoFlowProgress({
      activeStepIndex: 0,
      totalSteps: 5,
      readyClips: 2,
      totalClips: 4,
    });
    assert.equal(m.currentStep, 1);
    assert.equal(m.totalSteps, 5);
    assert.equal(m.percent, 20);
    assert.equal(m.readyPercent, 50);
    assert.equal(m.isEmpty, false);
  });

  it("syncs as judges switch to the last step (100%)", () => {
    const m = computeDemoFlowProgress({
      activeStepIndex: 4,
      totalSteps: 5,
      readyClips: 4,
      totalClips: 4,
    });
    assert.equal(m.currentStep, 5);
    assert.equal(m.percent, 100);
    assert.equal(m.readyPercent, 100);
  });

  it("clamps an out-of-range active step index into the valid flow bounds", () => {
    const high = computeDemoFlowProgress({
      activeStepIndex: 99,
      totalSteps: 5,
      readyClips: 0,
      totalClips: 0,
    });
    assert.equal(high.currentStep, 5);
    assert.equal(high.percent, 100);

    const low = computeDemoFlowProgress({
      activeStepIndex: -4,
      totalSteps: 5,
      readyClips: 0,
      totalClips: 0,
    });
    assert.equal(low.currentStep, 1);
    assert.equal(low.percent, 20);
  });

  it("handles an empty flow (0 steps) as 0% and NaN-free", () => {
    const m = computeDemoFlowProgress({
      activeStepIndex: 0,
      totalSteps: 0,
      readyClips: 0,
      totalClips: 0,
    });
    assert.equal(m.currentStep, 0);
    assert.equal(m.percent, 0);
    assert.equal(m.readyPercent, 0);
    assert.equal(m.isEmpty, true);
    assert.ok(Number.isFinite(m.percent));
    assert.ok(Number.isFinite(m.readyPercent));
  });

  it("never lets ready clips exceed the total clip count", () => {
    const m = computeDemoFlowProgress({
      activeStepIndex: 2,
      totalSteps: 5,
      readyClips: 99,
      totalClips: 4,
    });
    assert.equal(m.readyClips, 4);
    assert.equal(m.readyPercent, 100);
  });
});

describe("i18n progress labels are balanced RO/EN and cedilla-free", () => {
  const sharedKeys = [
    "reviewProgressLabel",
    "reviewProgressAriaPrefix",
    "reviewProgressUnit",
    "segApproved",
    "segRecut",
    "segArchived",
    "segPending",
    "reviewProgressEmpty",
    "demoFlowProgressLabel",
    "demoFlowStepWord",
    "demoReadyRatioPrefix",
  ] as const;

  it("defines every new progress key in both RO and EN as a string", () => {
    for (const key of sharedKeys) {
      assert.equal(typeof STUDIO_COPY.ro[key], "string", `RO ${key} not a string`);
      assert.equal(typeof STUDIO_COPY.en[key], "string", `EN ${key} not a string`);
    }
  });

  it("renders Romanian progress copy with zero Turkish cedillas", () => {
    const ro = STUDIO_COPY.ro;
    const rendered = [
      ro.reviewProgressLabel,
      ro.demoFlowProgressLabel,
      ro.segApproved,
      ro.segRecut,
      ro.segArchived,
      ro.segPending,
      ro.reviewProgressEmpty,
      formatCountPercent(3, 8, 38),
      formatReviewProgressAria("ro", 3, 8, 38),
      formatDemoStepValue("ro", 2, 5, 40),
      formatDemoStepAria("ro", 2, 5, 40),
      formatReadyRatio("ro", 2, 4, 50),
    ];
    const asciiTypo = "Urmeaz" + "a:";
    for (const text of rendered) {
      assert.equal(containsTurkishCedilla(text), false, `cedilla in: ${text}`);
      assert.doesNotMatch(text, new RegExp(asciiTypo));
    }
    // Comma-below diacritics are present where expected.
    assert.match(ro.segPending, /ș/);
  });

  it("builds English readouts and aria labels from the same helpers", () => {
    assert.equal(formatCountPercent(5, 10, 50), "5/10 · 50%");
    assert.match(formatReviewProgressAria("en", 5, 10, 50), /of 10/);
    assert.match(formatDemoStepValue("en", 1, 5, 20), /Step 1\/5/);
    assert.match(formatReadyRatio("en", 2, 4, 50), /2\/4 \(50%\)/);
  });
});
