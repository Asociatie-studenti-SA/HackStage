import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  BANNED_SATURATED_RED,
  GENTLE_GLOW_MAX_HZ,
  MAX_PEAK_HZ,
  SAFE_MOSAIC_COLORS,
  SPLIT_MAX_RATIO,
  SPLIT_MIN_RATIO,
  VOTE_COOLDOWN_MS,
  VOTE_QUORUM,
  isBannedSaturatedRed,
} from "../src/stage/catalog.ts";
import {
  clampPeakHz,
  isMosaicPaletteSafe,
  isPeakHzSafe,
  maxHzForMode,
  planLightshowCue,
  resolveClockSync,
  safeMosaicPalette,
  type ClockPing,
} from "../src/stage/lightshow.ts";
import {
  LIVE_SET_ENDED_MESSAGE,
  applyVote,
  evaluateVote,
  hasQuorum,
  isVotingOpen,
  splitBarState,
  splitRatio,
  totalVotes,
} from "../src/stage/sentiment.ts";
import {
  fanReliefBanner,
  needsFanRelief,
  refundReason,
  weatherAt,
  weatherChipLabel,
  type WeatherCache,
} from "../src/stage/weather.ts";

const STAGE_SRC_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "stage");

describe("lightshow PSE clamp", () => {
  it("hard-clamps the peak flash rate to <= 2.5 Hz", () => {
    assert.equal(clampPeakHz(10, "SAFE_MOSAIC"), MAX_PEAK_HZ);
    assert.equal(clampPeakHz(2.5, "SAFE_MOSAIC"), 2.5);
    assert.equal(clampPeakHz(1.8, "SAFE_MOSAIC"), 1.8);
    assert.ok(clampPeakHz(Number.POSITIVE_INFINITY, "TORCH") <= MAX_PEAK_HZ);
  });

  it("applies the stricter <= 0.5 Hz ceiling in Gentle Glow", () => {
    assert.equal(maxHzForMode("GENTLE_GLOW"), GENTLE_GLOW_MAX_HZ);
    assert.equal(clampPeakHz(2.5, "GENTLE_GLOW"), GENTLE_GLOW_MAX_HZ);
    assert.equal(clampPeakHz(0.4, "GENTLE_GLOW"), 0.4);
  });

  it("falls back to the ceiling for non-positive or non-finite requests", () => {
    assert.equal(clampPeakHz(0, "SAFE_MOSAIC"), MAX_PEAK_HZ);
    assert.equal(clampPeakHz(-3, "SAFE_MOSAIC"), MAX_PEAK_HZ);
    assert.equal(clampPeakHz(Number.NaN, "GENTLE_GLOW"), GENTLE_GLOW_MAX_HZ);
  });

  it("isPeakHzSafe rejects values above the mode ceiling", () => {
    assert.equal(isPeakHzSafe(2.5, "SAFE_MOSAIC"), true);
    assert.equal(isPeakHzSafe(2.51, "SAFE_MOSAIC"), false);
    assert.equal(isPeakHzSafe(0.5, "GENTLE_GLOW"), true);
    assert.equal(isPeakHzSafe(0.6, "GENTLE_GLOW"), false);
    assert.equal(isPeakHzSafe(0, "SAFE_MOSAIC"), false);
  });
});

describe("safe mosaic palette", () => {
  it("ships the five spec colors with zero saturated red", () => {
    assert.deepEqual([...SAFE_MOSAIC_COLORS], ["#FF6B6B", "#F59E0B", "#38BDF8", "#A855F7", "#22C55E"]);
    assert.equal(isMosaicPaletteSafe(SAFE_MOSAIC_COLORS), true);
    for (const red of SAFE_MOSAIC_COLORS) assert.equal(isBannedSaturatedRed(red), false);
  });

  it("flags and strips banned saturated red case-insensitively", () => {
    for (const red of BANNED_SATURATED_RED) {
      assert.equal(isBannedSaturatedRed(red), true);
      assert.equal(isBannedSaturatedRed(red.toLowerCase()), true);
    }
    const cleaned = safeMosaicPalette(["#FF0000", "#38BDF8", "#ef4444"]);
    assert.deepEqual(cleaned, ["#38BDF8"]);
    assert.equal(isMosaicPaletteSafe(cleaned), true);
  });

  it("never returns an empty palette", () => {
    assert.deepEqual(safeMosaicPalette(["#FF0000", "#DC2626", "#EF4444"]), [...SAFE_MOSAIC_COLORS]);
    assert.deepEqual(safeMosaicPalette([]), [...SAFE_MOSAIC_COLORS]);
  });
});

describe("clock-offset handshake", () => {
  const pings: ClockPing[] = [
    { clientSentMs: 1000, serverTimeMs: 5040, clientReceivedMs: 1080 },
    { clientSentMs: 2000, serverTimeMs: 6010, clientReceivedMs: 2020 },
    { clientSentMs: 3000, serverTimeMs: 7030, clientReceivedMs: 3060 },
  ];

  it("requires at least 3 pings", () => {
    assert.throws(() => resolveClockSync(pings.slice(0, 2)), RangeError);
  });

  it("picks the lowest round trip and derives the offset at its midpoint", () => {
    const sync = resolveClockSync(pings);
    assert.equal(sync.roundTripMs, 20);
    assert.equal(sync.skewMs, 10);
    assert.equal(sync.offsetMs, 6010 - 2010);
  });

  it("schedules the cue at server_now + 2000ms with a cleaned palette", () => {
    const plan = planLightshowCue({
      mode: "SAFE_MOSAIC",
      peakHz: 9,
      palette: ["#FF0000", "#22C55E"],
      serverNowMs: 1_000_000,
      pings,
    });
    assert.equal(plan.startAtUtcMs, 1_002_000);
    assert.equal(plan.peakHz, MAX_PEAK_HZ);
    assert.deepEqual(plan.palette, ["#22C55E"]);
    assert.equal(plan.clockSkewMs, 10);
  });

  it("aborts when the handshake skew exceeds 50ms", () => {
    const skewed: ClockPing[] = [
      { clientSentMs: 0, serverTimeMs: 100, clientReceivedMs: 200 },
      { clientSentMs: 300, serverTimeMs: 450, clientReceivedMs: 520 },
      { clientSentMs: 600, serverTimeMs: 760, clientReceivedMs: 740 },
    ];
    assert.throws(
      () => planLightshowCue({ mode: "TORCH", peakHz: 2, serverNowMs: 0, pings: skewed }),
      /skew/,
    );
  });
});

describe("numberless split bar", () => {
  it("reaches quorum only at >= 25 votes", () => {
    assert.equal(VOTE_QUORUM, 25);
    assert.equal(hasQuorum({ up: 10, down: 14 }), false);
    assert.equal(hasQuorum({ up: 10, down: 15 }), true);
    assert.equal(totalVotes({ up: 10, down: 15 }), 25);
  });

  it("clamps the notch ratio to 8%..92%", () => {
    assert.equal(splitRatio({ up: 100, down: 0 }), SPLIT_MAX_RATIO);
    assert.equal(splitRatio({ up: 0, down: 100 }), SPLIT_MIN_RATIO);
    assert.equal(splitRatio({ up: 0, down: 0 }), 0.5);
    const even = splitRatio({ up: 30, down: 30 });
    assert.ok(even >= SPLIT_MIN_RATIO && even <= SPLIT_MAX_RATIO);
    assert.equal(even, 0.5);
  });

  it("stays a warm pulse below quorum and shows the bar at quorum", () => {
    assert.equal(splitBarState({ up: 5, down: 5 }, "LIVE", "PUBLIC_BAR").state, "WARM_PULSE");
    assert.equal(splitBarState({ up: 20, down: 10 }, "LIVE", "PUBLIC_BAR").state, "PUBLIC_BAR");
    assert.equal(
      splitBarState({ up: 20, down: 10 }, "LIVE", "PRIVATE_FOH_PULSE").state,
      "PRIVATE_FOH_PULSE",
    );
    assert.equal(splitBarState({ up: 20, down: 10 }, "ENDED", "PUBLIC_BAR").state, "HIDDEN");
  });
});

describe("vote rules", () => {
  it("rejects votes against an ENDED set with HTTP 409 and a shake", () => {
    const decision = evaluateVote({
      status: "ENDED",
      msSinceSetEnded: 10_000,
      nowMs: 1_000,
      hasExistingVote: false,
    });
    assert.equal(decision.ok, false);
    if (!decision.ok) {
      assert.equal(decision.httpStatus, 409);
      assert.equal(decision.code, "LIVE_SET_ENDED");
      assert.equal(decision.message, LIVE_SET_ENDED_MESSAGE);
      assert.equal(decision.shake, true);
    }
  });

  it("allows votes during the post-set grace window", () => {
    assert.equal(isVotingOpen("ENDED", 4_000), true);
    assert.equal(isVotingOpen("ENDED", 5_001), false);
    assert.equal(isVotingOpen("LIVE"), true);
    assert.equal(isVotingOpen("SCHEDULED"), false);
    const graced = evaluateVote({
      status: "ENDED",
      msSinceSetEnded: 3_000,
      nowMs: 1_000,
      hasExistingVote: false,
    });
    assert.equal(graced.ok, true);
  });

  it("enforces the 5s toggle cooldown with HTTP 429", () => {
    assert.equal(VOTE_COOLDOWN_MS, 5000);
    const tooSoon = evaluateVote({
      status: "LIVE",
      lastVoteAtMs: 1_000,
      nowMs: 1_000 + 4_999,
      hasExistingVote: true,
    });
    assert.equal(tooSoon.ok, false);
    if (!tooSoon.ok) {
      assert.equal(tooSoon.httpStatus, 429);
      assert.equal(tooSoon.code, "COOLDOWN_ACTIVE");
    }
    const afterCooldown = evaluateVote({
      status: "LIVE",
      lastVoteAtMs: 1_000,
      nowMs: 1_000 + 5_000,
      hasExistingVote: true,
    });
    assert.equal(afterCooldown.ok, true);
    if (afterCooldown.ok) assert.equal(afterCooldown.action, "TOGGLE");
  });

  it("treats a first vote as an INSERT", () => {
    const first = evaluateVote({ status: "LIVE", nowMs: 0, hasExistingVote: false });
    assert.equal(first.ok, true);
    if (first.ok) assert.equal(first.action, "INSERT");
  });

  it("keeps one vote per holder when toggling sentiment", () => {
    const start = { up: 10, down: 10 };
    assert.deepEqual(applyVote(start, "UP"), { up: 11, down: 10 });
    assert.deepEqual(applyVote(start, "DOWN", "UP"), { up: 9, down: 11 });
    assert.deepEqual(applyVote(start, "UP", "UP"), start);
  });
});

describe("SET ANULAT Fan Relief and weather cache", () => {
  it("opens relief for CANCELED and delays over 90 minutes only", () => {
    assert.equal(needsFanRelief("CANCELED"), true);
    assert.equal(needsFanRelief("DELAYED", 91), true);
    assert.equal(needsFanRelief("DELAYED", 90), false);
    assert.equal(needsFanRelief("LIVE"), false);
    assert.equal(refundReason("CANCELED"), "CANCELED");
    assert.equal(refundReason("DELAYED", 120), "DELAYED_OVER_90M");
    assert.equal(refundReason("DELAYED", 30), null);
  });

  it("builds the Romanian banner model with comma-below diacritics", () => {
    const banner = fanReliefBanner("CANCELED");
    assert.equal(banner.visible, true);
    assert.equal(banner.reason, "CANCELED");
    assert.equal(banner.claimRefundLabel, "Revendică ramburs");
    assert.equal(banner.goToWaterLabel, "Mergi la apă pe Hartă");
    assert.equal(fanReliefBanner("LIVE").visible, false);
  });

  const cache: WeatherCache = {
    source: "OPEN_METEO",
    fetched_at: "2026-07-18T18:00:00Z",
    samples: [
      { time: "2026-07-18T20:00:00Z", temperature_c: 22.4, weather_code: 0, summary: "Clear" },
      { time: "2026-07-18T21:00:00Z", temperature_c: 20.1, weather_code: 1, summary: "Mostly clear" },
      { time: "2026-07-18T22:00:00Z", temperature_c: 18.9, weather_code: 3, summary: "Overcast" },
    ],
  };

  it("maps the cached hour at or before the target onto the hero chip", () => {
    assert.equal(weatherAt(cache, "2026-07-18T21:30:00Z")?.summary, "Mostly clear");
    assert.equal(weatherChipLabel(cache, "2026-07-18T21:30:00Z"), "Mostly clear 20°C");
    assert.equal(weatherChipLabel(cache, "2026-07-18T20:00:00Z"), "Clear 22°C");
  });

  it("returns empty when nothing is cached at or before the target", () => {
    assert.equal(weatherAt(cache, "2026-07-18T19:00:00Z"), null);
    assert.equal(weatherChipLabel(cache, "2026-07-18T19:00:00Z"), "");
  });
});

describe("source hygiene", () => {
  it("formats no numeric percentage anywhere in the stage modules", () => {
    for (const file of ["sentiment.ts", "catalog.ts", "lightshow.ts", "weather.ts", "index.ts"]) {
      const source = readFileSync(join(STAGE_SRC_DIR, file), "utf8");
      const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/[^\n]*/g, "$1");
      assert.equal(/toFixed|toLocaleString/.test(code), false, `${file} must not format numbers for display`);
      assert.equal(/`[^`]*%[^`]*\$\{/.test(code), false, `${file} must not build a percentage string`);
    }
  });
});
