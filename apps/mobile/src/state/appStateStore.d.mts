import type {
  AppNotification,
  Locale,
  ThemeMode,
  ThemeTokens,
  TicketJwtClaims,
  UserSettings,
} from "./sharedFallback.mjs";

export interface UserProfile {
  readonly user_id: string;
  readonly display_name: string;
  readonly handle: string;
  readonly avatar_url: string | null;
  readonly initials: string;
  readonly avatar_color_token: string;
}

export interface AppState {
  readonly themeMode: ThemeMode;
  readonly locale: Locale;
  readonly enabledTiers: readonly number[];
  readonly ticketClaims: TicketJwtClaims;
  readonly userProfile: UserProfile;
  readonly userSettings: UserSettings;
  readonly notifications: readonly AppNotification[];
  readonly jitSheetVisible: boolean;
  readonly jitPendingActionLabel: string | null;
  readonly hydrated: boolean;
}

export interface CreateInitialAppStateOverrides {
  readonly userId?: string;
  readonly themeMode?: ThemeMode;
  readonly locale?: Locale;
  readonly enabledTiers?: readonly number[];
  readonly ticketClaims?: TicketJwtClaims;
  readonly userProfile?: UserProfile;
  readonly userSettings?: Partial<UserSettings>;
  readonly notifications?: readonly AppNotification[];
  readonly jitSheetVisible?: boolean;
  readonly jitPendingActionLabel?: string | null;
  readonly hydrated?: boolean;
}

export type AppStateAction =
  | { readonly type: "SET_THEME_MODE"; readonly themeMode: ThemeMode }
  | { readonly type: "SET_LOCALE"; readonly locale: Locale }
  | { readonly type: "SET_ENABLED_TIERS"; readonly enabledTiers: readonly number[] }
  | { readonly type: "UPDATE_USER_SETTINGS"; readonly patch: Partial<UserSettings> }
  | { readonly type: "SET_TICKET_CLAIMS"; readonly claims: TicketJwtClaims }
  | { readonly type: "CLEAR_TICKET_CLAIMS" }
  | {
      readonly type: "MARK_NOTIFICATIONS_READ";
      readonly notification_ids?: readonly string[];
      readonly all?: boolean;
    }
  | { readonly type: "ADD_NOTIFICATION"; readonly notification: AppNotification }
  | { readonly type: "OPEN_JIT_SHEET"; readonly actionContext?: string | null }
  | { readonly type: "CLOSE_JIT_SHEET" }
  | {
      readonly type: "HYDRATE_STATE";
      readonly payload: Partial<Pick<AppState, "themeMode" | "locale" | "ticketClaims" | "userSettings">>;
    };

export declare function createDefaultTicketClaims(): TicketJwtClaims;
export declare function createDefaultUserProfile(userId?: string): UserProfile;
export declare function createDefaultUserSettings(userId?: string): UserSettings;
export declare function createInitialNotifications(userId?: string): AppNotification[];
export declare function createInitialAppState(overrides?: CreateInitialAppStateOverrides): AppState;
export declare function getVisibleNotifications(state: AppState): AppNotification[];
export declare function getUnreadNotificationCount(state: AppState): number;
export declare function resolveStateThemeTokens(themeMode?: ThemeMode): ThemeTokens;
export declare function appStateReducer(state: AppState, action: AppStateAction): AppState;
