import {
  DEFAULT_THEME_MODE,
  THEMES,
  getThemeTokens,
  isDockVisible,
  type ThemeMode,
  type ThemeTokens,
} from "../../../../../packages/shared/src/index.ts";
import type { BrandLogoPlateVariant } from "./contracts.ts";

export { DEFAULT_THEME_MODE, THEMES, getThemeTokens };
export type { ThemeMode, ThemeTokens };

const HASH_PREFIX = String.fromCharCode(35);

export const PARTNERS_GEOMETRY = {
  headerPaddingHorizontal: 18,
  cardRadius: 20,
  cerinteWellRadius: 14,
  cerinteWellPadding: 12,
  sponsorPlateSize: 44,
  sponsorPlateRadius: 12,
  ctaClaimWidthPt: 306,
  ctaClaimHeightPt: 52,
  stretchButtonHeightPt: 44,
  escrowDrawerHeightPt: 136,
  drawerAnimMs: 240,
  skeletonPulseMs: 1400,
  ytBioSheetDetentRatio: 0.6,
  ytSoftTargetMs: 500,
  ytRetryCeilingMs: 2500,
  floatingDockHeight: 68,
  floatingDockBottomOffset: 8,
} as const;

export interface PartnerSpringPreset {
  readonly mass: number;
  readonly stiffness: number;
  readonly damping: number;
}

export const PARTNER_SPRINGS = {
  sheetPresent: { mass: 1, stiffness: 380, damping: 31.2 },
  sheetDismiss: { mass: 1, stiffness: 450, damping: 38.0 },
  cardPress: { mass: 1, stiffness: 500, damping: 35.0 },
  effectsDefault: { mass: 1, stiffness: 800, damping: 56.6 },
} as const satisfies Record<string, PartnerSpringPreset>;

export interface SponsorPlateColors {
  readonly bg: string;
  readonly ink: string;
  readonly accent: string;
  readonly border: string;
}

export interface PartnerSemanticPalette {
  readonly tokens: ThemeTokens;
  readonly mode: ThemeMode;
  readonly isLight: boolean;
  readonly borderWidth: number;
  readonly pureWhite: string;
  readonly pureBlack: string;
  readonly darkInk: string;
  readonly obsidianInk: string;
  readonly cardBg: string;
  readonly tier2CardBg: string;
  readonly cerinteWellBg: string;
  readonly cerinteWellBorder: string;
  readonly rateHighlightInk: string;
  readonly ctaSaveBg: string;
  readonly ctaSaveInk: string;
  readonly ctaDetailsGradient: readonly [string, string];
  readonly ctaDetailsInk: string;
  readonly ctaClaimGradient: readonly [string, string];
  readonly ctaClaimInk: string;
  readonly stretchDeltaBg: string;
  readonly stretchDeltaInk: string;
  readonly badge18PlusBg: string;
  readonly badge18PlusInk: string;
  readonly escrowPositiveBg: string;
  readonly escrowPositiveInk: string;
  readonly escrowNegativeBg: string;
  readonly escrowNegativeInk: string;
  readonly escrowWarningBg: string;
  readonly escrowWarningInk: string;
  readonly modalBackdrop: string;
  readonly sponsorPlates: Readonly<Record<BrandLogoPlateVariant, SponsorPlateColors>>;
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

export function getPartnerSemanticPalette(
  mode: ThemeMode = DEFAULT_THEME_MODE,
): PartnerSemanticPalette {
  const tokens = getThemeTokens(mode);
  const isLight = mode === "light_plum";
  const pureWhite = THEMES.light_plum.bg.canvas;
  const pureBlack = THEMES.sunlight_hbm.bg.canvas;
  const darkInk = THEMES.light_plum.text.primary;
  const obsidianInk = THEMES.night_oled.bg.canvas;
  const lightSunken = THEMES.light_plum.bg.sunken;

  return {
    tokens,
    mode,
    isLight,
    borderWidth: mode === "sunlight_hbm" ? 1.5 : 1,
    pureWhite,
    pureBlack,
    darkInk,
    obsidianInk,
    cardBg: tokens.bg.surface,
    tier2CardBg: isLight ? colorWithAlpha(lightSunken, 0.45) : tokens.bg.surface,
    cerinteWellBg: tokens.bg.sunken,
    cerinteWellBorder: tokens.border.hairline,
    rateHighlightInk: isLight ? tokens.brand.orchidText : tokens.accent.gold,
    ctaSaveBg: tokens.brand.orchidSoft,
    ctaSaveInk: tokens.brand.orchidText,
    ctaDetailsGradient: [tokens.brand.orchidStart, tokens.brand.orchidEnd],
    ctaDetailsInk: pureWhite,
    ctaClaimGradient: isLight
      ? [tokens.brand.orchidStart, tokens.brand.orchidEnd]
      : [tokens.accent.gold, tokens.accent.gold],
    ctaClaimInk: isLight ? pureWhite : obsidianInk,
    stretchDeltaBg: colorWithAlpha(tokens.brand.navy, isLight ? 0.1 : 0.4),
    stretchDeltaInk: isLight ? tokens.brand.navy : tokens.text.primary,
    badge18PlusBg: colorWithAlpha(tokens.accent.coral, isLight ? 0.12 : 0.24),
    badge18PlusInk: isLight ? tokens.accent.coral : pureWhite,
    escrowPositiveBg: colorWithAlpha(tokens.status.positive, isLight ? 0.14 : 0.22),
    escrowPositiveInk: isLight ? darkInk : tokens.status.positive,
    escrowNegativeBg: colorWithAlpha(tokens.status.negative, isLight ? 0.12 : 0.22),
    escrowNegativeInk: isLight ? tokens.status.negative : pureWhite,
    escrowWarningBg: colorWithAlpha(tokens.status.warning, isLight ? 0.16 : 0.24),
    escrowWarningInk: isLight ? darkInk : tokens.accent.gold,
    modalBackdrop: colorWithAlpha(darkInk, 0.56),
    sponsorPlates: {
      white: {
        bg: pureWhite,
        ink: darkInk,
        accent: tokens.accent.coral,
        border: tokens.border.hairline,
      },
      soft: {
        bg: lightSunken,
        ink: THEMES.light_plum.brand.navy,
        accent: tokens.brand.orchidText,
        border: tokens.border.hairline,
      },
      ursus_cream: {
        bg: lightSunken,
        ink: darkInk,
        accent: THEMES.light_plum.accent.bronze,
        border: tokens.border.hairline,
      },
      lidl_blue: {
        bg: THEMES.light_plum.brand.navy,
        ink: pureWhite,
        accent: THEMES.light_plum.accent.gold,
        border: tokens.border.hairline,
      },
    },
  };
}

export function getPartnersBottomClearance(
  enabledTiers: readonly number[],
  bottomInset: number,
): number {
  if (isDockVisible(enabledTiers)) {
    return (
      Math.max(bottomInset, 0) +
      PARTNERS_GEOMETRY.floatingDockHeight +
      PARTNERS_GEOMETRY.floatingDockBottomOffset +
      20
    );
  }
  return Math.max(bottomInset, 16) + 20;
}
