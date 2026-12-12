import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  DOCK_DISPLAY_ORDER,
  ENABLED_TIERS,
  HOME_ROUTE,
  filterByRequiredTier,
  getDockTabs,
  getDockTiers,
  getNotificationChips,
  getRouteGuardRedirect,
  getRouteTier,
  getTabHref,
  getVisibleSettingKeys,
  isDockVisible,
  isRequiredTierVisible,
  isTierEnabled,
  normalizeRoutePath,
  resolveCampaignId,
} from "../src/tiers/tiers.ts";

const ALL_TIERS = [1, 2, 3, 4, 5, 6] as const;

describe("ENABLED_TIERS defaults", () => {
  it("ships all 6 tiers [1..6] and is frozen", () => {
    assert.deepEqual(ENABLED_TIERS, ALL_TIERS);
    assert.ok(Object.isFrozen(ENABLED_TIERS));
  });

  it("locks the dock display order to [6, 4, 2, 1, 5, 3]", () => {
    assert.deepEqual(DOCK_DISPLAY_ORDER, [6, 4, 2, 1, 5, 3]);
  });

  it("isTierEnabled reflects the shipped flag and explicit Tier-1 rollouts", () => {
    for (const tier of ALL_TIERS) assert.equal(isTierEnabled(tier), true);
    assert.equal(isTierEnabled(1, [1]), true);
    assert.equal(isTierEnabled(2, [1]), false);
  });
});

describe("floating pill dock", () => {
  it("is hidden (empty) when only Tier 1 is enabled and shows all 6 by default", () => {
    assert.deepEqual(getDockTabs([1]), []);
    assert.deepEqual(getDockTiers([1]), []);
    assert.equal(isDockVisible([1]), false);
    assert.deepEqual(getDockTiers(), [6, 4, 2, 1, 5, 3]);
    assert.equal(isDockVisible(), true);
  });

  it("is hidden for an empty tier list", () => {
    assert.deepEqual(getDockTiers([]), []);
  });

  it("filters [6, 4, 2, 1, 5, 3] in display order for every N >= 2 rollout", () => {
    for (let n = 2; n <= 6; n += 1) {
      const enabled = ALL_TIERS.slice(0, n);
      const expected = DOCK_DISPLAY_ORDER.filter((tier) => (enabled as readonly number[]).includes(tier));
      assert.deepEqual(getDockTiers(enabled), expected, `N=${n}`);
      assert.equal(getDockTiers(enabled).length, n);
      assert.equal(isDockVisible(enabled), true);
    }
  });

  it("keeps display order regardless of the order tiers were enabled in", () => {
    assert.deepEqual(getDockTiers([3, 1, 2]), [2, 1, 3]);
    assert.deepEqual(getDockTiers([1, 2, 3, 4, 5, 6]), [6, 4, 2, 1, 5, 3]);
  });

  it("labels the full dock Colaborări, Clasament, Hartă, Acasă, Mâncare, Scenă", () => {
    assert.deepEqual(
      getDockTabs(ALL_TIERS).map((tab) => tab.labelKey),
      ["dock.partners", "dock.ranks", "dock.map", "dock.home", "dock.food", "dock.stage"],
    );
    assert.deepEqual(
      getDockTabs(ALL_TIERS).map((tab) => tab.routeName),
      ["partners", "ranks", "map", "index", "food", "stage"],
    );
  });

  it("ignores unknown tier numbers", () => {
    assert.deepEqual(getDockTiers([1, 7, 99]), []);
    assert.deepEqual(getDockTiers([1, 2, 7]), [2, 1]);
  });
});

describe("tab href and route guards", () => {
  it("getTabHref returns null for disabled tabs and undefined for enabled ones", () => {
    assert.equal(getTabHref(1, [1]), undefined);
    for (const tier of [2, 3, 4, 5, 6] as const) {
      assert.equal(getTabHref(tier, [1]), null);
      assert.equal(getTabHref(tier), undefined);
    }
    assert.equal(getTabHref(2, [1, 2]), undefined);
  });

  it("normalizes deep links, groups, queries and trailing slashes", () => {
    assert.equal(normalizeRoutePath("stagebuddy://map?pin=wc"), "/map");
    assert.equal(normalizeRoutePath("/(tabs)/food/"), "/food");
    assert.equal(normalizeRoutePath("/(tabs)/index"), "/");
    assert.equal(normalizeRoutePath("Stage#live"), "/stage");
    assert.equal(normalizeRoutePath(""), "/");
  });

  it("maps paths to their owning tier", () => {
    assert.equal(getRouteTier("/"), null);
    assert.equal(getRouteTier("/map"), 2);
    assert.equal(getRouteTier("/stage/live"), 3);
    assert.equal(getRouteTier("/ranks"), 4);
    assert.equal(getRouteTier("/food/vendor/12"), 5);
    assert.equal(getRouteTier("/partners"), 6);
    assert.equal(getRouteTier("/friends"), 2);
    assert.equal(getRouteTier("/vendor-scan"), 5);
    assert.equal(getRouteTier("/mapping"), null);
  });

  it("redirects every disabled-tier deep link to / while all 6 tiers pass by default", () => {
    for (const path of ["/map", "/stage", "/ranks", "/food", "/partners", "stagebuddy://partners?id=1", "/friends", "/vendor-scan"]) {
      assert.equal(getRouteGuardRedirect(path, [1]), HOME_ROUTE, path);
      assert.equal(getRouteGuardRedirect(path), null, path);
    }
    assert.equal(HOME_ROUTE, "/");
  });

  it("allows always-on routes and enabled tiers", () => {
    for (const path of ["/", "/settings", "/notifications", "stagebuddy://create?template_id=x"]) {
      assert.equal(getRouteGuardRedirect(path), null, path);
    }
    assert.equal(getRouteGuardRedirect("/map", [1, 2]), null);
    assert.equal(getRouteGuardRedirect("/stage", [1, 2]), "/");
  });
});

describe("modal and notification tier filters", () => {
  it("required_tier 0 is always visible; others need their tier enabled", () => {
    assert.equal(isRequiredTierVisible(0, [1]), true);
    assert.equal(isRequiredTierVisible(1, [1]), true);
    assert.equal(isRequiredTierVisible(3, [1]), false);
    assert.equal(isRequiredTierVisible(3, [1, 2, 3]), true);
    assert.equal(isRequiredTierVisible(3), true);
  });

  it("filterByRequiredTier keeps only reachable rows in order", () => {
    const rows = [
      { id: "safety", required_tier: 0 },
      { id: "stage", required_tier: 3 },
      { id: "video", required_tier: 1 },
      { id: "collab", required_tier: 6 },
    ];
    assert.deepEqual(filterByRequiredTier(rows, [1]).map((row) => row.id), ["safety", "video"]);
    assert.deepEqual(filterByRequiredTier(rows, [1, 3]).map((row) => row.id), ["safety", "stage", "video"]);
    assert.deepEqual(filterByRequiredTier(rows).map((row) => row.id), ["safety", "stage", "video", "collab"]);
  });

  it("hides the Notificări chip strip while at most one category is reachable", () => {
    assert.deepEqual(getNotificationChips([1]), []);
    assert.deepEqual(getNotificationChips([1, 2]), []);
    assert.deepEqual(getNotificationChips([1, 2, 3]), ["all", "stage", "video"]);
    assert.deepEqual(getNotificationChips(), ["all", "stage", "collab", "food", "leaderboard", "video"]);
  });

  it("shows only tier-reachable Setări rows", () => {
    assert.deepEqual(getVisibleSettingKeys([1]), ["locale", "theme_mode", "is_public_account"]);
    assert.deepEqual(getVisibleSettingKeys(), [
      "notif_stages_concerts",
      "notif_brand_collabs",
      "notif_food_offers",
      "locale",
      "theme_mode",
      "share_location_on_map",
      "is_public_account",
    ]);
  });

  it("drops campaign_id unless Colaborări (Tier 6) is enabled", () => {
    assert.equal(resolveCampaignId("cmp-1", [1]), null);
    assert.equal(resolveCampaignId("cmp-1", [1, 2, 3, 4, 5]), null);
    assert.equal(resolveCampaignId("cmp-1"), "cmp-1");
    assert.equal(resolveCampaignId(undefined, ALL_TIERS), null);
    assert.equal(resolveCampaignId("", ALL_TIERS), null);
  });
});
