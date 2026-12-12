import type {
  AgeTier,
  AppNotification,
  AppRole,
  I18nText,
  LinkTicketErrorCode,
  LinkTicketErrorResponse,
  LinkTicketRequest,
  LinkTicketResponse,
  Locale,
  NotificationCategory,
  ThemeMode,
  ThemeTokens,
  TicketJwtClaims,
  TicketTier,
  UserSettings,
} from "../../../../packages/shared/src/index";

export type {
  AgeTier,
  AppNotification,
  AppRole,
  I18nText,
  LinkTicketErrorCode,
  LinkTicketErrorResponse,
  LinkTicketRequest,
  LinkTicketResponse as LinkTicketSuccessResponse,
  Locale,
  NotificationCategory,
  ThemeMode,
  ThemeTokens,
  TicketJwtClaims,
  TicketTier,
  UserSettings,
};

export declare const ENABLED_TIERS: readonly number[];
export declare const DOCK_DISPLAY_ORDER: readonly [6, 4, 2, 1, 5, 3];
export declare const DEFAULT_THEME_MODE: ThemeMode;
export declare const DEFAULT_LOCALE: Locale;
export declare const HOME_ROUTE: "/";
export declare const THEME_TOKENS: Readonly<Record<ThemeMode, ThemeTokens>>;
export declare function getThemeTokens(mode?: ThemeMode): ThemeTokens;
export declare function isThemeMode(value: unknown): value is ThemeMode;

export interface CopyLocaleBundle {
  readonly tabs: Readonly<Record<"partners" | "ranks" | "map" | "index" | "food" | "stage", string>>;
  readonly header: {
    readonly settingsLabel: string;
    readonly notificationsLabel: string;
    readonly unreadSuffix: string;
  };
  readonly jitTicket: {
    readonly title: string;
    readonly subtitle: string;
    readonly ticketCodeLabel: string;
    readonly ticketCodePlaceholder: string;
    readonly dobLabel: string;
    readonly dobPlaceholder: string;
    readonly parentalConsentLabel: string;
    readonly parentalConsentPlaceholder: string;
    readonly submitCta: string;
    readonly submittingCta: string;
    readonly cancelCta: string;
    readonly closeLabel: string;
    readonly errors: Readonly<Record<
      "INVALID_INPUT" | "PARENTAL_CONSENT_REQUIRED" | "TICKET_NOT_FOUND" | "TICKET_NOT_VALID" | "NETWORK_ERROR",
      string
    >>;
  };
}

export declare const COPY_DICTIONARY: Readonly<Record<Locale, CopyLocaleBundle>>;
