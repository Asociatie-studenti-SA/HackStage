import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ALL_BOARD_IDS,
  CALM_REVIEW_NOTICE,
  CLASAMENT_COPY,
  FIRST_100_CUTOFF_RANK,
  LEADERBOARD_BOARDS,
  MAP_BOARDS,
  MAX_EXACT_IEEE754_METRIC,
  OVERVIEW_CARD_ORDER,
  POLLING_INTERVAL_MINUTES,
  POLLING_INTERVAL_MS,
  RANK_TIME_WINDOWS,
  RANK_WINDOW_META,
  TEN_VIDEO_BOARDS,
  VIDEO_BOARD_IDS,
  classifyPollingSchedule,
  computeLeaderboardScore,
  computeLeaderboardScoreFromIso,
  computeViewerRankSummary,
  estimatePollingReqPerMin,
  evaluateClipAntiFraud,
  evaluateEngagementAnomaly,
  extractMetricFromScore,
  filterVisibleEntriesForViewer,
  getBoardDefinition,
  getBoardsForPlatform,
  getEntryBadges,
  getPodiumBadgeStyle,
  getRedisLeaderboardKey,
  getVideoBoardId,
  isDueForPoll,
  isFirst100CutoffBoundary,
  preservesExactTieBreakerPrecision,
  rankScoredEntries,
  validateCreatorAccountType,
  type ClipAntiFraudInput,
  type LeaderboardEntrySummary,
} from "../src/ranks/index.ts";

const FESTIVAL_OPEN = "2026-07-08T12:00:00.000Z";
const FESTIVAL_CLOSE = "2026-07-12T23:59:59.000Z";

function cleanAntiFraudInput(overrides: Partial<ClipAntiFraudInput> = {}): ClipAntiFraudInput {
  return {
    platform: "tiktok",
    prizeEligible: true,
    hasValidTicket: true,
    ticketBoundExternalAccount: true,
    creatorProEligible: true,
    createdAtIso: "2026-07-10T20:15:00.000Z",
    festivalOpenAtIso: FESTIVAL_OPEN,
    festivalCloseAtIso: FESTIVAL_CLOSE,
    venueAttested: true,
    caption: "Main stage sunset drop! #stagebuddy #beachplease",
    hashtags: ["#stagebuddy", "#beachplease"],
    isSponsored: false,
    hasVideoWatermark: false,
    stagebuddyVideoId: "vid-1",
    tmkPdqfHash: "tmk9f8e7d6c5b4a3",
    pdqThumbnailHash: "pdq1234567890ab",
    pdqThumbnailMismatch: false,
    views: 25_000,
    likes: 2_500,
    zScore: 1.2,
    ...overrides,
  };
}

function sampleEntry(overrides: Partial<LeaderboardEntrySummary> = {}): LeaderboardEntrySummary {
  return {
    id: "entry-1",
    board_id: "tiktok_views",
    platform: "tiktok",
    metric_kind: "views",
    time_window: "today",
    user_id: "user-1",
    creator_handle: "@ioana.dance",
    creator_initials: "IO",
    avatar_color: "brand.orchidStart",
    rank_position: 1,
    rank_delta: 2,
    metric_value: 120_000,
    created_epoch_sec: 1_783_714_500,
    score_ieee754: computeLeaderboardScore(120_000, 1_783_714_500),
    is_sponsored: false,
    is_alcohol_content: false,
    is_age_restricted_18_plus: false,
    is_first_100_verified: false,
    fraud_status: "VERIFIED",
    ...overrides,
  };
}

describe("IEEE-754 53-bit scoring & tie-breaker", () => {
  it("computes the exact metric + (1 - (created_epoch_sec % 1e7) / 1e7) formula", () => {
    const epoch = 1_783_555_200; // mod 1e7 = 3_555_200 -> 1 - 0.35552 = 0.64448
    const score = computeLeaderboardScore(90_000, epoch);
    assert.equal(score, 90_000 + (1 - 3_555_200 / 1e7));
    assert.equal(extractMetricFromScore(score), 90_000);
    assert.equal(extractMetricFromScore(score, epoch), 90_000);
  });

  it("preserves exact integer metrics and 1-second chronological ties up to 10^8", () => {
    assert.equal(preservesExactTieBreakerPrecision(MAX_EXACT_IEEE754_METRIC), true);
    assert.equal(preservesExactTieBreakerPrecision(MAX_EXACT_IEEE754_METRIC + 1), false);

    const tEarlier = 1_783_555_200;
    const tLater = 1_783_555_201;
    const scoreEarlier = computeLeaderboardScore(MAX_EXACT_IEEE754_METRIC, tEarlier);
    const scoreLater = computeLeaderboardScore(MAX_EXACT_IEEE754_METRIC, tLater);
    const scoreEdgeMin = computeLeaderboardScore(MAX_EXACT_IEEE754_METRIC, 10_000_001);
    const scoreEdgeMax = computeLeaderboardScore(MAX_EXACT_IEEE754_METRIC, 19_999_999);

    assert.ok(scoreEarlier > scoreLater, "earlier clip must outrank later clip on tie");
    assert.equal(extractMetricFromScore(scoreEarlier), MAX_EXACT_IEEE754_METRIC);
    assert.equal(extractMetricFromScore(scoreLater), MAX_EXACT_IEEE754_METRIC);
    assert.equal(extractMetricFromScore(scoreEdgeMin), MAX_EXACT_IEEE754_METRIC);
    assert.equal(extractMetricFromScore(scoreEdgeMax), MAX_EXACT_IEEE754_METRIC);

    const higherMetricScore = computeLeaderboardScore(MAX_EXACT_IEEE754_METRIC + 1, tLater);
    assert.ok(higherMetricScore > scoreEdgeMin);
  });

  it("ranks entries deterministically by metric, then earlier timestamp, then id", () => {
    const ranked = rankScoredEntries([
      { id: "c", metric: 50_000, createdEpochSec: 1_783_555_300 },
      { id: "b", metric: 50_000, createdEpochSec: 1_783_555_100 },
      { id: "a", metric: 50_000, createdEpochSec: 1_783_555_100 },
      { id: "top", metric: 50_001, createdEpochSec: 1_783_555_999 },
    ]);
    assert.deepEqual(
      ranked.map((r) => ({ id: r.entry.id, rank: r.rank })),
      [
        { id: "top", rank: 1 },
        { id: "a", rank: 2 },
        { id: "b", rank: 3 },
        { id: "c", rank: 4 },
      ],
    );
  });

  it("supports ISO timestamps and rejects invalid inputs", () => {
    const score = computeLeaderboardScoreFromIso(12_000, "2026-07-09T18:14:00.000Z");
    assert.equal(extractMetricFromScore(score), 12_000);
    assert.throws(() => computeLeaderboardScore(-1, 100), RangeError);
    assert.throws(() => computeLeaderboardScore(10.5, 100), RangeError);
    assert.throws(() => computeLeaderboardScore(10, -5), RangeError);
    assert.throws(() => computeLeaderboardScoreFromIso(10, "not-a-date"), RangeError);
  });
});

describe("Hot / Warm / Cold adaptive polling", () => {
  it("routes Top 500 or < 6h to Hot (10 min), 501-2000 or 6-48h to Warm (30 min), else Cold (4 h)", () => {
    assert.equal(POLLING_INTERVAL_MINUTES.hot, 10);
    assert.equal(POLLING_INTERVAL_MINUTES.warm, 30);
    assert.equal(POLLING_INTERVAL_MINUTES.cold, 240);

    const byRankHot = classifyPollingSchedule({ rank: 500, clipAgeHours: 72 });
    assert.equal(byRankHot.tier, "hot");
    assert.equal(byRankHot.intervalMs, POLLING_INTERVAL_MS.hot);

    const byAgeHot = classifyPollingSchedule({ rank: 3500, clipAgeHours: 5.9 });
    assert.equal(byAgeHot.tier, "hot");

    const byRankWarm = classifyPollingSchedule({ rank: 501, clipAgeHours: 72 });
    assert.equal(byRankWarm.tier, "warm");

    const byAgeWarm = classifyPollingSchedule({ rank: null, clipAgeHours: 48 });
    assert.equal(byAgeWarm.tier, "warm");

    const cold = classifyPollingSchedule({ rank: 2001, clipAgeHours: 48.1, lastSyncedAtMs: 1_000_000 });
    assert.equal(cold.tier, "cold");
    assert.equal(cold.intervalMinutes, 240);
    assert.equal(cold.nextPollAtMs, 1_000_000 + POLLING_INTERVAL_MS.cold);
    assert.equal(isDueForPoll(cold, 1_000_000 + POLLING_INTERVAL_MS.cold - 1), false);
    assert.equal(isDueForPoll(cold, 1_000_000 + POLLING_INTERVAL_MS.cold), true);
  });

  it("pauses dormant 0-impression accounts and estimates batched polling RPM", () => {
    const paused = classifyPollingSchedule({
      rank: 2500,
      clipAgeHours: 60,
      isDormantZeroImpressions: true,
      lastSyncedAtMs: 1_000_000,
    });
    assert.equal(paused.paused, true);
    assert.equal(paused.pauseReason, "dormant_zero_impressions");
    assert.equal(paused.nextPollAtMs, null);
    assert.equal(isDueForPoll(paused, Date.now()), false);

    // 500 hot + 1500 warm + 3000 cold creators in 20-ID batches -> ~4.8 req/min
    const rpm = estimatePollingReqPerMin({ hotClips: 500, warmClips: 1500, coldClips: 3000, batchSize: 20 });
    assert.ok(rpm > 4 && rpm < 6);
  });
});

describe("10-board + Map Exploration model, Redis keys, and account boundaries", () => {
  it("defines 10 video boards (5 platforms x 2 metrics) plus Map Exploration and Primii 100", () => {
    assert.equal(VIDEO_BOARD_IDS.length, 10);
    assert.equal(TEN_VIDEO_BOARDS.length, 10);
    assert.equal(MAP_BOARDS.length, 2);
    assert.equal(ALL_BOARD_IDS.length, 12);
    assert.equal(LEADERBOARD_BOARDS.length, 12);
    assert.deepEqual(RANK_TIME_WINDOWS, ["today", "week", "all"]);
    assert.equal(RANK_WINDOW_META.today.label.ro, "Azi");
    assert.equal(RANK_WINDOW_META.today.resetHint?.ro, "Reset 05:00");
    assert.equal(RANK_WINDOW_META.week.label.ro, "Săptămâna");
    assert.equal(RANK_WINDOW_META.all.label.ro, "Total");
    assert.deepEqual(OVERVIEW_CARD_ORDER, ["instagram", "tiktok", "youtube", "inapp", "facebook", "map"]);
    assert.equal(getVideoBoardId("instagram", "likes"), "instagram_likes");
    assert.equal(getBoardsForPlatform("map").length, 2);
    assert.equal(getBoardDefinition("tiktok_views").metricLabel.ro, "Vizualizări");
  });

  it("formats canonical Redis ZSET keys for every board and window", () => {
    assert.equal(getRedisLeaderboardKey("inapp_views", "today"), "lb:video:inapp:views:today");
    assert.equal(getRedisLeaderboardKey("tiktok_likes", "week"), "lb:video:tiktok:likes:week");
    assert.equal(getRedisLeaderboardKey("youtube_views", "all"), "lb:video:youtube:views:all");
    assert.equal(getRedisLeaderboardKey("map_exploration", "today"), "lb:map:exploration:today");
    assert.equal(getRedisLeaderboardKey("map_first100", "all"), "lb:map:first100");
  });

  it("enforces IG Creator Pro/Business and Facebook Pages-only account boundaries", () => {
    assert.equal(validateCreatorAccountType("instagram", "personal").eligible, false);
    assert.equal(validateCreatorAccountType("instagram", "personal").requiresGuidedProSwitch, true);
    assert.equal(validateCreatorAccountType("instagram", "creator_pro").eligible, true);
    assert.equal(validateCreatorAccountType("instagram", "business").eligible, true);

    assert.equal(validateCreatorAccountType("facebook", "personal").eligible, false);
    assert.equal(validateCreatorAccountType("facebook", "professional_mode").eligible, false);
    assert.equal(validateCreatorAccountType("facebook", "page").eligible, true);

    assert.equal(validateCreatorAccountType("tiktok", "personal").eligible, true);
    assert.equal(validateCreatorAccountType("youtube", "channel").eligible, true);
  });
});

describe("Badges, WCAG dark ink, <18 RLS mirror, and sticky footer", () => {
  it("pairs Gold/Silver/Bronze medals strictly with #111827 dark ink", () => {
    const gold = getPodiumBadgeStyle(1);
    const silver = getPodiumBadgeStyle(2);
    const bronze = getPodiumBadgeStyle(3);
    assert.deepEqual(gold, { medal: "gold", backgroundColor: "#F5C542", inkColor: "#111827" });
    assert.deepEqual(silver, { medal: "silver", backgroundColor: "#A8B0BC", inkColor: "#111827" });
    assert.deepEqual(bronze, { medal: "bronze", backgroundColor: "#CD853F", inkColor: "#111827" });
    assert.equal(getPodiumBadgeStyle(4), null);
  });

  it("emits #publicitate, 18+, Primii 100, and calm QUARANTINED_REVIEW badges", () => {
    const badges = getEntryBadges(
      sampleEntry({
        board_id: "map_first100",
        rank_position: 42,
        is_sponsored: true,
        is_alcohol_content: true,
        is_age_restricted_18_plus: true,
        is_first_100_verified: true,
        fraud_status: "QUARANTINED_REVIEW",
      }),
    );
    assert.deepEqual(
      badges.map((b) => b.kind),
      ["publicitate", "age_18_plus", "first100", "quarantined_review"],
    );
    assert.equal(badges[0]?.surfaceColor, "#FCD34D");
    assert.equal(badges[0]?.inkColor, "#111827");
    assert.equal(badges[0]?.label.ro, "#publicitate");
    assert.equal(badges[2]?.surfaceColor, "#38BDF8");
    assert.equal(badges[3]?.label.ro, "Verificare automată în curs");
  });

  it("hides alcohol/18+ entries for <18 viewers and keeps QUARANTINED_REVIEW only for owner/staff", () => {
    const rows = [
      sampleEntry({ id: "clean", user_id: "u1" }),
      sampleEntry({ id: "alcohol", user_id: "u2", is_alcohol_content: true, is_age_restricted_18_plus: true }),
      sampleEntry({ id: "quarantined-own", user_id: "u-minor", fraud_status: "QUARANTINED_REVIEW" }),
      sampleEntry({ id: "quarantined-other", user_id: "u3", fraud_status: "QUARANTINED_REVIEW" }),
      sampleEntry({ id: "rejected", user_id: "u-minor", fraud_status: "REJECTED" }),
    ];

    const minorVisible = filterVisibleEntriesForViewer(rows, { userId: "u-minor", isAdult18Plus: false });
    assert.deepEqual(
      minorVisible.map((r) => r.id),
      ["clean", "quarantined-own"],
    );

    const adultVisible = filterVisibleEntriesForViewer(rows, { userId: "u-adult", isAdult18Plus: true });
    assert.deepEqual(
      adultVisible.map((r) => r.id),
      ["clean", "alcohol"],
    );

    const staffVisible = filterVisibleEntriesForViewer(rows, { userId: "u-staff", isAdult18Plus: false, isStaff: true });
    assert.equal(staffVisible.length, 5);
  });

  it("computes non-punitive sticky Locul tău footer and #100 divider boundary", () => {
    const summary = computeViewerRankSummary(412, 2400);
    assert.equal(summary.topPercentile, 18);
    assert.equal(summary.formatted, "Locul tău · #412 · Top 18%");
    assert.equal(computeViewerRankSummary(412, 2400, "en").formatted, "Your rank · #412 · Top 18%");

    const mapRows = [
      sampleEntry({ board_id: "map_first100", rank_position: FIRST_100_CUTOFF_RANK }),
      sampleEntry({ id: "e101", board_id: "map_first100", rank_position: FIRST_100_CUTOFF_RANK + 1 }),
    ];
    assert.equal(isFirst100CutoffBoundary(mapRows, 0), true);
    assert.equal(isFirst100CutoffBoundary(mapRows, 1), false);
    assert.equal(CLASAMENT_COPY.first100Divider.ro, "PRIMII 100 VERIFICAȚI — #100");
  });
});

describe("5-layer anti-fraud pipeline", () => {
  it("passes clean festival clips with VERIFIED status and zero notice", () => {
    const result = evaluateClipAntiFraud(cleanAntiFraudInput());
    assert.equal(result.status, "VERIFIED");
    assert.equal(result.passed, true);
    assert.deepEqual(result.failedLayers, []);
    assert.equal(result.calmNotice, null);
  });

  it("catches Layer 1-4 violations and routes calmly to QUARANTINED_REVIEW", () => {
    const missingTicket = evaluateClipAntiFraud(cleanAntiFraudInput({ hasValidTicket: false }));
    assert.equal(missingTicket.status, "QUARANTINED_REVIEW");
    assert.deepEqual(missingTicket.failedLayers, ["ticket_ownership"]);

    const outsideWindow = evaluateClipAntiFraud(
      cleanAntiFraudInput({ createdAtIso: "2026-07-16T01:00:00.000Z" }), // > close + 72h
    );
    assert.equal(outsideWindow.status, "QUARANTINED_REVIEW");
    assert.deepEqual(outsideWindow.failedLayers, ["festival_window"]);

    const withinGrace = evaluateClipAntiFraud(
      cleanAntiFraudInput({ createdAtIso: "2026-07-15T23:00:00.000Z" }), // within +72h
    );
    assert.equal(withinGrace.status, "VERIFIED");

    const missingDisclosure = evaluateClipAntiFraud(
      cleanAntiFraudInput({ isSponsored: true, caption: "Drink #stagebuddy", hashtags: ["#stagebuddy"] }),
    );
    assert.equal(missingDisclosure.status, "QUARANTINED_REVIEW");
    assert.ok(missingDisclosure.reasons.includes("missing_sponsored_disclosure"));

    const missingLineage = evaluateClipAntiFraud(
      cleanAntiFraudInput({ platform: "instagram", tmkPdqfHash: null }),
    );
    assert.equal(missingLineage.status, "QUARANTINED_REVIEW");
    assert.deepEqual(missingLineage.failedLayers, ["export_lineage"]);
  });

  it("routes >35% ratio or <0.1% (>50k) view spikes to QUARANTINED_REVIEW without shaming", () => {
    const highRatio = evaluateClipAntiFraud(cleanAntiFraudInput({ views: 10_000, likes: 3_501 }));
    assert.equal(highRatio.status, "QUARANTINED_REVIEW");
    assert.deepEqual(highRatio.failedLayers, ["anomaly_check"]);
    assert.ok(highRatio.reasons.includes("likes_ratio_above_35pct"));
    assert.deepEqual(highRatio.calmNotice, CALM_REVIEW_NOTICE);
    assert.doesNotMatch(`${highRatio.calmNotice?.ro} ${highRatio.calmNotice?.en}`, /fraud|fake|bot|ban|cheat/i);

    const exact35 = evaluateEngagementAnomaly({ views: 10_000, likes: 3_500 });
    assert.equal(exact35.status, "VERIFIED");

    const lowRatioSpike = evaluateClipAntiFraud(cleanAntiFraudInput({ views: 60_000, likes: 40 }));
    assert.equal(lowRatioSpike.status, "QUARANTINED_REVIEW");
    assert.ok(lowRatioSpike.reasons.includes("views_spike_low_engagement"));
    assert.deepEqual(lowRatioSpike.calmNotice, CALM_REVIEW_NOTICE);

    const under50kCutoff = evaluateEngagementAnomaly({ views: 50_000, likes: 40 });
    assert.equal(under50kCutoff.status, "VERIFIED");

    const exactOnePromille = evaluateEngagementAnomaly({ views: 100_000, likes: 100 });
    assert.equal(exactOnePromille.status, "VERIFIED");

    const zSpike = evaluateEngagementAnomaly({ views: 10_000, likes: 500, zScore: 4.1 });
    assert.equal(zSpike.status, "QUARANTINED_REVIEW");
    assert.ok(zSpike.reasons.includes("z_score_spike"));
  });
});
