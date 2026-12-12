import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  createSandboxSettingsStore,
  createSeedNotifications,
  deleteAccountApi,
  markNotificationsReadApi,
  patchUserSettingsApi,
} from "../src/features/settings/api.ts";
import { getCopy, SETTINGS_NOTIFICATIONS_I18N } from "../src/features/settings/i18n.ts";
import {
  countUnreadNotifications,
  filterNotifications,
  formatNotificationTimestamp,
  getVisibleNotificationChips,
  groupNotificationsByRecency,
  markNotificationsReadLocally,
  resolveNotificationDeepLink,
  shouldShowNotificationChipStrip,
} from "../src/features/settings/notificationsFilter.ts";
import {
  APP_VERSION,
  applySettingsPatch,
  computeInitials,
  createDemoWalkState,
  createGdprDefaultSettings,
  DEFAULT_ENABLED_TIERS,
  DEFAULT_USER_SETTINGS,
  formatVersionLabel,
  getVisibleSettingsRows,
  getVisibleSettingsSections,
  normalizeHandle,
  registerVersionTap,
  validateProfileDraft,
} from "../src/features/settings/settingsFilter.ts";
import {
  DEFAULT_THEME_MODE as SHARED_DEFAULT_THEME_MODE,
  ENABLED_TIERS as SHARED_ENABLED_TIERS,
  NOTIFICATION_CATEGORY_TIER as SHARED_NOTIFICATION_CATEGORY_TIER,
  SETTING_REQUIRED_TIER as SHARED_SETTING_REQUIRED_TIER,
  THEMES as SHARED_THEMES,
  getThemeTokens as sharedGetThemeTokens,
} from "../../../packages/shared/src/index.ts";
import {
  DEFAULT_THEME_MODE,
  getDerivedModalSurfaces,
  getThemeTokens,
  THEME_TOKENS,
} from "../src/features/settings/tokensAdapter.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MOBILE_ROOT = path.resolve(__dirname, "..");

test("Theme tokens match docs/SPEC.md Section 3.2 for all 3 modes", () => {
  assert.equal(DEFAULT_THEME_MODE, "light_plum");

  const light = getThemeTokens("light_plum");
  assert.equal(light.bg.canvas, "#FFFFFF");
  assert.equal(light.bg.sunken, "#F4F3F8");
  assert.equal(light.brand.plum, "#4A2552");
  assert.equal(light.brand.navy, "#252A4A");
  assert.equal(light.brand.orchidStart, "#9428AA");
  assert.equal(light.brand.orchidEnd, "#C22DA6");
  assert.equal(light.brand.orchidSoft, "#F4E6F8");
  assert.equal(light.brand.orchidText, "#8C2398");
  assert.equal(light.border.hairline, "#E6E7EE");
  assert.equal(light.text.primary, "#111827");
  assert.equal(light.text.secondary, "#525B6B");
  assert.equal(light.accent.coral, "#DF2349");

  const night = THEME_TOKENS.night_oled;
  assert.equal(night.bg.canvas, "#090B0E");
  assert.equal(night.bg.surface, "#12161D");
  assert.equal(night.brand.orchidText, "#E879F9");
  assert.equal(night.border.hairline, "rgba(255,255,255,0.08)");

  const sunlight = THEME_TOKENS.sunlight_hbm;
  assert.equal(sunlight.bg.canvas, "#000000");
  assert.equal(sunlight.bg.surface, "#0D1117");
  assert.equal(sunlight.text.primary, "#FFFFFF");
  assert.equal(sunlight.border.hairline, "#64748B");
  assert.equal(getDerivedModalSurfaces("sunlight_hbm").hairlineWidth, 1.5);
  assert.equal(getDerivedModalSurfaces("light_plum").hairlineWidth, 1);
});

test("GDPR Art. 25 privacy-by-default settings lock location and public account OFF", () => {
  assert.equal(DEFAULT_USER_SETTINGS.share_location_on_map, false);
  assert.equal(DEFAULT_USER_SETTINGS.is_public_account, false);
  assert.equal(DEFAULT_USER_SETTINGS.locale, "ro");
  assert.equal(DEFAULT_USER_SETTINGS.theme_mode, "light_plum");

  const gdprDefaults = createGdprDefaultSettings("user-42");
  assert.equal(gdprDefaults.user_id, "user-42");
  assert.equal(gdprDefaults.share_location_on_map, false);
  assert.equal(gdprDefaults.is_public_account, false);
});

test("Setări strictly hides Tiers 2-6 sections and toggles when explicit [1] while default is [1..6]", () => {
  assert.deepEqual(DEFAULT_ENABLED_TIERS, [1, 2, 3, 4, 5, 6]);

  const rowsTier1 = getVisibleSettingsRows([1]);
  const rowIdsTier1 = rowsTier1.map((row) => row.id);

  // Tiers 2-6 rows must be strictly hidden
  assert.equal(rowIdsTier1.includes("share_location_on_map"), false);
  assert.equal(rowIdsTier1.includes("notif_stages_concerts"), false);
  assert.equal(rowIdsTier1.includes("notif_food_offers"), false);
  assert.equal(rowIdsTier1.includes("notif_brand_collabs"), false);

  // Core Tier 0/1 rows remain visible
  assert.deepEqual(rowIdsTier1, [
    "locale",
    "theme_mode",
    "is_public_account",
    "help_support",
    "terms_privacy",
  ]);

  const sectionsTier1 = getVisibleSettingsSections([1], DEFAULT_USER_SETTINGS, "ro");
  assert.deepEqual(
    sectionsTier1.map((s) => s.id),
    ["general", "support"],
  );

  // When all tiers [1..6] unlock, NOTIFICĂRI + Locația mea pe hartă appear cleanly
  const sectionsAll = getVisibleSettingsSections(
    [1, 2, 3, 4, 5, 6],
    DEFAULT_USER_SETTINGS,
    "ro",
  );
  assert.deepEqual(
    sectionsAll.map((s) => s.id),
    ["notifications", "general", "support"],
  );
  const generalRowsAll = sectionsAll.find((s) => s.id === "general")?.rows ?? [];
  const locationRow = generalRowsAll.find((r) => r.id === "share_location_on_map");
  assert.ok(locationRow);
  assert.equal(locationRow.booleanValue, false);
  assert.equal(locationRow.label, "Locația mea pe hartă");

  const publicRow = generalRowsAll.find((r) => r.id === "is_public_account");
  assert.ok(publicRow);
  assert.equal(publicRow.booleanValue, false);
});

test("Setări profile validation, settings patch, and 5-tap Versiunea 1.0.0 demo walk trigger", () => {
  assert.equal(APP_VERSION, "1.0.0");
  assert.equal(formatVersionLabel("ro"), "Versiunea 1.0.0");
  assert.equal(formatVersionLabel("en"), "Version 1.0.0");

  assert.equal(computeInitials("Ioana Popescu"), "IP");
  assert.equal(computeInitials("Albert"), "AL");
  assert.equal(normalizeHandle("  @Ioana.Dance "), "ioana.dance");

  const badProfile = validateProfileDraft("A", "!!");
  assert.equal(badProfile.ok, false);

  const okProfile = validateProfileDraft("Vlad Munteanu", "@vlad.fest");
  assert.equal(okProfile.ok, true);
  if (okProfile.ok) {
    assert.equal(okProfile.initials, "VM");
    assert.equal(okProfile.handle, "vlad.fest");
  }

  const updated = applySettingsPatch(DEFAULT_USER_SETTINGS, {
    theme_mode: "sunlight_hbm",
    locale: "en",
  });
  assert.equal(updated.theme_mode, "sunlight_hbm");
  assert.equal(updated.locale, "en");

  let walkState = createDemoWalkState(false);
  for (let i = 0; i < 4; i += 1) {
    const res = registerVersionTap(walkState, 1000 + i * 200, [1, 2]);
    walkState = res.nextState;
    assert.equal(res.toggled, false);
    assert.equal(walkState.demoWalkEnabled, false);
  }
  const fifth = registerVersionTap(walkState, 2000, [1, 2]);
  assert.equal(fifth.toggled, true);
  assert.equal(fifth.nextState.demoWalkEnabled, true);

  // Gap > 2000ms resets counter back to 1
  const staleTap = registerVersionTap(fifth.nextState, 10000, [1, 2]);
  assert.equal(staleTap.toggled, false);
  assert.equal(staleTap.nextState.tapCount, 1);
  assert.equal(staleTap.nextState.demoWalkEnabled, true);
});

test("Notificări auto-hides category chips and tiers 2-6 rows when ENABLED_TIERS=[1]", () => {
  const refDate = new Date("2026-12-12T18:00:00.000Z");
  const seeded = createSeedNotifications(refDate);

  // Tier 1 hides Scene (T3), Colaborări (T6), Mâncare (T5) chips -> <= 1 chip -> hide strip
  const chipsTier1 = getVisibleNotificationChips([1], "ro");
  assert.deepEqual(
    chipsTier1.map((c) => c.id),
    ["all"],
  );
  assert.equal(shouldShowNotificationChipStrip([1]), false);

  // Tier [1, 3] reveals [Toate, Scene]
  const chipsTier13 = getVisibleNotificationChips([1, 3], "ro");
  assert.deepEqual(
    chipsTier13.map((c) => c.id),
    ["all", "stage"],
  );
  assert.equal(shouldShowNotificationChipStrip([1, 3]), true);

  // All tiers [1..6] reveal all 4 chips matching Page 11
  const chipsAll = getVisibleNotificationChips([1, 2, 3, 4, 5, 6], "ro");
  assert.deepEqual(
    chipsAll.map((c) => c.label),
    ["Toate", "Scene", "Colaborări", "Mâncare"],
  );

  // Only Tier 0/1 rows survive when ENABLED_TIERS=[1]
  const visibleTier1 = filterNotifications(seeded, [1], "all");
  assert.ok(visibleTier1.length > 0);
  assert.ok(visibleTier1.every((item) => item.required_tier === 0 || item.required_tier === 1));
  assert.equal(
    visibleTier1.some((item) => ["stage", "collab", "food", "leaderboard"].includes(item.category)),
    false,
  );

  // Unread badge counts only visible tiers (1 unread Tier 1 vs 4 total across all tiers)
  assert.equal(countUnreadNotifications(seeded, [1]), 1);
  assert.equal(countUnreadNotifications(seeded, [1, 2, 3, 4, 5, 6]), 4);
});

test("Notificări groups AZI/MAI DEVREME, formats times, marks read, and enforces deep-link guard", () => {
  const refDate = new Date("2026-12-12T18:00:00.000Z");
  const seeded = createSeedNotifications(refDate);

  const groupsRo = groupNotificationsByRecency(seeded, [1, 2, 3, 4, 5, 6], "all", "ro", refDate);
  assert.deepEqual(
    groupsRo.map((g) => g.title),
    ["AZI", "MAI DEVREME"],
  );
  const groupsEn = groupNotificationsByRecency(seeded, [1, 2, 3, 4, 5, 6], "all", "en", refDate);
  assert.deepEqual(
    groupsEn.map((g) => g.title),
    ["TODAY", "EARLIER"],
  );

  assert.equal(formatNotificationTimestamp("2026-12-12T17:59:10.000Z", refDate, "ro"), "acum");
  assert.equal(formatNotificationTimestamp("2026-12-12T17:40:00.000Z", refDate, "ro"), "20 min");
  assert.equal(formatNotificationTimestamp("2026-12-12T17:00:00.000Z", refDate, "ro"), "1 h");
  assert.equal(formatNotificationTimestamp("2026-12-11T16:00:00.000Z", refDate, "ro"), "Ieri");

  const readAll = markNotificationsReadLocally(seeded, { all: true });
  assert.equal(readAll.updatedCount, 4);
  assert.equal(countUnreadNotifications(readAll.items, [1, 2, 3, 4, 5, 6]), 0);

  // Deep-link guard redirects disabled tiers back to /
  assert.equal(resolveNotificationDeepLink("/(tabs)/stage", [1], 3), "/");
  assert.equal(resolveNotificationDeepLink("stagebuddy://(tabs)/partners", [1], 6), "/");
  assert.equal(resolveNotificationDeepLink("/(tabs)/food", [1, 5], 5), "/(tabs)/food");
  assert.equal(resolveNotificationDeepLink("/settings", [1], 0), "/settings");
});

test("Offline sandbox and remote fetch adapters honor SPEC Section 5.1 contracts", async () => {
  const store = createSandboxSettingsStore(new Date("2026-12-12T18:00:00.000Z"));
  assert.equal(store.settings.share_location_on_map, false);
  assert.equal(store.settings.is_public_account, false);

  const patchRes = await patchUserSettingsApi(
    { theme_mode: "night_oled", locale: "en" },
    { sandboxStore: store },
  );
  assert.equal(patchRes.source, "sandbox");
  assert.equal(patchRes.settings.theme_mode, "night_oled");
  assert.equal(patchRes.settings.locale, "en");

  const readRes = await markNotificationsReadApi(
    { notification_ids: ["notif-video-ready"] },
    { sandboxStore: store },
  );
  assert.equal(readRes.source, "sandbox");
  assert.equal(readRes.updated_count, 1);

  // Mocked remote adapter test
  let capturedUrl = "";
  let capturedMethod = "";
  const remoteRes = await patchUserSettingsApi(
    { is_public_account: true },
    {
      supabaseUrl: "https://example.supabase.co",
      anonKey: "anon-key",
      accessToken: "jwt-demo",
      sandboxStore: store,
      fetchImpl: (async (input: string | URL | Request, init?: RequestInit) => {
        capturedUrl = String(input);
        capturedMethod = init?.method ?? "GET";
        return new Response(
          JSON.stringify({
            settings: { ...store.settings, is_public_account: true },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }) as typeof fetch,
    },
  );
  assert.equal(remoteRes.source, "remote");
  assert.equal(capturedUrl, "https://example.supabase.co/functions/v1/user-settings");
  assert.equal(capturedMethod, "PATCH");
  assert.equal(remoteRes.settings.is_public_account, true);

  // GDPR Art. 17 delete account resets privacy toggles and purges notifications
  const delRes = await deleteAccountApi({ sandboxStore: store });
  assert.equal(delRes.deleted, true);
  assert.equal(store.notifications.length, 0);
  assert.equal(store.settings.share_location_on_map, false);
  assert.equal(store.settings.is_public_account, false);
});

test("Static invariants: zero raw hex, zero className, zero cedillas, zero deprecated libs", () => {
  const ownedFiles = [
    path.join(MOBILE_ROOT, "app", "settings.tsx"),
    path.join(MOBILE_ROOT, "app", "notifications.tsx"),
    path.join(MOBILE_ROOT, "src", "features", "settings", "types.ts"),
    path.join(MOBILE_ROOT, "src", "features", "settings", "tokensAdapter.ts"),
    path.join(MOBILE_ROOT, "src", "features", "settings", "i18n.ts"),
    path.join(MOBILE_ROOT, "src", "features", "settings", "settingsFilter.ts"),
    path.join(MOBILE_ROOT, "src", "features", "settings", "notificationsFilter.ts"),
    path.join(MOBILE_ROOT, "src", "features", "settings", "api.ts"),
    path.join(MOBILE_ROOT, "src", "features", "settings", "Icons.tsx"),
    path.join(MOBILE_ROOT, "src", "features", "settings", "sharedBridge.mjs"),
    path.join(MOBILE_ROOT, "src", "features", "settings", "sharedBridge.d.ts"),
    path.join(MOBILE_ROOT, "src", "features", "settings", "sharedBridge.d.mts"),
    path.join(MOBILE_ROOT, "src", "features", "settings", "useSettingsStore.ts"),
    path.join(MOBILE_ROOT, "src", "features", "settings", "index.ts"),
    path.join(MOBILE_ROOT, "tests", "settings-notifications.test.ts"),
  ];

  const cedillaPattern = new RegExp("[\u015E\u015F\u0162\u0163]");
  const typoLabel = "Urmeaz" + "a:";
  const bannedExpoAudioVideo = "expo-" + "av";
  const rawHexPattern = /(?<![\w&])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?!\w)/i;

  for (const filePath of ownedFiles) {
    const content = fs.readFileSync(filePath, "utf8");
    assert.equal(cedillaPattern.test(content), false, `Turkish cedilla found in ${filePath}`);
    assert.equal(content.includes(typoLabel), false, `Diacritic typo found in ${filePath}`);
    assert.equal(content.includes(bannedExpoAudioVideo), false, `Banned dep in ${filePath}`);

    const rel = path.relative(MOBILE_ROOT, filePath).split(path.sep).join("/");
    if (rel.startsWith("app/") || rel.startsWith("src/")) {
      assert.equal(/\bclassName\s*=/.test(content), false, `className= found in ${rel}`);
      assert.equal(rawHexPattern.test(content), false, `Raw hex literal found in ${rel}`);
    }
  }

  const notificationsScreen = fs.readFileSync(
    path.join(MOBILE_ROOT, "app", "notifications.tsx"),
    "utf8",
  );
  assert.ok(notificationsScreen.includes("@shopify/flash-list"));
  assert.equal(notificationsScreen.includes("estimatedItemSize"), false);
  assert.ok(notificationsScreen.includes("react-native-safe-area-context"));

  const settingsScreen = fs.readFileSync(path.join(MOBILE_ROOT, "app", "settings.tsx"), "utf8");
  assert.ok(settingsScreen.includes("react-native-safe-area-context"));
  assert.ok(settingsScreen.includes("expo-linear-gradient"));

  // Check RO/EN copy keys exist and contain no cedillas
  assert.equal(getCopy("ro").settingsTitle, "Setări");
  assert.equal(getCopy("en").settingsTitle, "Settings");
  assert.ok(SETTINGS_NOTIFICATIONS_I18N.ro.markAllRead.includes("Marchează"));
});

test("Shared contracts and S7 AppStateContext are wired cleanly", () => {
  assert.equal(DEFAULT_THEME_MODE, SHARED_DEFAULT_THEME_MODE);
  assert.equal(THEME_TOKENS, SHARED_THEMES);
  assert.equal(getThemeTokens("night_oled"), sharedGetThemeTokens("night_oled"));
  assert.equal(DEFAULT_ENABLED_TIERS, SHARED_ENABLED_TIERS);

  const stageRow = getVisibleSettingsRows([1, 2, 3, 4, 5, 6]).find(
    (r) => r.id === "notif_stages_concerts",
  );
  assert.equal(stageRow?.required_tier, SHARED_SETTING_REQUIRED_TIER.notif_stages_concerts);

  const foodChip = getVisibleNotificationChips([1, 5]).find((c) => c.id === "food");
  assert.equal(foodChip?.required_tier, SHARED_NOTIFICATION_CATEGORY_TIER.food);

  const storeSource = fs.readFileSync(
    path.join(MOBILE_ROOT, "src", "features", "settings", "useSettingsStore.ts"),
    "utf8",
  );
  assert.ok(storeSource.includes('from "../../state/AppStateContext"'));
  assert.ok(storeSource.includes("useAppState()"));
});
