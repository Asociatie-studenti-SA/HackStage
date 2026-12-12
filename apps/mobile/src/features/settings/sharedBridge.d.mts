import type {
  AppNotification,
  CopyKey,
  CopyParams,
  I18nText,
  Locale,
  NotificationCategory,
  Profile,
  RequiredTier,
  SettingKey,
  ThemeMode,
  ThemeTokens,
  Tier,
  UserSettings,
  UserSettingsPatch,
} from "../../../../../packages/shared/src/index";

export type {
  AppNotification,
  CopyKey,
  CopyParams,
  I18nText,
  Locale,
  NotificationCategory,
  Profile,
  RequiredTier,
  SettingKey,
  ThemeMode,
  ThemeTokens,
  Tier,
  UserSettings,
  UserSettingsPatch,
};

export declare const DEFAULT_LOCALE: Locale;
export declare const DEFAULT_THEME_MODE: ThemeMode;
export declare const ENABLED_TIERS: readonly number[];
export declare const NOTIFICATION_CATEGORY_TIER: Readonly<Record<NotificationCategory, RequiredTier>>;
export declare const SETTING_REQUIRED_TIER: Readonly<Record<SettingKey, RequiredTier>>;
export declare const THEME_TOKENS: Readonly<Record<ThemeMode, ThemeTokens>>;

export declare function getRouteGuardRedirect(
  pathOrUrl: string,
  enabledTiers?: readonly number[],
): "/" | null;
export declare function getRouteTier(pathOrUrl: string): Tier | null;
export declare function getThemeTokens(mode?: unknown): ThemeTokens;
export declare function isRequiredTierVisible(
  requiredTier: number,
  enabledTiers?: readonly number[],
): boolean;
export declare function normalizeRoutePath(pathOrUrl: string): string;
export declare function resolveI18nText(text: I18nText, locale: Locale): string;
export declare function t(locale: Locale, key: CopyKey, params?: CopyParams): string;
