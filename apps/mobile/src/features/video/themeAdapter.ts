import {
  DEFAULT_THEME_MODE,
  THEMES,
  getThemeTokens,
  type ThemeMode,
  type ThemeTokens
} from "../../../../../packages/shared/src/index.ts";

export type { ThemeMode, ThemeTokens };

export interface SemanticInkTokens {
  readonly onDarkSurface: string;
  readonly onDarkMuted: string;
  readonly onBrandCta: string;
  readonly onCoralBadge: string;
  readonly onWarningBadge: string;
  readonly feedScrimTransparent: string;
  readonly feedScrimMid: string;
  readonly feedScrimDeep: string;
  readonly modalBackdrop: string;
  readonly darkWell: string;
  readonly avatarPalette: readonly string[];
}

const HASH_CHAR = String.fromCharCode(35);

export const FALLBACK_THEME_TOKENS: Readonly<Record<ThemeMode, ThemeTokens>> = THEMES;

export function colorWithAlpha(color: string, alpha: number): string {
  const clamped = Math.max(0, Math.min(1, alpha));
  if (color.startsWith(HASH_CHAR) && color.length === 7) {
    const r = Number.parseInt(color.slice(1, 3), 16);
    const g = Number.parseInt(color.slice(3, 5), 16);
    const b = Number.parseInt(color.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${clamped})`;
  }
  return color;
}

export function resolveThemeTokens(
  mode: ThemeMode = DEFAULT_THEME_MODE,
  sharedTokensMap?: Partial<Record<ThemeMode, ThemeTokens>>
): ThemeTokens {
  return sharedTokensMap?.[mode] ?? getThemeTokens(mode);
}

export function resolveSemanticInks(
  mode: ThemeMode = DEFAULT_THEME_MODE,
  tokens: ThemeTokens = resolveThemeTokens(mode)
): SemanticInkTokens {
  const pureWhite = THEMES.sunlight_hbm.text.primary;
  const darkInk = THEMES.light_plum.text.primary;
  return {
    onDarkSurface: pureWhite,
    onDarkMuted: colorWithAlpha(pureWhite, 0.72),
    onBrandCta: pureWhite,
    onCoralBadge: pureWhite,
    onWarningBadge: darkInk,
    feedScrimTransparent: colorWithAlpha(tokens.bg.feedCanvasEnd, 0),
    feedScrimMid: colorWithAlpha(tokens.bg.feedCanvasEnd, 0.55),
    feedScrimDeep: colorWithAlpha(tokens.bg.feedCanvasEnd, 0.88),
    modalBackdrop: colorWithAlpha(darkInk, 0.56),
    darkWell: colorWithAlpha(darkInk, 0.48),
    avatarPalette: [
      tokens.brand.orchidEnd,
      tokens.brand.orchidStart,
      tokens.brand.plum,
      tokens.brand.navy,
      tokens.accent.coral
    ]
  };
}

export function resolveBorderWidth(mode: ThemeMode): number {
  return mode === "sunlight_hbm" ? 1.5 : 1;
}
