import type { Locale, ThemeMode, ThemeTokens } from "./sharedFallback.mjs";

export type TabRouteName = "partners" | "ranks" | "map" | "index" | "food" | "stage";
export type TabIconName = "handshake" | "trophy" | "map" | "home" | "utensils" | "mic";

export interface DockTabConfig {
  readonly tier: 1 | 2 | 3 | 4 | 5 | 6;
  readonly routeName: TabRouteName;
  readonly hrefPath: string;
  readonly iconName: TabIconName;
  readonly label: {
    readonly ro: string;
    readonly en: string;
  };
}

export interface DockGeometry {
  readonly heightPt: number;
  readonly borderRadiusPt: number;
  readonly sideInsetPt: number;
  readonly bottomInsetOffsetPt: number;
  readonly horizontalPaddingPt: number;
  readonly activeIconBoxSizePt: number;
  readonly activeIconBoxRadiusPt: number;
  readonly labelFontSizePt: number;
  readonly labelLineHeightPt: number;
  readonly maxFontSizeMultiplier: number;
  readonly inactiveOpacity: number;
}

export interface ParsedDeepLinkTarget {
  readonly normalizedPath: string;
  readonly params: Readonly<Record<string, string>>;
}

export interface DeepLinkGuardResult {
  readonly allowed: boolean;
  readonly requiredTier: number;
  readonly redirectTo: "/" | null;
  readonly normalizedPath: string;
  readonly sanitizedParams: {
    readonly campaign_id: string | null;
  };
}

export interface TierGatedItem {
  readonly required_tier: number;
}

export interface OnBrandPalette {
  readonly onBrandTextColor: string;
  readonly activePillBgColor: string;
  readonly activeIconColor: string;
}

export declare const INITIAL_TAB_ROUTE: "index";
export declare const DOCK_GEOMETRY: DockGeometry;
export declare const TAB_SCREEN_DEFINITIONS: readonly DockTabConfig[];

export declare function normalizeEnabledTiers(tiers?: readonly number[]): readonly number[];
export declare function isTierEnabled(tier: number, enabledTiers?: readonly number[]): boolean;
export declare function getEnabledTabsInDisplayOrder(enabledTiers?: readonly number[]): DockTabConfig[];
export declare function getVisibleDockTabs(enabledTiers?: readonly number[]): DockTabConfig[];
export declare function shouldRenderFloatingDock(enabledTiers?: readonly number[]): boolean;
export declare function getTabScreenHref(tier: number, enabledTiers?: readonly number[]): undefined | null;
export declare function getTabLabel(tab: DockTabConfig, locale?: Locale): string;
export declare function getDockSlotWidth(containerWidthPt: number, visibleTabCount: number): number;
export declare function parseDeepLinkTarget(rawPathOrUrl: string): ParsedDeepLinkTarget;
export declare function getRequiredTierForPath(rawPathOrUrl: string): number;
export declare function evaluateDeepLinkGuard(
  rawPathOrUrl: string,
  enabledTiers?: readonly number[],
): DeepLinkGuardResult;
export declare function filterByEnabledTiers<T extends TierGatedItem>(
  items: readonly T[],
  enabledTiers?: readonly number[],
): T[];
export declare function resolveOnBrandPalette(
  themeMode?: ThemeMode,
  tokens?: ThemeTokens,
): OnBrandPalette;
