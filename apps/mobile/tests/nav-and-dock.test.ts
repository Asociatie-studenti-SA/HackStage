import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  DOCK_DISPLAY_ORDER,
  ENABLED_TIERS,
  getThemeTokens,
} from "../src/state/sharedFallback.mjs";
import {
  DOCK_GEOMETRY,
  INITIAL_TAB_ROUTE,
  TAB_SCREEN_DEFINITIONS,
  evaluateDeepLinkGuard,
  filterByEnabledTiers,
  getDockSlotWidth,
  getTabLabel,
  getTabScreenHref,
  getVisibleDockTabs,
  normalizeEnabledTiers,
  resolveOnBrandPalette,
  shouldRenderFloatingDock,
} from "../src/state/navigation.mjs";
import {
  appStateReducer,
  createDefaultTicketClaims,
  createInitialAppState,
  getUnreadNotificationCount,
  getVisibleNotifications,
} from "../src/state/appStateStore.mjs";
import {
  computeAgeYears,
  isMinorUnder16,
  linkTicketSandbox,
  linkTicketWithTransport,
} from "../src/state/ticketValidation.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MOBILE_ROOT = resolve(__dirname, "..");

function collectFiles(dirPath: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const full = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

test("ENABLED_TIERS=[1,2,3,4,5,6] shows all 6 dock tabs while explicit [1] hides FloatingPillDock and sets href: null", () => {
  assert.deepEqual([...ENABLED_TIERS], [1, 2, 3, 4, 5, 6]);
  assert.equal(INITIAL_TAB_ROUTE, "index");
  assert.equal(shouldRenderFloatingDock(ENABLED_TIERS), true);
  assert.equal(getVisibleDockTabs(ENABLED_TIERS).length, 6);
  assert.equal(shouldRenderFloatingDock([1]), false);
  assert.deepEqual(getVisibleDockTabs([1]), []);

  assert.equal(getTabScreenHref(1, [1]), undefined);
  for (const tier of [2, 3, 4, 5, 6]) {
    assert.equal(getTabScreenHref(tier, [1]), null);
  }
});

test("FloatingPillDock renders N equal slots in [6,4,2,1,5,3] order for N=2..6", () => {
  assert.deepEqual([...DOCK_DISPLAY_ORDER], [6, 4, 2, 1, 5, 3]);
  assert.deepEqual(
    TAB_SCREEN_DEFINITIONS.map((tab) => tab.tier),
    [6, 4, 2, 1, 5, 3],
  );

  const expectedByCount = [
    { tiers: [1, 2], expectedOrder: [2, 1], expectedRoutes: ["map", "index"] },
    { tiers: [1, 2, 3], expectedOrder: [2, 1, 3], expectedRoutes: ["map", "index", "stage"] },
    {
      tiers: [1, 2, 3, 4],
      expectedOrder: [4, 2, 1, 3],
      expectedRoutes: ["ranks", "map", "index", "stage"],
    },
    {
      tiers: [1, 2, 3, 4, 5],
      expectedOrder: [4, 2, 1, 5, 3],
      expectedRoutes: ["ranks", "map", "index", "food", "stage"],
    },
    {
      tiers: [1, 2, 3, 4, 5, 6],
      expectedOrder: [6, 4, 2, 1, 5, 3],
      expectedRoutes: ["partners", "ranks", "map", "index", "food", "stage"],
    },
  ];

  for (const scenario of expectedByCount) {
    assert.equal(shouldRenderFloatingDock(scenario.tiers), true);
    const tabs = getVisibleDockTabs(scenario.tiers);
    assert.deepEqual(
      tabs.map((tab) => tab.tier),
      scenario.expectedOrder,
    );
    assert.deepEqual(
      tabs.map((tab) => tab.routeName),
      scenario.expectedRoutes,
    );
    const slotWidth = getDockSlotWidth(360, tabs.length);
    assert.ok(slotWidth >= 54, `Expected slot width >= 54 dp on 360 dp, got ${slotWidth}`);
  }

  const allSixRo = getVisibleDockTabs([1, 2, 3, 4, 5, 6]).map((tab) => getTabLabel(tab, "ro"));
  assert.deepEqual(allSixRo, ["Colaborări", "Clasament", "Hartă", "Acasă", "Mâncare", "Scenă"]);

  assert.equal(DOCK_GEOMETRY.heightPt, 68);
  assert.equal(DOCK_GEOMETRY.borderRadiusPt, 28);
  assert.equal(DOCK_GEOMETRY.sideInsetPt, 12);
  assert.equal(DOCK_GEOMETRY.bottomInsetOffsetPt, 8);
  assert.equal(DOCK_GEOMETRY.activeIconBoxSizePt, 44);
  assert.equal(DOCK_GEOMETRY.activeIconBoxRadiusPt, 14);
  assert.ok(DOCK_GEOMETRY.labelLineHeightPt >= DOCK_GEOMETRY.labelFontSizePt * 1.33);
  assert.equal(DOCK_GEOMETRY.maxFontSizeMultiplier, 1.15);
  assert.deepEqual([...normalizeEnabledTiers([])], [1, 2, 3, 4, 5, 6]);
});

test("Deep-link guard redirects disabled tiers to / and strips campaign_id when Tier 6 is hidden", () => {
  const tier1Only = [1];

  for (const allowedPath of ["/", "/index", "/(tabs)", "/(tabs)/index", "/settings", "/notifications"]) {
    const guard = evaluateDeepLinkGuard(allowedPath, tier1Only);
    assert.equal(guard.allowed, true, `Expected ${allowedPath} to be allowed`);
    assert.equal(guard.redirectTo, null);
  }

  for (const blockedPath of [
    "/map",
    "/(tabs)/map",
    "stagebuddy://map",
    "/friends",
    "/stage",
    "stagebuddy://(tabs)/stage",
    "/ranks",
    "/food",
    "/vendor-scan",
    "/partners",
    "stagebuddy://partners",
  ]) {
    const guard = evaluateDeepLinkGuard(blockedPath, tier1Only);
    assert.equal(guard.allowed, false, `Expected ${blockedPath} to be blocked`);
    assert.equal(guard.redirectTo, "/");
  }

  const createTier1 = evaluateDeepLinkGuard(
    "stagebuddy://create?campaign_id=cmp_cocacola_2026",
    [1],
  );
  assert.equal(createTier1.allowed, true);
  assert.equal(createTier1.normalizedPath, "/create");
  assert.equal(createTier1.sanitizedParams.campaign_id, null);

  const createTier6 = evaluateDeepLinkGuard(
    "stagebuddy://create?campaign_id=cmp_cocacola_2026",
    [1, 6],
  );
  assert.equal(createTier6.allowed, true);
  assert.equal(createTier6.sanitizedParams.campaign_id, "cmp_cocacola_2026");

  const mapWithTier2 = evaluateDeepLinkGuard("stagebuddy://map", [1, 2]);
  assert.equal(mapWithTier2.allowed, true);
  assert.equal(mapWithTier2.redirectTo, null);
});

test("AppState store enforces GDPR Art. 25 defaults, theme tokens, and tier-filtered notifications", () => {
  const initial = createInitialAppState();
  assert.equal(initial.themeMode, "light_plum");
  assert.equal(initial.locale, "ro");
  assert.deepEqual([...initial.enabledTiers], [1, 2, 3, 4, 5, 6]);
  assert.equal(initial.userSettings.share_location_on_map, false);
  assert.equal(initial.userSettings.is_public_account, false);
  assert.equal(initial.ticketClaims.ticket_id, null);

  // Only Tier 1 (and required_tier=0) notifications count toward unread badge when narrowed to [1]
  const tier1OnlyState = appStateReducer(initial, {
    type: "SET_ENABLED_TIERS",
    enabledTiers: [1],
  });
  const visibleAtTier1 = getVisibleNotifications(tier1OnlyState);
  assert.equal(visibleAtTier1.length, 1);
  assert.equal(visibleAtTier1[0].required_tier, 1);
  assert.equal(getUnreadNotificationCount(tier1OnlyState), 1);

  const expandedTiersState = appStateReducer(initial, {
    type: "SET_ENABLED_TIERS",
    enabledTiers: [1, 3, 5, 6],
  });
  assert.equal(getVisibleNotifications(expandedTiersState).length, 4);
  assert.equal(getUnreadNotificationCount(expandedTiersState), 4);

  const filteredItems = filterByEnabledTiers(
    [
      { id: "a", required_tier: 0 },
      { id: "b", required_tier: 1 },
      { id: "c", required_tier: 5 },
    ],
    [1],
  );
  assert.deepEqual(
    filteredItems.map((item) => item.id),
    ["a", "b"],
  );

  const markedState = appStateReducer(initial, {
    type: "MARK_NOTIFICATIONS_READ",
    all: true,
  });
  assert.equal(getUnreadNotificationCount(markedState), 0);

  const themedState = appStateReducer(markedState, {
    type: "SET_THEME_MODE",
    themeMode: "night_oled",
  });
  assert.equal(themedState.themeMode, "night_oled");
  assert.equal(themedState.userSettings.theme_mode, "night_oled");

  const enState = appStateReducer(themedState, {
    type: "SET_LOCALE",
    locale: "en",
  });
  assert.equal(enState.locale, "en");
  assert.equal(enState.userSettings.locale, "en");

  const lightTokens = getThemeTokens("light_plum");
  assert.equal(lightTokens.brand.orchidStart, "#9428AA");
  assert.equal(lightTokens.brand.dockEnd, "#A82291");
  assert.equal(lightTokens.brand.orchidEnd, "#C22DA6");
  assert.equal(lightTokens.bg.canvas, "#FFFFFF");
  assert.equal(resolveOnBrandPalette("light_plum", lightTokens).onBrandTextColor, "#FFFFFF");
  assert.equal(resolveOnBrandPalette("light_plum", lightTokens).activeIconColor, "#8C2398");
});

test("JIT ticket linking enforces DOB age tiers, <16 parental consent, and exact HTTP error codes", async () => {
  const refDate = new Date("2026-12-12T12:00:00.000Z");

  assert.equal(computeAgeYears("2000-05-01", refDate), 26);
  assert.equal(computeAgeYears("2012-05-01", refDate), 14);
  assert.equal(computeAgeYears("2026-02-30", refDate), null);
  assert.equal(isMinorUnder16("2012-05-01", refDate), true);
  assert.equal(isMinorUnder16("2009-05-01", refDate), false);

  const notFound = linkTicketSandbox(
    { ticket_code: "UNKNOWN-999", dob: "2002-01-15" },
    refDate,
  );
  assert.equal(notFound.ok, false);
  assert.equal(notFound.status, 404);
  if (notFound.ok) assert.fail("Expected notFound to fail");
  assert.equal(notFound.error, "TICKET_NOT_FOUND");

  const canceled = linkTicketSandbox(
    { ticket_code: "SB-CANCELED-2026", dob: "2002-01-15" },
    refDate,
  );
  assert.equal(canceled.ok, false);
  assert.equal(canceled.status, 409);
  if (canceled.ok) assert.fail("Expected canceled to fail");
  assert.equal(canceled.error, "TICKET_NOT_VALID");

  const under16Blocked = linkTicketSandbox(
    { ticket_code: "SB-MINOR-2026", dob: "2012-06-10" },
    refDate,
  );
  assert.equal(under16Blocked.ok, false);
  assert.equal(under16Blocked.status, 403);
  if (under16Blocked.ok) assert.fail("Expected under16Blocked to fail");
  assert.equal(under16Blocked.error, "PARENTAL_CONSENT_REQUIRED");

  const under16Allowed = linkTicketSandbox(
    {
      ticket_code: "SB-MINOR-2026",
      dob: "2012-06-10",
      parental_consent_token: "PARINTI-OK-2026",
    },
    refDate,
  );
  assert.equal(under16Allowed.ok, true);
  assert.equal(under16Allowed.status, 200);
  if (!under16Allowed.ok) assert.fail("Expected under16Allowed to succeed");
  assert.equal(under16Allowed.claims.is_adult_18_plus, false);
  assert.equal(under16Allowed.claims.age_tier, "MINOR_OR_UNVERIFIED");
  assert.equal(under16Allowed.claims.parental_consent_ok, true);

  const adultVip = linkTicketSandbox(
    { ticket_code: "SB-VIP-2026", dob: "2001-04-20" },
    refDate,
  );
  assert.equal(adultVip.ok, true);
  if (!adultVip.ok) assert.fail("Expected adultVip to succeed");
  assert.equal(adultVip.claims.ticket_tier, "VIP");
  assert.equal(adultVip.claims.is_adult_18_plus, true);
  assert.equal(adultVip.claims.age_tier, "18_PLUS_VERIFIED");

  const transportOk = await linkTicketWithTransport(
    { ticket_code: "SB-GA-2026", dob: "2001-04-20" },
    {
      endpointUrl: "https://example.supabase.co/functions/v1/link-ticket",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            linked: true,
            claims: {
              ...createDefaultTicketClaims(),
              ticket_id: "tkt_remote_1",
              ticket_tier: "GA",
              is_adult_18_plus: true,
              age_tier: "18_PLUS_VERIFIED",
              parental_consent_ok: true,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    },
  );
  assert.equal(transportOk.ok, true);
  if (!transportOk.ok) assert.fail("Expected transportOk to succeed");
  assert.equal(transportOk.claims.ticket_id, "tkt_remote_1");
});

test("Static source invariants hold across S7 layouts, UI components, and state files", () => {
  const s7Files = [
    join(MOBILE_ROOT, "app", "_layout.tsx"),
    join(MOBILE_ROOT, "app", "(tabs)", "_layout.tsx"),
    ...collectFiles(join(MOBILE_ROOT, "src", "components", "ui")),
    ...collectFiles(join(MOBILE_ROOT, "src", "state")),
  ];

  const cedillaRe = /[\u015E\u015F\u0162\u0163]/;
  const missingDiacriticLabelRe = new RegExp("Urmeaz" + "a:");
  const rawHexRe = /(?<![\w&])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?!\w)/i;
  const secretEnvRe = /EXPO_PUBLIC_[A-Z0-9_]*(?:SECRET|PRIVATE|SERVICE_ROLE|PASSWORD|TOKEN|SIGNING|CREDENTIAL)/;

  for (const filePath of s7Files) {
    const content = readFileSync(filePath, "utf8");
    const rel = filePath.replace(MOBILE_ROOT, "apps/mobile").replaceAll("\\", "/");

    assert.equal(cedillaRe.test(content), false, `Turkish cedilla found in ${rel}`);
    assert.equal(
      missingDiacriticLabelRe.test(content),
      false,
      `Missing-diacritic label typo found in ${rel}`,
    );
    assert.equal(/\bclassName\s*=/.test(content), false, `className found in ${rel}`);
    assert.equal(/["'`]expo-av(?:\/[^"'`]*)?["'`]/.test(content), false, `expo-av found in ${rel}`);
    assert.equal(secretEnvRe.test(content), false, `Secret EXPO_PUBLIC_* found in ${rel}`);

    if (/from\s+["']react-native["']/.test(content)) {
      assert.equal(
        /\bSafeAreaView\b/.test(content),
        false,
        `Deprecated react-native SafeAreaView found in ${rel}`,
      );
    }

    assert.equal(rawHexRe.test(content), false, `Raw hex literal found in ${rel}`);
  }

  const rootLayout = readFileSync(join(MOBILE_ROOT, "app", "_layout.tsx"), "utf8");
  assert.match(rootLayout, /SafeAreaProvider/);
  assert.match(rootLayout, /react-native-safe-area-context/);
  assert.match(rootLayout, /evaluateDeepLinkGuard/);
  assert.match(rootLayout, /JustInTimeTicketSheet/);

  const tabsLayout = readFileSync(join(MOBILE_ROOT, "app", "(tabs)", "_layout.tsx"), "utf8");
  assert.match(tabsLayout, /unstable_settings\s*=\s*\{\s*initialRouteName:\s*INITIAL_TAB_ROUTE\s*\}/);
  assert.match(tabsLayout, /href:\s*isTierEnabled\(tab\.tier,\s*enabledTiers\)\s*\?\s*undefined\s*:\s*null/);
  assert.match(tabsLayout, /<Redirect\s+href=\{guard\.redirectTo\}\s*\/>/);
  assert.match(tabsLayout, /FloatingPillDock/);

  const dockSource = readFileSync(
    join(MOBILE_ROOT, "src", "components", "ui", "FloatingPillDock.tsx"),
    "utf8",
  );
  assert.match(dockSource, /LinearGradient/);
  assert.match(dockSource, /expo-linear-gradient/);
  assert.match(dockSource, /useSafeAreaInsets/);
  assert.match(dockSource, /StyleSheet\.create/);
});
