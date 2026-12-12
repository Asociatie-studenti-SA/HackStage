import {
  COPY_DICTIONARY,
  DEFAULT_LOCALE,
  DEFAULT_THEME_MODE,
  DOCK_DISPLAY_ORDER,
  ENABLED_TIERS,
  HOME_ROUTE,
  TAB_DEFINITIONS,
  filterByRequiredTier,
  getDockTabs,
  getRouteGuardRedirect,
  getRouteTier,
  getTabHref,
  getThemeTokens,
  isRequiredTierVisible,
  normalizeRoutePath,
  resolveCampaignId,
} from "./sharedFallback.mjs";

export const INITIAL_TAB_ROUTE = "index";

export const DOCK_GEOMETRY = Object.freeze({
  heightPt: 68,
  borderRadiusPt: 28,
  sideInsetPt: 12,
  bottomInsetOffsetPt: 8,
  horizontalPaddingPt: 6,
  activeIconBoxSizePt: 44,
  activeIconBoxRadiusPt: 14,
  labelFontSizePt: 10,
  labelLineHeightPt: 14,
  maxFontSizeMultiplier: 1.15,
  inactiveOpacity: 0.94,
});

const ICON_BY_TIER = Object.freeze({
  1: "home",
  2: "map",
  3: "mic",
  4: "trophy",
  5: "utensils",
  6: "handshake",
});

export const TAB_SCREEN_DEFINITIONS = Object.freeze(
  DOCK_DISPLAY_ORDER.map((tier) => {
    const def = TAB_DEFINITIONS[tier];
    return Object.freeze({
      tier,
      routeName: def.routeName,
      hrefPath: def.path,
      iconName: ICON_BY_TIER[tier],
      label: Object.freeze({
        ro: COPY_DICTIONARY.ro.tabs[def.routeName],
        en: COPY_DICTIONARY.en.tabs[def.routeName],
      }),
    });
  }),
);

const TAB_BY_TIER = new Map(TAB_SCREEN_DEFINITIONS.map((tab) => [tab.tier, tab]));

export function normalizeEnabledTiers(tiers) {
  if (!Array.isArray(tiers) || tiers.length === 0) {
    return ENABLED_TIERS;
  }
  const seen = new Set();
  const normalized = [];
  for (const tier of tiers) {
    if (Number.isInteger(tier) && tier >= 1 && tier <= 6 && !seen.has(tier)) {
      seen.add(tier);
      normalized.push(tier);
    }
  }
  if (!seen.has(1)) {
    normalized.unshift(1);
  }
  return Object.freeze(normalized);
}

export function isTierEnabled(tier, enabledTiers = ENABLED_TIERS) {
  const normalized = normalizeEnabledTiers(enabledTiers);
  return isRequiredTierVisible(tier, normalized);
}

export function getEnabledTabsInDisplayOrder(enabledTiers = ENABLED_TIERS) {
  const normalized = normalizeEnabledTiers(enabledTiers);
  const result = [];
  for (const tier of DOCK_DISPLAY_ORDER) {
    if (normalized.includes(tier)) {
      const tab = TAB_BY_TIER.get(tier);
      if (tab) {
        result.push(tab);
      }
    }
  }
  return result;
}

export function getVisibleDockTabs(enabledTiers = ENABLED_TIERS) {
  const normalized = normalizeEnabledTiers(enabledTiers);
  return getDockTabs(normalized).map((sharedTab) => TAB_BY_TIER.get(sharedTab.tier));
}

export function shouldRenderFloatingDock(enabledTiers = ENABLED_TIERS) {
  return getVisibleDockTabs(enabledTiers).length >= 2;
}

export function getTabScreenHref(tier, enabledTiers = ENABLED_TIERS) {
  const normalized = normalizeEnabledTiers(enabledTiers);
  return getTabHref(tier, normalized);
}

export function getTabLabel(tab, locale = DEFAULT_LOCALE) {
  return locale === "en" ? tab.label.en : tab.label.ro;
}

export function getDockSlotWidth(containerWidthPt, visibleTabCount) {
  if (!Number.isFinite(containerWidthPt) || containerWidthPt <= 0 || visibleTabCount <= 0) {
    return 0;
  }
  const pillWidth =
    containerWidthPt - DOCK_GEOMETRY.sideInsetPt * 2 - DOCK_GEOMETRY.horizontalPaddingPt * 2;
  return Math.max(0, pillWidth / visibleTabCount);
}

export function parseDeepLinkTarget(rawPathOrUrl) {
  if (typeof rawPathOrUrl !== "string") {
    return { normalizedPath: HOME_ROUTE, params: {} };
  }
  const trimmed = rawPathOrUrl.trim();
  if (!trimmed) {
    return { normalizedPath: HOME_ROUTE, params: {} };
  }

  const [beforeHash] = trimmed.split("#");
  const queryIndex = beforeHash.indexOf("?");
  const rawQuery = queryIndex >= 0 ? beforeHash.slice(queryIndex + 1) : "";

  const params = {};
  if (rawQuery) {
    const searchParams = new URLSearchParams(rawQuery);
    for (const [key, value] of searchParams.entries()) {
      params[key] = value;
    }
  }

  return {
    normalizedPath: normalizeRoutePath(beforeHash),
    params,
  };
}

export function getRequiredTierForPath(rawPathOrUrl) {
  const { normalizedPath } = parseDeepLinkTarget(rawPathOrUrl);
  const sharedTier = getRouteTier(normalizedPath);
  if (sharedTier !== null) {
    return sharedTier;
  }
  if (
    normalizedPath === "/" ||
    normalizedPath === "/create"
  ) {
    return 1;
  }
  if (normalizedPath === "/settings" || normalizedPath === "/notifications") {
    return 0;
  }
  return 0;
}

export function evaluateDeepLinkGuard(rawPathOrUrl, enabledTiers = ENABLED_TIERS) {
  const normalizedTiers = normalizeEnabledTiers(enabledTiers);
  const { normalizedPath, params } = parseDeepLinkTarget(rawPathOrUrl);
  const redirectTo = getRouteGuardRedirect(normalizedPath, normalizedTiers);
  const requiredTier = getRequiredTierForPath(normalizedPath);
  const rawCampaignId =
    typeof params.campaign_id === "string" && params.campaign_id.trim().length > 0
      ? params.campaign_id.trim()
      : null;

  if (redirectTo !== null) {
    return {
      allowed: false,
      requiredTier,
      redirectTo,
      normalizedPath,
      sanitizedParams: { campaign_id: null },
    };
  }

  return {
    allowed: true,
    requiredTier,
    redirectTo: null,
    normalizedPath,
    sanitizedParams: {
      campaign_id: resolveCampaignId(rawCampaignId, normalizedTiers),
    },
  };
}

export function filterByEnabledTiers(items, enabledTiers = ENABLED_TIERS) {
  if (!Array.isArray(items)) {
    return [];
  }
  const normalizedTiers = normalizeEnabledTiers(enabledTiers);
  return filterByRequiredTier(items, normalizedTiers);
}

export function resolveOnBrandPalette(themeMode = DEFAULT_THEME_MODE, tokens = getThemeTokens(themeMode)) {
  const isLight = themeMode === "light_plum";
  return {
    onBrandTextColor: isLight ? tokens.bg.surface : tokens.text.primary,
    activePillBgColor: isLight ? tokens.bg.surface : tokens.text.primary,
    activeIconColor: isLight ? tokens.brand.orchidText : tokens.brand.orchidStart,
  };
}
