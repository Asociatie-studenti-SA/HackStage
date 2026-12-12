import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  ENABLED_TIERS,
  getRouteGuardRedirect,
  notificationSchema,
  THEMES,
} from "../../../packages/shared/src/index.ts";
import {
  formatCompactMetric,
  formatExactRankTag,
  formatRankNumber,
  formatResetCountdown,
  RANKS_COPY,
} from "../src/features/ranks/i18n.ts";
import {
  getDefaultBoardForOverviewPlatform,
  RanksSandboxStore,
} from "../src/features/ranks/sandboxApi.ts";
import {
  buildDrillDownFlashListItems,
  buildTopThreeMilestoneNotification,
  classifyAnomalyStatus,
  classifyPollingTier,
  computeLeaderboardScore,
  computeViewerRankSummary,
  filterEntriesForViewer,
  getPublicitateBadgeText,
} from "../src/features/ranks/scoring.ts";
import {
  computeContrastRatio,
  getRanksBottomClearance,
  getRanksSemanticPalette,
  getStickyFooterBottomOffset,
  RANKS_GEOMETRY,
} from "../src/features/ranks/themeAdapter.ts";
import {
  ALL_BOARD_IDS,
  OVERVIEW_PLATFORM_IDS,
  TIME_WINDOWS,
  VIDEO_BOARD_METRICS,
  VIDEO_BOARD_PLATFORMS,
  type TicketViewerClaims,
} from "../src/features/ranks/types.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MOBILE_ROOT = path.resolve(__dirname, "..");
const HASH = String.fromCharCode(35);

function collectFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx|js|jsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

test("ENABLED_TIERS unlocks [1..6] and /ranks route guard redirects until Tier 4 unlocks", () => {
  assert.deepEqual([...ENABLED_TIERS], [1, 2, 3, 4, 5, 6]);
  assert.equal(getRouteGuardRedirect("/ranks", [1]), "/");
  assert.equal(getRouteGuardRedirect("/(tabs)/ranks", [1, 2, 3]), "/");
  assert.equal(getRouteGuardRedirect("/ranks", [1, 2, 3, 4]), null);
});

test("Gold/Silver/Bronze medals strictly use dark #111827 ink with >=4.5:1 WCAG contrast across all 3 themes", () => {
  const expectedDarkInk = THEMES.light_plum.text.primary;
  assert.equal(expectedDarkInk, `${HASH}111827`);

  for (const mode of ["light_plum", "night_oled", "sunlight_hbm"] as const) {
    const palette = getRanksSemanticPalette(mode);
    assert.equal(palette.medalInk, expectedDarkInk);

    const goldContrast = computeContrastRatio(palette.medalInk, palette.medalGoldBg);
    const silverContrast = computeContrastRatio(palette.medalInk, palette.medalSilverBg);
    const bronzeContrast = computeContrastRatio(palette.medalInk, palette.medalBronzeBg);

    assert.ok(goldContrast >= 4.5, `${mode} gold contrast ${goldContrast} < 4.5`);
    assert.ok(silverContrast >= 4.5, `${mode} silver contrast ${silverContrast} < 4.5`);
    assert.ok(bronzeContrast >= 4.5, `${mode} bronze contrast ${bronzeContrast} < 4.5`);

    const adultBadgeContrast = computeContrastRatio(palette.adultBadgeInk, palette.adultBadgeBg);
    assert.ok(adultBadgeContrast >= 4.5, `${mode} 18+ badge contrast ${adultBadgeContrast} < 4.5`);

    for (const [plat, badge] of Object.entries(palette.platformBadges)) {
      const ratio = computeContrastRatio(badge.ink, badge.bg);
      assert.ok(ratio >= 4.5, `${mode} platform ${plat} badge contrast ${ratio} < 4.5`);
    }
  }

  const lightPalette = getRanksSemanticPalette("light_plum");
  assert.ok(computeContrastRatio(lightPalette.publicitateInk, lightPalette.publicitateBg) >= 4.5);
  assert.ok(computeContrastRatio(lightPalette.first100Ink, lightPalette.first100Bg) >= 4.5);
  assert.equal(lightPalette.tokens.brand.plum, `${HASH}4A2552`);
});

test("Page 3 Overview exposes Azi | Săptămâna | Total and all 6 #4A2552 Top-3 platform cards", async () => {
  assert.deepEqual([...TIME_WINDOWS], ["today", "week", "all"]);
  assert.equal(RANKS_COPY.ro.windows.today, "Azi");
  assert.equal(RANKS_COPY.ro.windows.week, "Săptămâna");
  assert.equal(RANKS_COPY.ro.windows.all, "Total");
  assert.equal(RANKS_COPY.ro.title, "Clasament");
  assert.equal(RANKS_COPY.ro.subtitle, "Cei mai vizualizați creatori de la festival");

  const store = new RanksSandboxStore();
  const todayOverview = await store.fetchOverview("today", null);
  const weekOverview = await store.fetchOverview("week", null);
  const totalOverview = await store.fetchOverview("all", null);

  assert.deepEqual(
    todayOverview.cards.map((c) => c.platform_id),
    [...OVERVIEW_PLATFORM_IDS],
  );
  assert.deepEqual(
    todayOverview.cards.map((c) => c.title_i18n.ro),
    ["Instagram", "TikTok", "YouTube", "StageBuddy", "Facebook", "Exploratori Hartă"],
  );

  for (const card of todayOverview.cards) {
    assert.equal(card.top_three.length, 3);
    assert.deepEqual(
      card.top_three.map((e) => e.rank),
      [1, 2, 3],
    );
    assert.equal(card.default_board_id, getDefaultBoardForOverviewPlatform(card.platform_id));
  }

  const igTodayTop = todayOverview.cards[0].top_three[0].metric_value;
  const igWeekTop = weekOverview.cards[0].top_three[0].metric_value;
  const igTotalTop = totalOverview.cards[0].top_three[0].metric_value;
  assert.ok(igTodayTop < igWeekTop && igWeekTop < igTotalTop);
});

test("10-Board Drill-Down covers all 5x2 video boards + Map Explorer with #100 divider and 72pt footer clearance", async () => {
  assert.equal(VIDEO_BOARD_PLATFORMS.length * VIDEO_BOARD_METRICS.length, 10);
  assert.equal(ALL_BOARD_IDS.length, 12);

  // Exact 9:16 27x48 thumbnail geometry & 72pt sticky footer clearance
  assert.equal(RANKS_GEOMETRY.thumbWidth, 27);
  assert.equal(RANKS_GEOMETRY.thumbHeight, 48);
  assert.equal(RANKS_GEOMETRY.thumbWidth * 16, RANKS_GEOMETRY.thumbHeight * 9);
  assert.ok(RANKS_GEOMETRY.stickyFooterListClearance >= 72);
  assert.ok(getRanksBottomClearance([1], 0, true) >= 72);
  assert.ok(
    getRanksBottomClearance([1, 2, 3, 4], 16, true) >
      getStickyFooterBottomOffset([1, 2, 3, 4], 16),
  );

  const store = new RanksSandboxStore();
  const adultClaims: TicketViewerClaims = {
    ticket_id: "tkt_adult",
    is_adult_18_plus: true,
    age_tier: "18_PLUS_VERIFIED",
  };

  for (const boardId of ALL_BOARD_IDS) {
    const snap = await store.fetchBoard({
      boardId,
      window: "today",
      viewerClaims: adultClaims,
      viewerUserId: "usr_guest",
      viewerHandle: "@guest",
    });
    assert.ok(snap.entries.length >= 5, `${boardId} should return seeded rows`);
    const listItems = buildDrillDownFlashListItems(snap.entries, boardId);
    assert.equal(listItems[0].kind, "podium");
    assert.equal(listItems[0].kind === "podium" ? listItems[0].entries.length : 0, 3);

    if (boardId === "map_exploration") {
      const dividerIndex = listItems.findIndex((item) => item.kind === "cutoff_divider");
      assert.ok(dividerIndex > 0, "map_exploration must include Primii 100 cutoff divider");
      const dividerItem = listItems[dividerIndex];
      assert.equal(dividerItem.kind, "cutoff_divider");
      if (dividerItem.kind === "cutoff_divider") {
        assert.equal(dividerItem.cutoff_rank, 100);
        assert.equal(formatExactRankTag(dividerItem.cutoff_rank), `${HASH}100`);
      }
      const prevItem = listItems[dividerIndex - 1];
      const nextItem = listItems[dividerIndex + 1];
      assert.equal(prevItem.kind, "entry");
      assert.equal(nextItem.kind, "entry");
      if (prevItem.kind === "entry" && nextItem.kind === "entry") {
        assert.ok(prevItem.entry.rank <= 100);
        assert.ok(nextItem.entry.rank > 100);
      }
    }
  }
});

test("<18 alcohol hide (Legea 148/2000) and upfront #publicitate badge (Legea 363/2007) are strictly enforced", async () => {
  const store = new RanksSandboxStore();
  const minorClaims: TicketViewerClaims = {
    ticket_id: "tkt_minor_16",
    is_adult_18_plus: false,
    age_tier: "MINOR_OR_UNVERIFIED",
  };
  const adultClaims: TicketViewerClaims = {
    ticket_id: "tkt_adult_22",
    is_adult_18_plus: true,
    age_tier: "18_PLUS_VERIFIED",
  };

  const guestBoard = await store.fetchBoard({
    boardId: "tiktok_views",
    window: "today",
    viewerClaims: null,
    viewerUserId: "usr_guest",
    viewerHandle: "@guest",
  });
  assert.equal(
    guestBoard.entries.some((e) => e.is_alcohol_18_plus),
    false,
    "Unlinked guest must not receive 18+ alcohol clips",
  );

  const minorBoard = await store.fetchBoard({
    boardId: "tiktok_views",
    window: "today",
    viewerClaims: minorClaims,
    viewerUserId: "usr_minor",
    viewerHandle: "@minor",
  });
  assert.equal(
    minorBoard.entries.some((e) => e.is_alcohol_18_plus),
    false,
    "<18 minor must not receive 18+ alcohol clips",
  );

  const adultBoard = await store.fetchBoard({
    boardId: "tiktok_views",
    window: "today",
    viewerClaims: adultClaims,
    viewerUserId: "usr_adult",
    viewerHandle: "@adult",
  });
  const alcoholEntry = adultBoard.entries.find((e) => e.is_alcohol_18_plus);
  assert.ok(alcoholEntry, "Verified 18+ adult should see alcohol entry");
  assert.equal(alcoholEntry.has_publicitate_disclosure, true);
  assert.equal(getPublicitateBadgeText(alcoholEntry), `${HASH}publicitate`);

  // Non-alcohol sponsored clip still shows #publicitate for all ages
  const nonAlcoholSponsored = minorBoard.entries.find((e) => e.is_sponsored);
  assert.ok(nonAlcoholSponsored);
  assert.equal(getPublicitateBadgeText(nonAlcoholSponsored), `${HASH}publicitate`);

  // Direct filter test preserves contiguous 1..N ranks after removing 18+ items
  const refiltered = filterEntriesForViewer(adultBoard.entries, minorClaims);
  assert.deepEqual(
    refiltered.map((e) => e.rank),
    refiltered.map((_, i) => i + 1),
  );
});

test("IEEE-754 tie-breaker, 3-tier adaptive polling, anomaly quarantine, and Top-3 notification", () => {
  const highMetric = 98_500_000;
  const earlierScore = computeLeaderboardScore(highMetric, 1_797_050_100);
  const laterScore = computeLeaderboardScore(highMetric, 1_797_050_500);
  assert.ok(earlierScore > laterScore, "Earlier creation must win tie-breaker");
  assert.equal(Math.floor(earlierScore), highMetric, "Integer precision preserved up to 10^8");

  assert.equal(classifyPollingTier(120, 24), "hot");
  assert.equal(classifyPollingTier(2500, 3), "hot");
  assert.equal(classifyPollingTier(900, 12), "warm");
  assert.equal(classifyPollingTier(3200, 72), "cold");

  assert.equal(classifyAnomalyStatus(4500, 50_000), "VERIFIED");
  assert.equal(classifyAnomalyStatus(20_000, 40_000), "QUARANTINED_REVIEW");
  assert.equal(classifyAnomalyStatus(30, 80_000), "QUARANTINED_REVIEW");

  const viewerSummary = computeViewerRankSummary([], "usr_x", "@x", 2000, 412, 1400);
  assert.equal(viewerSummary.rank, 412);
  assert.equal(viewerSummary.top_percent, 21);
  assert.equal(viewerSummary.is_top_three, false);

  const noTrigger = buildTopThreeMilestoneNotification({
    userId: "usr_1",
    boardId: "tiktok_views",
    window: "today",
    rank: 4,
    platformLabelRo: RANKS_COPY.ro.boardLabels.tiktok_views,
    platformLabelEn: RANKS_COPY.en.boardLabels.tiktok_views,
  });
  assert.equal(noTrigger.triggered, false);
  assert.equal(noTrigger.notification, null);

  const top3Trigger = buildTopThreeMilestoneNotification({
    userId: "usr_1",
    boardId: "tiktok_views",
    window: "today",
    rank: 2,
    platformLabelRo: RANKS_COPY.ro.boardLabels.tiktok_views,
    platformLabelEn: RANKS_COPY.en.boardLabels.tiktok_views,
  });
  assert.equal(top3Trigger.triggered, true);
  assert.ok(top3Trigger.notification);
  assert.equal(top3Trigger.notification.category, "leaderboard");
  assert.equal(top3Trigger.notification.required_tier, 4);
  assert.equal(top3Trigger.notification.deep_link_path, "/(tabs)/ranks");
  assert.equal(notificationSchema.safeParse(top3Trigger.notification).success, true);
});

test("Offline snapshot fallback, remote HTTP adapter, Creator Pro sync, and RO/EN formatting", async () => {
  const backing = new Map<string, string>();
  const storage = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => {
      backing.set(k, v);
    },
  };

  let remoteCalls = 0;
  const store = new RanksSandboxStore({
    supabaseFunctionsBaseUrl: "https://sandbox.stagebuddy.invalid",
    storage,
    fetchImpl: (async (url) => {
      remoteCalls += 1;
      if (String(url).includes("creator-sync")) {
        return new Response(
          JSON.stringify({
            ok: true,
            platform: "ig_pro",
            polling_tier: "hot",
            requires_creator_pro_guide: true,
            synced_at: new Date().toISOString(),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error("Simulated offline error");
    }) as typeof fetch,
  });

  // First call caches local snapshot even when offline fallback runs
  const firstOverview = await store.fetchOverview("today", null);
  assert.equal(firstOverview.cards.length, 6);
  assert.ok(backing.size >= 1);

  // Simulated offline serves cached snapshot cleanly
  store.setSimulateOffline(true);
  const offlineBoard = await store.fetchBoard({
    boardId: "in_app_views",
    window: "today",
    viewerClaims: null,
    viewerUserId: "usr_ioana_dance",
    viewerHandle: "@ioana.dance",
  });
  assert.equal(offlineBoard.source_mode, "offline_snapshot");
  assert.equal(offlineBoard.viewer_summary?.is_top_three, true);

  store.setSimulateOffline(false);
  const syncRes = await store.syncCreatorAccount({
    platform: "ig_pro",
    external_handle: "@ana.vibes",
    account_kind: "personal",
  });
  assert.equal(syncRes.ok, true);
  assert.equal(syncRes.requires_creator_pro_guide, true);
  assert.ok(remoteCalls >= 1);

  assert.equal(formatCompactMetric(58_400, "ro"), "58,4K");
  assert.equal(formatCompactMetric(58_400, "en"), "58.4K");
  assert.equal(formatCompactMetric(97, "ro", true), "97%");
  assert.equal(formatRankNumber(4), `${HASH}04`);
  assert.equal(formatExactRankTag(100), `${HASH}100`);
  assert.equal(formatResetCountdown(300), "05:00");
});

test("Static source invariants: StyleSheet.create + shared tokens, FlashList v2 (no estimatedItemSize), expo-image, zero banned patterns", () => {
  const files = [
    path.join(MOBILE_ROOT, "app", "(tabs)", "ranks.tsx"),
    ...collectFiles(path.join(MOBILE_ROOT, "src", "features", "ranks")),
  ];
  assert.ok(files.length >= 10);

  const combined = files.map((f) => fs.readFileSync(f, "utf8")).join("\n");

  const bannedExpoAv = "expo-" + "av";
  const bannedClassName = "class" + "Name=";
  const bannedEstimated = "estimated" + "ItemSize";
  const bannedFlatList = "Flat" + "List";
  const bannedUrmeaza = "Urme" + "aza:";
  const bannedExpoPublic = "EXPO_" + "PUBLIC_";
  const cedillas = [0x015e, 0x015f, 0x0162, 0x0163].map((c) => String.fromCharCode(c));
  const rawHexRegex = new RegExp(`(?<![\\w&])${HASH}(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?!\\w)`, "i");

  for (const filePath of files) {
    const content = fs.readFileSync(filePath, "utf8");
    const rel = path.relative(MOBILE_ROOT, filePath);

    assert.equal(content.includes(bannedExpoAv), false, `${rel} must not use ${bannedExpoAv}`);
    assert.equal(content.includes(bannedClassName), false, `${rel} must not use ${bannedClassName}`);
    assert.equal(content.includes(bannedEstimated), false, `${rel} must not set ${bannedEstimated}`);
    assert.equal(content.includes(bannedFlatList), false, `${rel} must not use ${bannedFlatList}`);
    assert.equal(content.includes(bannedUrmeaza), false, `${rel} must not contain ${bannedUrmeaza}`);
    assert.equal(content.includes(bannedExpoPublic), false, `${rel} must not reference ${bannedExpoPublic}`);
    assert.equal(rawHexRegex.test(content), false, `${rel} must not contain raw hex literals`);

    for (const badChar of cedillas) {
      assert.equal(content.includes(badChar), false, `${rel} contains banned Turkish cedilla`);
    }
  }

  assert.ok(combined.includes("StyleSheet.create"));
  assert.ok(combined.includes("@shopify/flash-list"));
  assert.ok(combined.includes("getItemType"));
  assert.ok(combined.includes("expo-image"));
  assert.ok(combined.includes("recyclingKey"));
  assert.ok(combined.includes("expo-linear-gradient"));
  assert.ok(combined.includes("react-native-safe-area-context"));

  const ranksRouteSource = fs.readFileSync(
    path.join(MOBILE_ROOT, "app", "(tabs)", "ranks.tsx"),
    "utf8",
  );
  assert.ok(ranksRouteSource.includes("evaluateDeepLinkGuard"));
  assert.ok(ranksRouteSource.includes("Redirect"));
});
