import type {
  CopyKey,
  CopyParams,
  I18nText,
  Locale,
  ThemeMode,
  ThemeTokens,
} from "../../../../../packages/shared/src/index";

export type { CopyKey, CopyParams, I18nText, Locale, ThemeMode, ThemeTokens };

export declare const DEFAULT_LOCALE: Locale;
export declare const DEFAULT_THEME_MODE: ThemeMode;
export declare const ENABLED_TIERS: readonly number[];
export declare const THEME_TOKENS: Readonly<Record<ThemeMode, ThemeTokens>>;

export declare function getRouteGuardRedirect(
  pathOrUrl: string,
  enabledTiers?: readonly number[],
): "/" | null;
export declare function getThemeTokens(mode?: unknown): ThemeTokens;
export declare function isRequiredTierVisible(
  requiredTier: number,
  enabledTiers?: readonly number[],
): boolean;
export declare function resolveI18nText(text: I18nText, locale: Locale): string;
export declare function t(locale: Locale, key: CopyKey, params?: CopyParams): string;
