export type ThemeMode = "light_plum" | "night_oled" | "sunlight_hbm";
export type Locale = "ro" | "en";
export type TicketTier = "GA" | "PROMENADE" | "VIP" | "BACKSTAGE";
export type AgeTier = "18_PLUS_VERIFIED" | "MINOR_OR_UNVERIFIED";
export type AppRole = "attendee" | "artist_manager" | "wbt_ops" | "admin";
export type NotificationCategory =
  | "stage"
  | "collab"
  | "food"
  | "leaderboard"
  | "video"
  | "safety";

export interface ThemeTokens {
  readonly bg: {
    readonly canvas: string;
    readonly feedCanvasStart: string;
    readonly feedCanvasEnd: string;
    readonly surface: string;
    readonly sunken: string;
  };
  readonly brand: {
    readonly plum: string;
    readonly navy: string;
    readonly orchidStart: string;
    readonly orchidEnd: string;
    readonly dockEnd: string;
    readonly orchidSoft: string;
    readonly orchidText: string;
  };
  readonly border: {
    readonly hairline: string;
    readonly input: string;
  };
  readonly text: {
    readonly primary: string;
    readonly secondary: string;
    readonly muted: string;
  };
  readonly accent: {
    readonly coral: string;
    readonly gold: string;
    readonly silver: string;
    readonly bronze: string;
  };
  readonly status: {
    readonly positive: string;
    readonly negative: string;
    readonly warning: string;
  };
}

export interface TicketJwtClaims {
  ticket_id: string | null;
  ticket_tier: TicketTier | null;
  is_adult_18_plus: boolean;
  age_tier: AgeTier;
  parental_consent_ok: boolean;
  app_role: AppRole;
}

export interface UserSettings {
  user_id: string;
  notif_stages_concerts: boolean;
  notif_brand_collabs: boolean;
  notif_food_offers: boolean;
  locale: Locale;
  share_location_on_map: boolean;
  is_public_account: boolean;
  theme_mode: ThemeMode;
  expo_push_token: string | null;
  updated_at: string;
}

export interface I18nText {
  ro: string;
  en: string;
}

export interface AppNotification {
  id: string;
  user_id: string;
  category: NotificationCategory;
  title_i18n: I18nText;
  body_i18n: I18nText;
  icon_type: string;
  accent_token: string;
  deep_link_path: string;
  required_tier: number;
  is_read: boolean;
  created_at: string;
}

export interface LinkTicketRequest {
  ticket_code: string;
  dob: string;
  parental_consent_token?: string;
}

export interface LinkTicketSuccessResponse {
  linked: true;
  claims: TicketJwtClaims;
}

export type LinkTicketErrorCode =
  | "PARENTAL_CONSENT_REQUIRED"
  | "TICKET_NOT_FOUND"
  | "TICKET_NOT_VALID";

export interface LinkTicketErrorResponse {
  error: LinkTicketErrorCode;
}

export declare const ENABLED_TIERS: readonly number[];
export declare const DOCK_DISPLAY_ORDER: readonly [6, 4, 2, 1, 5, 3];
export declare const DEFAULT_THEME_MODE: ThemeMode;
export declare const DEFAULT_LOCALE: Locale;
export declare const THEME_TOKENS: Readonly<Record<ThemeMode, ThemeTokens>>;
export declare function getThemeTokens(mode?: ThemeMode): ThemeTokens;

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
