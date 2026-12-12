import {
  DEFAULT_THEME_MODE,
  THEMES,
  getThemeTokens,
  isDockVisible,
  type ThemeMode,
  type ThemeTokens,
} from "../../../../../packages/shared/src/index.ts";

export { DEFAULT_THEME_MODE, THEMES, getThemeTokens };
export type { ThemeMode, ThemeTokens };

const HASH_PREFIX = String.fromCharCode(35);

export const FOOD_GEOMETRY = {
  headerPaddingHorizontal: 18,
  vendorCardRadius: 20,
  skuTileRadius: 18,
  searchHeight: 46,
  searchRadius: 9999,
  cuisinePillRadius: 9999,
  addBtnSize: 38,
  addBtnHitSlop: 6,
  stickyCartHeight: 56,
  stickyCartClearance: 76,
  floatingDockHeight: 68,
  floatingDockBottomOffset: 8,
  qrModuleCount: 45,
  qrMinQuietZoneModules: 4,
  qrMinQuietZonePt: 24,
  hourColorBarHeightPt: 10,
  totpPeriodSeconds: 15,
  loadSheddingThresholdMin: 35,
  loadSheddingMaxWaitMin: 8,
  loadSheddingMaxStalls: 3,
  cardHoldWindowSeconds: 180,
  thumbsUpCloseDelayMs: 600,
  maxSafetyPhotoBytes: 300 * 1024,
} as const;

export interface FoodSemanticPalette {
  readonly tokens: ThemeTokens;
  readonly mode: ThemeMode;
  readonly isLight: boolean;
  readonly borderWidth: number;
  readonly pureWhite: string;
  readonly pureBlack: string;
  readonly darkInk: string;
  readonly obsidianInk: string;
  /** Exclusively White Island QR Pass: always black on pure white in every theme. */
  readonly whiteIslandBg: string;
  readonly whiteIslandInk: string;
  readonly qrWindowBadgeBg: string;
  readonly qrWindowBadgeInk: string;
  readonly skuTileBg: string;
  readonly skuTileBorder: string;
  readonly skuTileInk: string;
  readonly skuTileMutedInk: string;
  readonly discountPillBg: string;
  readonly discountPillInk: string;
  readonly addBtnGradient: readonly [string, string];
  readonly addBtnInk: string;
  readonly primaryCtaGradient: readonly [string, string];
  readonly primaryCtaInk: string;
  readonly lock18Bg: string;
  readonly lock18Ink: string;
  readonly lock18Border: string;
  readonly surgeBg: string;
  readonly surgeInk: string;
  readonly fastBadgeBg: string;
  readonly fastBadgeInk: string;
  readonly wellnessBg: string;
  readonly wellnessInk: string;
  readonly wellnessBorder: string;
  readonly medicalCtaBg: string;
  readonly medicalCtaInk: string;
  readonly modalBackdrop: string;
  readonly hourBarSwatches: readonly [string, string, string, string];
}

export function colorWithAlpha(color: string, alpha: number): string {
  const clamped = Math.max(0, Math.min(1, alpha));
  if (color.startsWith(HASH_PREFIX) && color.length === 7) {
    const r = Number.parseInt(color.slice(1, 3), 16);
    const g = Number.parseInt(color.slice(3, 5), 16);
    const b = Number.parseInt(color.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${clamped})`;
  }
  return color;
}

function parseHexRgb(hex: string): readonly [number, number, number] | null {
  if (!hex.startsWith(HASH_PREFIX) || hex.length !== 7) {
    return null;
  }
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) {
    return null;
  }
  return [r, g, b];
}

function relativeLuminanceChannel(channel: number): number {
  const srgb = channel / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

export function computeContrastRatio(foregroundHex: string, backgroundHex: string): number {
  const fg = parseHexRgb(foregroundHex);
  const bg = parseHexRgb(backgroundHex);
  if (!fg || !bg) {
    return 0;
  }
  const lFg =
    0.2126 * relativeLuminanceChannel(fg[0]) +
    0.7152 * relativeLuminanceChannel(fg[1]) +
    0.0722 * relativeLuminanceChannel(fg[2]);
  const lBg =
    0.2126 * relativeLuminanceChannel(bg[0]) +
    0.7152 * relativeLuminanceChannel(bg[1]) +
    0.0722 * relativeLuminanceChannel(bg[2]);
  const lighter = Math.max(lFg, lBg);
  const darker = Math.min(lFg, lBg);
  return (lighter + 0.05) / (darker + 0.05);
}

export function getFoodSemanticPalette(
  mode: ThemeMode = DEFAULT_THEME_MODE,
): FoodSemanticPalette {
  const tokens = getThemeTokens(mode);
  const isLight = mode === "light_plum";
  const pureWhite = THEMES.light_plum.bg.canvas;
  const pureBlack = THEMES.sunlight_hbm.bg.canvas;
  const darkInk = THEMES.light_plum.text.primary;
  const obsidianInk = THEMES.night_oled.bg.canvas;

  return {
    tokens,
    mode,
    isLight,
    borderWidth: mode === "sunlight_hbm" ? 1.5 : 1,
    pureWhite,
    pureBlack,
    darkInk,
    obsidianInk,
    whiteIslandBg: pureWhite,
    whiteIslandInk: pureBlack,
    qrWindowBadgeBg: tokens.accent.gold,
    qrWindowBadgeInk: obsidianInk,
    skuTileBg: tokens.brand.plum,
    skuTileBorder: isLight ? tokens.brand.plum : tokens.border.hairline,
    skuTileInk: pureWhite,
    skuTileMutedInk: colorWithAlpha(pureWhite, 0.72),
    discountPillBg: tokens.accent.coral,
    discountPillInk: pureWhite,
    addBtnGradient: [tokens.brand.orchidEnd, tokens.brand.orchidStart],
    addBtnInk: pureWhite,
    primaryCtaGradient: [tokens.brand.orchidStart, tokens.brand.orchidEnd],
    primaryCtaInk: pureWhite,
    lock18Bg: isLight ? colorWithAlpha(tokens.accent.coral, 0.1) : colorWithAlpha(tokens.accent.coral, 0.2),
    lock18Ink: isLight ? tokens.accent.coral : pureWhite,
    lock18Border: colorWithAlpha(tokens.accent.coral, 0.35),
    surgeBg: colorWithAlpha(tokens.accent.coral, isLight ? 0.1 : 0.2),
    surgeInk: isLight ? tokens.accent.coral : pureWhite,
    fastBadgeBg: colorWithAlpha(tokens.status.positive, isLight ? 0.14 : 0.22),
    fastBadgeInk: isLight ? darkInk : tokens.status.positive,
    wellnessBg: colorWithAlpha(tokens.status.positive, isLight ? 0.1 : 0.16),
    wellnessInk: isLight ? darkInk : pureWhite,
    wellnessBorder: colorWithAlpha(tokens.status.positive, 0.45),
    medicalCtaBg: tokens.accent.coral,
    medicalCtaInk: pureWhite,
    modalBackdrop: colorWithAlpha(darkInk, 0.56),
    hourBarSwatches: [
      tokens.brand.orchidStart,
      tokens.accent.gold,
      tokens.status.positive,
      tokens.brand.navy,
    ],
  };
}

export function getFoodBottomClearance(
  enabledTiers: readonly number[],
  bottomInset: number,
  hasCartItems: boolean,
): number {
  const dockOffset = isDockVisible(enabledTiers)
    ? FOOD_GEOMETRY.floatingDockHeight + FOOD_GEOMETRY.floatingDockBottomOffset + 8
    : Math.max(bottomInset, 0);
  if (!hasCartItems) {
    return dockOffset + 24;
  }
  return dockOffset + FOOD_GEOMETRY.stickyCartClearance;
}

export function getStickyCartBottomOffset(
  enabledTiers: readonly number[],
  bottomInset: number,
): number {
  if (isDockVisible(enabledTiers)) {
    return (
      Math.max(bottomInset, 0) +
      FOOD_GEOMETRY.floatingDockHeight +
      FOOD_GEOMETRY.floatingDockBottomOffset +
      8
    );
  }
  return Math.max(bottomInset, 12);
}
