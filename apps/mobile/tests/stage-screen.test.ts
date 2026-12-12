import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { ENABLED_TIERS } from "../../../packages/shared/src/index.ts";
import { getStageCopy, STAGE_COPY, BELL_LEAD_MINUTES } from "../src/features/stage/i18n.ts";
import {
  SENTIMENT_QUORUM,
  SENTIMENT_MIN_FILL,
  SENTIMENT_MAX_FILL,
  SENTIMENT_NOTCH_WIDTH,
  SENTIMENT_TOGGLE_COOLDOWN_MS,
  applyVoteToggle,
  buildSentimentBarModel,
  evaluateVoteAttempt,
  isVotingOpen
} from "../src/features/stage/sentiment.ts";
import {
  BrightnessGuard,
  GENTLE_GLOW_MAX_HZ,
  MAX_FLASH_HZ,
  SAFE_MOSAIC_ORDER,
  clampFlashHz,
  prepareLightshowCue,
  resolveClockOffset,
  resolveLightshowMode
} from "../src/features/stage/lightshow.ts";
import {
  buildFanReliefBanner,
  mapForecastToWeather,
  RELIEF_DELAY_THRESHOLD_MIN
} from "../src/features/stage/weather.ts";
import {
  colorWithAlpha,
  resolveMosaicPalette,
  resolveStageInks,
  getStageTokens
} from "../src/features/stage/tokensAdapter.ts";
import { StageSandboxStore } from "../src/features/stage/sandboxApi.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STAGE_FEATURE_DIR = path.resolve(__dirname, "../src/features/stage");
const STAGE_SCREEN = path.resolve(__dirname, "../app/(tabs)/stage.tsx");
const HASH = String.fromCharCode(35);
const PERCENT = String.fromCharCode(37);
/** The diacritic-less typo, assembled so it never appears verbatim in source. */
const URMEAZA_TYPO = `Urmeaz${"a"}:`;
/** The deprecated video package name, assembled to avoid a literal mention. */
const DEPRECATED_VIDEO_PKG = `expo-${"av"}`;

function collectStageSourceFiles(): string[] {
  const results: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name)) results.push(full);
    }
  };
  walk(STAGE_FEATURE_DIR);
  if (fs.existsSync(STAGE_SCREEN)) results.push(STAGE_SCREEN);
  return results;
}

test("stage screen and feature modules exist", () => {
  assert.ok(fs.existsSync(STAGE_SCREEN), "app/(tabs)/stage.tsx must exist");
  assert.ok(fs.existsSync(STAGE_FEATURE_DIR), "src/features/stage must exist");
});

test("ENABLED_TIERS stays [1] — S18 never flips the tier gate", () => {
  assert.deepEqual([...ENABLED_TIERS], [1]);
});

test("Romanian lineup heading is exactly 'Urmează:' with comma-below diacritics", () => {
  assert.equal(STAGE_COPY.ro.upNext, "Urmeaz\u0103:");
  assert.equal(getStageCopy("ro").upNext, "Urmeaz\u0103:");
  assert.notEqual(getStageCopy("ro").upNext, URMEAZA_TYPO);
  assert.equal(BELL_LEAD_MINUTES, 15);
});

test("no source file contains cedillas, the diacritic-less typo, deprecated video, or className", () => {
  const cedillas = /[\u015E\u015F\u0162\u0163]/;
  for (const file of collectStageSourceFiles()) {
    const text = fs.readFileSync(file, "utf8");
    assert.ok(!cedillas.test(text), `${file} must not contain Turkish cedillas`);
    assert.ok(!text.includes(URMEAZA_TYPO), `${file} must not contain the diacritic-less typo`);
    assert.ok(!text.includes(DEPRECATED_VIDEO_PKG), `${file} must not reference the deprecated video pkg`);
    assert.ok(!/\bclassName\s*=/.test(text), `${file} must not use className=`);
  }
});

test("no stage source file hardcodes a raw hex colour literal", () => {
  const rawHex = /(?<![\w&])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?!\w)/i;
  for (const file of collectStageSourceFiles()) {
    const text = fs.readFileSync(file, "utf8");
    assert.ok(!rawHex.test(text), `${file} must read colours from packages/shared tokens`);
  }
});

test("split sentiment bar surfaces zero numbers or percent in its model", () => {
  const store = new StageSandboxStore();
  const model = buildSentimentBarModel(store.getSentiment());
  const serialized = JSON.stringify(model);
  assert.ok(!serialized.includes(PERCENT), "model must not carry a % literal");
  // The positive fraction is a clamped 0..1 ratio, never a rendered count.
  assert.ok(model.positiveFraction >= SENTIMENT_MIN_FILL);
  assert.ok(model.positiveFraction <= SENTIMENT_MAX_FILL);
  assert.equal(SENTIMENT_NOTCH_WIDTH, 2);
});

test("sentiment bar hides behind a warm pulse below quorum", () => {
  const belowQuorum = buildSentimentBarModel({
    upvotes: 10,
    downvotes: 5,
    viewerVote: null,
    status: "LIVE",
    visibility: "PUBLIC_BAR",
    ticketLinked: true
  });
  assert.equal(belowQuorum.phase, "PRE_QUORUM");
  assert.ok(belowQuorum.totalVotes < SENTIMENT_QUORUM);

  const atQuorum = buildSentimentBarModel({
    upvotes: 20,
    downvotes: 6,
    viewerVote: null,
    status: "LIVE",
    visibility: "PUBLIC_BAR",
    ticketLinked: true
  });
  assert.equal(atQuorum.phase, "PUBLIC_BAR");
});

test("fill fraction is clamped into the 8%..92% band even for a landslide", () => {
  const landslide = buildSentimentBarModel({
    upvotes: 500,
    downvotes: 1,
    viewerVote: null,
    status: "LIVE",
    visibility: "PUBLIC_BAR",
    ticketLinked: true
  });
  assert.equal(landslide.positiveFraction, SENTIMENT_MAX_FILL);

  const wipeout = buildSentimentBarModel({
    upvotes: 1,
    downvotes: 500,
    viewerVote: null,
    status: "LIVE",
    visibility: "PUBLIC_BAR",
    ticketLinked: true
  });
  assert.equal(wipeout.positiveFraction, SENTIMENT_MIN_FILL);
});

test("private FOH mode reports a hype phase, not a public split", () => {
  const model = buildSentimentBarModel({
    upvotes: 40,
    downvotes: 3,
    viewerVote: null,
    status: "LIVE",
    visibility: "PRIVATE_FOH_PULSE",
    ticketLinked: true
  });
  assert.equal(model.phase, "PRIVATE_FOH_PULSE");
});

test("voting requires a linked ticket, stays open while LIVE, and rejects ENDED with 409", () => {
  assert.equal(isVotingOpen("LIVE"), true);
  assert.equal(isVotingOpen("ENDED", 1000), true, "short grace keeps a late vote");
  assert.equal(isVotingOpen("ENDED", 60000), false);

  const unlinked = evaluateVoteAttempt({
    ticketLinked: false,
    status: "LIVE",
    msSinceStatusChange: 0,
    msSinceLastVote: Number.POSITIVE_INFINITY
  });
  assert.deepEqual(unlinked, { ok: false, reason: "NOT_LINKED" });

  const ended = evaluateVoteAttempt({
    ticketLinked: true,
    status: "ENDED",
    msSinceStatusChange: 60000,
    msSinceLastVote: Number.POSITIVE_INFINITY
  });
  assert.equal(ended.ok, false);
  if (!ended.ok && ended.reason === "SET_ENDED") {
    assert.equal(ended.httpStatus, 409);
  } else {
    assert.fail("ended set must reject with SET_ENDED 409");
  }
});

test("re-toggling a vote is rate limited by the 5s cooldown", () => {
  const cooled = evaluateVoteAttempt({
    ticketLinked: true,
    status: "LIVE",
    msSinceStatusChange: 0,
    msSinceLastVote: 1000
  });
  assert.equal(cooled.ok, false);
  if (!cooled.ok && cooled.reason === "COOLDOWN") {
    assert.equal(cooled.retryAfterMs, SENTIMENT_TOGGLE_COOLDOWN_MS - 1000);
  } else {
    assert.fail("fast re-toggle must hit the cooldown");
  }
});

test("one vote per artist — a toggle flips choice and un-votes on repeat", () => {
  const base = {
    upvotes: 30,
    downvotes: 10,
    viewerVote: null as "up" | "down" | null,
    status: "LIVE" as const,
    visibility: "PUBLIC_BAR" as const,
    ticketLinked: true
  };
  const up = applyVoteToggle(base, "up");
  assert.equal(up.upvotes, 31);
  assert.equal(up.viewerVote, "up");

  const switched = applyVoteToggle(up, "down");
  assert.equal(switched.upvotes, 30);
  assert.equal(switched.downvotes, 11);
  assert.equal(switched.viewerVote, "down");

  const cleared = applyVoteToggle(switched, "down");
  assert.equal(cleared.downvotes, 10);
  assert.equal(cleared.viewerVote, null);
});

test("lightshow clamps frequency to <=2.5 Hz and <=0.5 Hz in Gentle Glow", () => {
  assert.equal(clampFlashHz(8, false), MAX_FLASH_HZ);
  assert.equal(clampFlashHz(2, false), 2);
  assert.equal(clampFlashHz(8, true), GENTLE_GLOW_MAX_HZ);
  assert.equal(clampFlashHz(0.3, true), 0.3);
  assert.equal(clampFlashHz(-1, false), 0);
});

test("safe mosaic palette contains exactly the five non-red swatches from tokens", () => {
  assert.deepEqual([...SAFE_MOSAIC_ORDER], ["coral", "amber", "cyan", "violet", "emerald"]);
  const palette = resolveMosaicPalette("light_plum");
  for (const swatch of SAFE_MOSAIC_ORDER) {
    assert.match(palette[swatch], /^#[0-9A-Fa-f]{6}$/);
  }
  const bannedReds = new Set(["#FF0000", "#DC2626", "#EF4444"]);
  for (const value of Object.values(palette)) {
    assert.ok(!bannedReds.has(value.toUpperCase()), `mosaic must not emit saturated red ${value}`);
  }
});

test("torch yields to active recording, thermal throttle, and Gentle Glow", () => {
  const base = { cameraBusy: false, torchSupported: true, thermalThrottled: false, gentleGlow: false };
  assert.equal(resolveLightshowMode(base), "TORCH");
  assert.equal(resolveLightshowMode({ ...base, cameraBusy: true }), "SAFE_MOSAIC");
  assert.equal(resolveLightshowMode({ ...base, thermalThrottled: true }), "SAFE_MOSAIC");
  assert.equal(resolveLightshowMode({ ...base, gentleGlow: true }), "SAFE_MOSAIC");
  assert.equal(resolveLightshowMode({ ...base, torchSupported: false }), "SAFE_MOSAIC");
});

test("clock handshake trusts the lowest-RTT offset and flags skew budget", () => {
  const offset = resolveClockOffset([
    { rttMs: 120, offsetMs: 40 },
    { rttMs: 30, offsetMs: 12 },
    { rttMs: 80, offsetMs: 25 }
  ]);
  assert.equal(offset, 12);

  const prepared = prepareLightshowCue(
    { scriptId: "ls-1", startAtUtcMs: 10000, requestedHz: 6, gentleGlow: false },
    { cameraBusy: false, torchSupported: true, thermalThrottled: false, gentleGlow: false },
    offset
  );
  assert.equal(prepared.effectiveHz, MAX_FLASH_HZ);
  assert.equal(prepared.localStartAtMs, 10000 - offset);
  assert.equal(prepared.withinSkewBudget, true);
  assert.equal(prepared.mode, "TORCH");
});

test("brightness guard caches a float on entry and restores it exactly on exit", async () => {
  let current = 0.37;
  const guard = new BrightnessGuard({
    getBrightness: async () => current,
    setBrightness: async (value) => {
      current = value;
    }
  });
  await guard.enter(1);
  assert.equal(current, 1);
  assert.equal(guard.cachedBrightness, 0.37);
  await guard.exit();
  assert.equal(current, 0.37);
  assert.equal(guard.cachedBrightness, null);
});

test("SET ANULAT banner surfaces refund + water CTAs and hides otherwise", () => {
  const canceled = buildFanReliefBanner({ status: "CANCELED", delayMinutes: 0 });
  assert.equal(canceled.visible, true);
  assert.equal(canceled.reason, "CANCELED");
  assert.deepEqual(
    canceled.ctas.map((cta) => cta.kind),
    ["refund", "water"]
  );

  const shortDelay = buildFanReliefBanner({ status: "DELAYED", delayMinutes: 30 });
  assert.equal(shortDelay.visible, false);

  const longDelay = buildFanReliefBanner({
    status: "DELAYED",
    delayMinutes: RELIEF_DELAY_THRESHOLD_MIN + 5
  });
  assert.equal(longDelay.visible, true);
  assert.equal(longDelay.reason, "DELAYED");

  const live = buildFanReliefBanner({ status: "LIVE", delayMinutes: 0 });
  assert.equal(live.visible, false);
});

test("Costinești weather maps onto an artist card and flags cache staleness", () => {
  const fresh = mapForecastToWeather(
    { conditionCode: "clear", temperatureC: 20.4, fetchedAtMs: 1000 },
    1000 + 60000
  );
  assert.equal(fresh.conditionRo, "Senin");
  assert.equal(fresh.conditionEn, "Clear");
  assert.equal(fresh.temperatureC, 20);
  assert.equal(fresh.fromCache, false);

  const stale = mapForecastToWeather(
    { conditionCode: "storm", temperatureC: 18, fetchedAtMs: 0 },
    60 * 60 * 1000
  );
  assert.equal(stale.conditionRo, "Furtună");
  assert.equal(stale.fromCache, true);
});

test("stage tokens stay within theme space and inks derive the 2px white notch", () => {
  const tokens = getStageTokens("light_plum");
  assert.equal(tokens.brand.plum, `${HASH}4A2552`);
  assert.equal(tokens.brand.navy, `${HASH}252A4A`);
  assert.equal(tokens.status.positive, `${HASH}22C55E`);
  assert.equal(tokens.status.negative, `${HASH}EF4444`);

  const inks = resolveStageInks("light_plum", tokens);
  assert.equal(inks.notch, `${HASH}FFFFFF`);
  assert.equal(colorWithAlpha(`${HASH}FFFFFF`, 0.22), "rgba(255,255,255,0.22)");
});

test("sandbox store pre-seeds the LIVE showcase artist past quorum", () => {
  const store = new StageSandboxStore();
  const set = store.getLiveSet();
  assert.equal(set.artist.name, "ALBERT NBN");
  assert.equal(set.status, "LIVE");
  assert.equal(set.requiredTier, 3);
  assert.equal(set.chips.length, 4);

  const model = buildSentimentBarModel(store.getSentiment());
  assert.equal(model.phase, "PUBLIC_BAR");

  const cameras = store.getCameras();
  assert.equal(cameras.length, 2);
  assert.deepEqual(cameras.map((c) => c.kind), ["stage", "public"]);

  const lineup = store.getLineup();
  assert.equal(lineup[0].artistName, "ALEX VELEA");
  assert.ok(store.getTopTracks().length >= 3);
});

test("sandbox vote casting respects the ticket and cooldown guards", () => {
  const store = new StageSandboxStore();
  const accepted = store.castVote("up");
  assert.equal(accepted.ok, true);
  assert.equal(store.getSentiment().viewerVote, "up");

  const tooSoon = store.castVote("down", 1000);
  assert.equal(tooSoon.ok, false);

  const bell = store.toggleLineupBell("set-velea");
  assert.equal(bell?.bellArmed, true);
});
