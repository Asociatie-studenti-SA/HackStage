/**
 * ENABLED_TIERS gate (docs/SPEC.md Section 1).
 *
 * Every helper takes the enabled tier list as its last argument and defaults to
 * the shipped `ENABLED_TIERS`, so tests and the orchestrator can evaluate any
 * N = 1..6 rollout without mutating the global flag.
 */

import type { CopyKey } from "../i18n/copy.ts";
import type { NotificationCategory, UserSettings } from "../contracts/model.ts";

/** Product tiers in build order: 1 Acasă, 2 Hartă, 3 Scenă, 4 Clasament, 5 Mâncare, 6 Colaborări. */
export type Tier = 1 | 2 | 3 | 4 | 5 | 6;

/** `0` marks surfaces that never depend on a tier (support rows, safety alerts). */
export type RequiredTier = 0 | Tier;

export const ENABLED_TIERS: readonly number[] = Object.freeze([1, 2, 3, 4, 5, 6]);

export const DOCK_DISPLAY_ORDER: readonly Tier[] = Object.freeze([6, 4, 2, 1, 5, 3] as const);

export const HOME_ROUTE = "/";

export interface TabDefinition {
  readonly tier: Tier;
  /** expo-router file name under `app/(tabs)/`. */
  readonly routeName: string;
  readonly path: string;
  readonly labelKey: CopyKey;
}

export const TAB_DEFINITIONS: Readonly<Record<Tier, TabDefinition>> = Object.freeze({
  1: { tier: 1, routeName: "index", path: HOME_ROUTE, labelKey: "dock.home" },
  2: { tier: 2, routeName: "map", path: "/map", labelKey: "dock.map" },
  3: { tier: 3, routeName: "stage", path: "/stage", labelKey: "dock.stage" },
  4: { tier: 4, routeName: "ranks", path: "/ranks", labelKey: "dock.ranks" },
  5: { tier: 5, routeName: "food", path: "/food", labelKey: "dock.food" },
  6: { tier: 6, routeName: "partners", path: "/partners", labelKey: "dock.partners" },
});

/** Non-tab screens that belong to a tier and must be guarded like its tab. */
const TIER_SCOPED_SCREENS: ReadonlyArray<{ readonly path: string; readonly tier: Tier }> = [
  { path: "/friends", tier: 2 },
  { path: "/vendor-scan", tier: 5 },
];

const GUARDED_PATHS: ReadonlyArray<{ readonly path: string; readonly tier: Tier }> = [
  ...DOCK_DISPLAY_ORDER.filter((tier) => tier !== 1).map((tier) => ({
    path: TAB_DEFINITIONS[tier].path,
    tier,
  })),
  ...TIER_SCOPED_SCREENS,
];

export function isTierEnabled(tier: number, enabledTiers: readonly number[] = ENABLED_TIERS): boolean {
  return enabledTiers.includes(tier);
}

/** Visibility rule shared by Setări rows, Notificări chips and notification rows. */
export function isRequiredTierVisible(
  requiredTier: number,
  enabledTiers: readonly number[] = ENABLED_TIERS,
): boolean {
  return requiredTier === 0 || enabledTiers.includes(requiredTier);
}

export function filterByRequiredTier<T extends { readonly required_tier: number }>(
  items: readonly T[],
  enabledTiers: readonly number[] = ENABLED_TIERS,
): T[] {
  return items.filter((item) => isRequiredTierVisible(item.required_tier, enabledTiers));
}

/**
 * Tabs rendered in the floating pill dock, in `DOCK_DISPLAY_ORDER`.
 * Returns `[]` when fewer than two tabs are enabled: the dock is hidden, never stubbed.
 */
export function getDockTabs(enabledTiers: readonly number[] = ENABLED_TIERS): TabDefinition[] {
  const tabs = DOCK_DISPLAY_ORDER.filter((tier) => enabledTiers.includes(tier)).map(
    (tier) => TAB_DEFINITIONS[tier],
  );
  return tabs.length >= 2 ? tabs : [];
}

export function getDockTiers(enabledTiers: readonly number[] = ENABLED_TIERS): Tier[] {
  return getDockTabs(enabledTiers).map((tab) => tab.tier);
}

export function isDockVisible(enabledTiers: readonly number[] = ENABLED_TIERS): boolean {
  return getDockTabs(enabledTiers).length > 0;
}

/** Value for `<Tabs.Screen options={{ href }}>`: `undefined` keeps the tab, `null` removes it. */
export function getTabHref(tier: Tier, enabledTiers: readonly number[] = ENABLED_TIERS): undefined | null {
  return enabledTiers.includes(tier) ? undefined : null;
}

/** Reduces `stagebuddy://map?x=1`, `/(tabs)/map/` or `map#top` to `/map`. */
export function normalizeRoutePath(pathOrUrl: string): string {
  const withoutScheme = pathOrUrl.trim().replace(/^stagebuddy:\/\//i, "");
  const withoutQuery = withoutScheme.split(/[?#]/, 1)[0] ?? "";
  const segments = withoutQuery
    .split("/")
    .filter((segment) => segment !== "" && !/^\(.+\)$/.test(segment));
  if (segments.length > 0 && segments[segments.length - 1] === "index") segments.pop();
  return `/${segments.join("/")}`.toLowerCase();
}

/** Tier owning a path, or `null` for routes that are always reachable (Acasă, Setări, Notificări...). */
export function getRouteTier(pathOrUrl: string): Tier | null {
  const path = normalizeRoutePath(pathOrUrl);
  const match = GUARDED_PATHS.find(
    (entry) => path === entry.path || path.startsWith(`${entry.path}/`),
  );
  return match ? match.tier : null;
}

/** Deep-link entry guard: returns `"/"` when the target belongs to a disabled tier, else `null`. */
export function getRouteGuardRedirect(
  pathOrUrl: string,
  enabledTiers: readonly number[] = ENABLED_TIERS,
): typeof HOME_ROUTE | null {
  const tier = getRouteTier(pathOrUrl);
  return tier === null || enabledTiers.includes(tier) ? null : HOME_ROUTE;
}

/** `campaign_id` is only honoured while Colaborări (Tier 6) is live; otherwise it is dropped. */
export function resolveCampaignId(
  campaignId: string | null | undefined,
  enabledTiers: readonly number[] = ENABLED_TIERS,
): string | null {
  return enabledTiers.includes(6) && campaignId ? campaignId : null;
}

export const NOTIFICATION_CATEGORY_TIER: Readonly<Record<NotificationCategory, RequiredTier>> =
  Object.freeze({
    video: 1,
    stage: 3,
    leaderboard: 4,
    food: 5,
    collab: 6,
    safety: 0,
  });

/** Filter chips in display order; `safety` is never a chip because it always shows under "Toate". */
const NOTIFICATION_CHIP_ORDER: readonly Exclude<NotificationCategory, "safety">[] = [
  "stage",
  "collab",
  "food",
  "leaderboard",
  "video",
];

export type NotificationChip = "all" | Exclude<NotificationCategory, "safety">;

/**
 * Category chips for Notificări. Returns `[]` (strip hidden) when at most one
 * category is reachable, otherwise `["all", ...enabled categories]`.
 */
export function getNotificationChips(enabledTiers: readonly number[] = ENABLED_TIERS): NotificationChip[] {
  const categories = NOTIFICATION_CHIP_ORDER.filter((category) =>
    isRequiredTierVisible(NOTIFICATION_CATEGORY_TIER[category], enabledTiers),
  );
  return categories.length > 1 ? ["all", ...categories] : [];
}

export type SettingKey = keyof Omit<UserSettings, "user_id" | "updated_at" | "expo_push_token">;

/** Tier each Setări row depends on; rows for disabled tiers are not rendered. */
export const SETTING_REQUIRED_TIER: Readonly<Record<SettingKey, RequiredTier>> = Object.freeze({
  notif_stages_concerts: 3,
  notif_brand_collabs: 6,
  notif_food_offers: 5,
  locale: 0,
  theme_mode: 0,
  share_location_on_map: 2,
  is_public_account: 1,
});

export function getVisibleSettingKeys(enabledTiers: readonly number[] = ENABLED_TIERS): SettingKey[] {
  return (Object.keys(SETTING_REQUIRED_TIER) as SettingKey[]).filter((key) =>
    isRequiredTierVisible(SETTING_REQUIRED_TIER[key], enabledTiers),
  );
}
