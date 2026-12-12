import {
  DEFAULT_THEME_MODE,
  THEMES,
  getThemeTokens,
  isDockVisible,
  type ThemeMode,
  type ThemeTokens,
} from "../../../../../packages/shared/src/index.ts";
import type { OverviewPlatformId, VideoBoardPlatform } from "./types.ts";

export { DEFAULT_THEME_MODE, THEMES, getThemeTokens };
export type { ThemeMode, ThemeTokens };

const HASH_PREFIX = String.fromCharCode(35);

export const RANKS_GEOMETRY = {
  headerPaddingHorizontal: 18,
  cardRadius: 24,
  segmentTrackRadius: 14,
  segmentTrackHeight: 44,
  platformBadgeSize: 44,
  platformBadgeRadius: 14,
  medalSize: 28,
  rowMinHeight: 60,
  thumbWidth: 27,
  thumbHeight: 48,
  thumbRadius: 6,
  stickyFooterHeight: 56,
  stickyFooterListClearance: 72,
  drillDownHeaderMinHeight: 84,
  skeletonPulseMs: 1400,
  floatingDockHeight: 68,
  floatingDockBottomOffset: 8,
  first100CutoffRank: 100,
} as const;

export interface PlatformBadgeStyle {
  readonly bg: string;
  readonly ink: string;
  readonly shortCode: string;
}

export interface RanksSemanticPalette {
  readonly tokens: ThemeTokens;
  readonly isLight: boolean;
  readonly borderWidth: number;
  readonly pureWhite: string;
  readonly darkInk: string;
  readonly medalInk: string;
  readonly medalGoldBg: string;
  readonly medalSilverBg: string;
  readonly medalBronzeBg: string;
  readonly onPlumPrimary: string;
  readonly onPlumSecondary: string;
  readonly onPlumDivider: string;
  readonly onPlumWell: string;
  readonly onBrandCta: string;
  readonly publicitateBg: string;
  readonly publicitateInk: string;
  readonly publicitateBorder: string;
  readonly first100Bg: string;
  readonly first100Ink: string;
  readonly adultBadgeBg: string;
  readonly adultBadgeInk: string;
  readonly quarantineBg: string;
  readonly quarantineInk: string;
  readonly deltaPositiveInk: string;
  readonly stickyFooterBg: string;
  readonly stickyFooterBorder: string;
  readonly modalBackdrop: string;
  readonly platformBadges: Readonly<Record<OverviewPlatformId | VideoBoardPlatform, PlatformBadgeStyle>>;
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

export function getRanksSemanticPalette(
  mode: ThemeMode = DEFAULT_THEME_MODE,
): RanksSemanticPalette {
  const tokens = getThemeTokens(mode);
  const isLight = mode === "light_plum";
  const pureWhite = THEMES.sunlight_hbm.text.primary;
  const darkInk = THEMES.light_plum.text.primary;
  const obsidianBg = THEMES.night_oled.bg.canvas;

  return {
    tokens,
    isLight,
    borderWidth: mode === "sunlight_hbm" ? 1.5 : 1,
    pureWhite,
    darkInk,
    medalInk: darkInk,
    medalGoldBg: tokens.accent.gold,
    medalSilverBg: tokens.accent.silver,
    medalBronzeBg: tokens.accent.bronze,
    onPlumPrimary: pureWhite,
    onPlumSecondary: colorWithAlpha(pureWhite, 0.82),
    onPlumDivider: colorWithAlpha(pureWhite, isLight ? 0.14 : 0.12),
    onPlumWell: colorWithAlpha(pureWhite, 0.14),
    onBrandCta: pureWhite,
    publicitateBg: isLight ? tokens.status.warning : colorWithAlpha(tokens.status.warning, 0.16),
    publicitateInk: isLight ? darkInk : tokens.status.warning,
    publicitateBorder: tokens.status.warning,
    first100Bg: isLight ? tokens.status.positive : colorWithAlpha(tokens.status.positive, 0.16),
    first100Ink: isLight ? darkInk : tokens.status.positive,
    adultBadgeBg: tokens.accent.coral,
    adultBadgeInk: pureWhite,
    quarantineBg: tokens.bg.sunken,
    quarantineInk: tokens.text.secondary,
    deltaPositiveInk: tokens.status.positive,
    stickyFooterBg: tokens.brand.navy,
    stickyFooterBorder: tokens.border.hairline,
    modalBackdrop: colorWithAlpha(darkInk, 0.56),
    platformBadges: {
      instagram: { bg: tokens.brand.orchidEnd, ink: pureWhite, shortCode: "IG" },
      ig_pro: { bg: tokens.brand.orchidEnd, ink: pureWhite, shortCode: "IG" },
      tiktok: { bg: obsidianBg, ink: pureWhite, shortCode: "TT" },
      youtube: { bg: tokens.accent.coral, ink: pureWhite, shortCode: "YT" },
      in_app: { bg: tokens.brand.orchidStart, ink: pureWhite, shortCode: "SB" },
      facebook: { bg: tokens.brand.navy, ink: pureWhite, shortCode: "FB" },
      fb_pro: { bg: tokens.brand.navy, ink: pureWhite, shortCode: "FB" },
      map_explorers: { bg: tokens.status.positive, ink: darkInk, shortCode: "MAP" },
    },
  };
}

export function getRanksBottomClearance(
  enabledTiers: readonly number[],
  bottomInset: number,
  includeStickyFooter: boolean,
): number {
  const dockOffset = isDockVisible(enabledTiers)
    ? RANKS_GEOMETRY.floatingDockHeight + RANKS_GEOMETRY.floatingDockBottomOffset + 8
    : Math.max(bottomInset, 0);
  if (!includeStickyFooter) {
    return dockOffset + 20;
  }
  return Math.max(RANKS_GEOMETRY.stickyFooterListClearance, dockOffset + RANKS_GEOMETRY.stickyFooterListClearance);
}

export function getStickyFooterBottomOffset(
  enabledTiers: readonly number[],
  bottomInset: number,
): number {
  if (isDockVisible(enabledTiers)) {
    return (
      Math.max(bottomInset, 0) +
      RANKS_GEOMETRY.floatingDockHeight +
      RANKS_GEOMETRY.floatingDockBottomOffset +
      8
    );
  }
  return Math.max(bottomInset, 12);
}
