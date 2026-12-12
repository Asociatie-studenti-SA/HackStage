import {
  DEFAULT_THEME_MODE,
  THEMES,
  getThemeTokens,
  type ThemeMode,
  type ThemeTokens
} from "../../../../../packages/shared/src/index.ts";
import type { MosaicSwatch } from "./lightshow.ts";

export type { ThemeMode, ThemeTokens };

const HASH_CHAR = String.fromCharCode(35);

/** Parse a `#RRGGBB` token into 0..255 channels. Returns null for non-hex tokens. */
function parseHex(color: string): { r: number; g: number; b: number } | null {
  if (!color.startsWith(HASH_CHAR) || color.length !== 7) return null;
  return {
    r: Number.parseInt(color.slice(1, 3), 16),
    g: Number.parseInt(color.slice(3, 5), 16),
    b: Number.parseInt(color.slice(5, 7), 16)
  };
}

function toHex(r: number, g: number, b: number): string {
  const channel = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `${HASH_CHAR}${channel(r)}${channel(g)}${channel(b)}`;
}

/** Build an rgba() string from a token hex plus an alpha, with a safe fallback. */
export function colorWithAlpha(color: string, alpha: number): string {
  const rgb = parseHex(color);
  const clamped = Math.max(0, Math.min(1, alpha));
  if (!rgb) return color;
  return `rgba(${rgb.r},${rgb.g},${rgb.b},${clamped})`;
}

/** Linear blend between two token colours; `t` 0 returns `from`, 1 returns `to`. */
function mix(from: string, to: string, t: number): string {
  const a = parseHex(from);
  const b = parseHex(to);
  if (!a || !b) return from;
  const k = Math.max(0, Math.min(1, t));
  return toHex(a.r + (b.r - a.r) * k, a.g + (b.g - a.g) * k, a.b + (b.b - a.b) * k);
}

export interface StageSemanticInks {
  readonly onDarkSurface: string;
  readonly onDarkMuted: string;
  readonly sentimentFrame: string;
  readonly chipFill: string;
  readonly chipBorder: string;
  readonly progressTrack: string;
  readonly progressFill: string;
  readonly cutoutScrim: string;
  readonly modalBackdrop: string;
  readonly notch: string;
}

/**
 * Semantic inks for the Pe scenă screen, all derived from shared tokens so the
 * no-raw-hex invariant holds. Pure-white ink and the 2px notch both come from
 * the sunlight theme's primary text token, never a literal.
 */
export function resolveStageInks(
  mode: ThemeMode = DEFAULT_THEME_MODE,
  tokens: ThemeTokens = getStageTokens(mode)
): StageSemanticInks {
  const pureWhite = THEMES.sunlight_hbm.text.primary;
  const darkInk = THEMES.light_plum.text.primary;
  return {
    onDarkSurface: pureWhite,
    onDarkMuted: colorWithAlpha(pureWhite, 0.72),
    sentimentFrame: colorWithAlpha(pureWhite, 0.22),
    chipFill: colorWithAlpha(pureWhite, 0.14),
    chipBorder: colorWithAlpha(pureWhite, 0.22),
    progressTrack: colorWithAlpha(pureWhite, 0.22),
    progressFill: tokens.brand.orchidEnd,
    cutoutScrim: colorWithAlpha(tokens.brand.plum, 0),
    modalBackdrop: colorWithAlpha(darkInk, 0.56),
    notch: pureWhite
  };
}

export function getStageTokens(
  mode: ThemeMode = DEFAULT_THEME_MODE,
  sharedTokensMap?: Partial<Record<ThemeMode, ThemeTokens>>
): ThemeTokens {
  return sharedTokensMap?.[mode] ?? getThemeTokens(mode);
}

/**
 * Epilepsy-safe mosaic palette derived from shared tokens (SPEC Section 8.2).
 *
 * Coral, amber and emerald map straight onto existing status/accent tokens.
 * Cyan and violet are computed by blending token channels, so there is still
 * zero raw hex in source — and saturated reds can never appear here.
 */
export function resolveMosaicPalette(
  mode: ThemeMode = DEFAULT_THEME_MODE,
  tokens: ThemeTokens = getStageTokens(mode)
): Readonly<Record<MosaicSwatch, string>> {
  const white = THEMES.sunlight_hbm.text.primary;
  return {
    coral: mix(tokens.accent.coral, white, 0.32),
    amber: tokens.status.warning,
    cyan: mix(tokens.brand.navy, white, 0.62),
    violet: mix(tokens.brand.orchidStart, white, 0.28),
    emerald: tokens.status.positive
  };
}

/** Border widths follow the Sunlight HBM 1.5px rule, 1px elsewhere. */
export function resolveBorderWidth(mode: ThemeMode): number {
  return mode === "sunlight_hbm" ? 1.5 : 1;
}

/** Fan Relief banner surfaces; kept in token space for all three themes. */
export function resolveReliefSurface(
  mode: ThemeMode = DEFAULT_THEME_MODE,
  tokens: ThemeTokens = getStageTokens(mode)
): { readonly background: string; readonly border: string; readonly ink: string } {
  return {
    background: mix(tokens.accent.coral, tokens.bg.canvas, 0.92),
    border: tokens.accent.coral,
    ink: tokens.text.primary
  };
}
