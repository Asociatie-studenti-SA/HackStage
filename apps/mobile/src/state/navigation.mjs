import {
  COPY_DICTIONARY,
  DEFAULT_LOCALE,
  DEFAULT_THEME_MODE,
  DOCK_DISPLAY_ORDER,
  ENABLED_TIERS,
  getThemeTokens,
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

export const TAB_SCREEN_DEFINITIONS = Object.freeze([
  Object.freeze({
    tier: 6,
    routeName: "partners",
    hrefPath: "/partners",
    iconName: "handshake",
    label: Object.freeze({
      ro: COPY_DICTIONARY.ro.tabs.partners,
      en: COPY_DICTIONARY.en.tabs.partners,
    }),
  }),
  Object.freeze({
    tier: 4,
    routeName: "ranks",
    hrefPath: "/ranks",
    iconName: "trophy",
    label: Object.freeze({
      ro: COPY_DICTIONARY.ro.tabs.ranks,
      en: COPY_DICTIONARY.en.tabs.ranks,
    }),
  }),
  Object.freeze({
    tier: 2,
    routeName: "map",
    hrefPath: "/map",
    iconName: "map",
    label: Object.freeze({
      ro: COPY_DICTIONARY.ro.tabs.map,
      en: COPY_DICTIONARY.en.tabs.map,
    }),
  }),
  Object.freeze({
    tier: 1,
    routeName: "index",
    hrefPath: "/",
    iconName: "home",
    label: Object.freeze({
      ro: COPY_DICTIONARY.ro.tabs.index,
      en: COPY_DICTIONARY.en.tabs.index,
    }),
  }),
  Object.freeze({
    tier: 5,
    routeName: "food",
    hrefPath: "/food",
    iconName: "utensils",
    label: Object.freeze({
      ro: COPY_DICTIONARY.ro.tabs.food,
      en: COPY_DICTIONARY.en.tabs.food,
    }),
  }),
  Object.freeze({
    tier: 3,
    routeName: "stage",
    hrefPath: "/stage",
    iconName: "mic",
    label: Object.freeze({
      ro: COPY_DICTIONARY.ro.tabs.stage,
      en: COPY_DICTIONARY.en.tabs.stage,
    }),
  }),
]);

const TAB_BY_TIER = new Map(TAB_SCREEN_DEFINITIONS.map((tab) => [tab.tier, tab]));

const ROUTE_REQUIRED_TIER = new Map([
  ["", 1],
  ["/", 1],
  ["/index", 1],
  ["/create", 1],
  ["/map", 2],
  ["/friends", 2],
  ["/stage", 3],
  ["/ranks", 4],
  ["/food", 5],
  ["/vendor-scan", 5],
  ["/partners", 6],
  ["/settings", 0],
  ["/notifications", 0],
]);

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
  if (tier === 0) {
    return true;
  }
  const normalized = normalizeEnabledTiers(enabledTiers);
  return normalized.includes(tier);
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
  const enabledTabs = getEnabledTabsInDisplayOrder(enabledTiers);
  if (enabledTabs.length <= 1) {
    return [];
  }
  return enabledTabs;
}

export function shouldRenderFloatingDock(enabledTiers = ENABLED_TIERS) {
  return getVisibleDockTabs(enabledTiers).length >= 2;
}

export function getTabScreenHref(tier, enabledTiers = ENABLED_TIERS) {
  return isTierEnabled(tier, enabledTiers) ? undefined : null;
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
    return { normalizedPath: "/", params: {} };
  }
  const trimmed = rawPathOrUrl.trim();
  if (!trimmed) {
    return { normalizedPath: "/", params: {} };
  }

  const [beforeHash] = trimmed.split("#");
  const queryIndex = beforeHash.indexOf("?");
  const rawLocation = queryIndex >= 0 ? beforeHash.slice(0, queryIndex) : beforeHash;
  const rawQuery = queryIndex >= 0 ? beforeHash.slice(queryIndex + 1) : "";

  const params = {};
  if (rawQuery) {
    const searchParams = new URLSearchParams(rawQuery);
    for (const [key, value] of searchParams.entries()) {
      params[key] = value;
    }
  }

  let pathPart = rawLocation;
  const schemeMatch = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/(.*)$/.exec(pathPart);
  if (schemeMatch) {
    pathPart = schemeMatch[1];
  }

  if (!pathPart.startsWith("/")) {
    pathPart = `/${pathPart}`;
  }

  const segments = pathPart
    .split("/")
    .filter((segment) => segment.length > 0 && segment !== "(tabs)");

  const normalizedPath = segments.length === 0 ? "/" : `/${segments.join("/")}`;
  return { normalizedPath, params };
}

export function getRequiredTierForPath(rawPathOrUrl) {
  const { normalizedPath } = parseDeepLinkTarget(rawPathOrUrl);
  const directMatch = ROUTE_REQUIRED_TIER.get(normalizedPath);
  if (directMatch !== undefined) {
    return directMatch;
  }

  const firstSegment = `/${normalizedPath.split("/").filter(Boolean)[0] ?? ""}`;
  const segmentMatch = ROUTE_REQUIRED_TIER.get(firstSegment);
  if (segmentMatch !== undefined) {
    return segmentMatch;
  }

  return -1;
}

export function evaluateDeepLinkGuard(rawPathOrUrl, enabledTiers = ENABLED_TIERS) {
  const normalizedTiers = normalizeEnabledTiers(enabledTiers);
  const { normalizedPath, params } = parseDeepLinkTarget(rawPathOrUrl);
  const requiredTier = getRequiredTierForPath(normalizedPath);
  const rawCampaignId =
    typeof params.campaign_id === "string" && params.campaign_id.trim().length > 0
      ? params.campaign_id.trim()
      : null;

  if (requiredTier === 0) {
    return {
      allowed: true,
      requiredTier,
      redirectTo: null,
      normalizedPath,
      sanitizedParams: { campaign_id: null },
    };
  }

  if (requiredTier > 0 && normalizedTiers.includes(requiredTier)) {
    const canKeepCampaignId = normalizedTiers.includes(6);
    return {
      allowed: true,
      requiredTier,
      redirectTo: null,
      normalizedPath,
      sanitizedParams: {
        campaign_id: canKeepCampaignId ? rawCampaignId : null,
      },
    };
  }

  return {
    allowed: false,
    requiredTier,
    redirectTo: "/",
    normalizedPath,
    sanitizedParams: { campaign_id: null },
  };
}

export function filterByEnabledTiers(items, enabledTiers = ENABLED_TIERS) {
  if (!Array.isArray(items)) {
    return [];
  }
  const normalizedTiers = normalizeEnabledTiers(enabledTiers);
  return items.filter(
    (item) => item && (item.required_tier === 0 || normalizedTiers.includes(item.required_tier)),
  );
}

export function resolveOnBrandPalette(themeMode = DEFAULT_THEME_MODE, tokens = getThemeTokens(themeMode)) {
  const isLight = themeMode === "light_plum";
  return {
    onBrandTextColor: isLight ? tokens.bg.surface : tokens.text.primary,
    activePillBgColor: isLight ? tokens.bg.surface : tokens.text.primary,
    activeIconColor: isLight ? tokens.brand.orchidText : tokens.brand.orchidStart,
  };
}
