import {
  DEFAULT_LOCALE,
  DEFAULT_THEME_MODE,
  ENABLED_TIERS,
  getThemeTokens,
} from "./sharedFallback.mjs";
import { filterByEnabledTiers, normalizeEnabledTiers } from "./navigation.mjs";

const DEFAULT_USER_ID = "usr_stagebuddy_guest";

export function createDefaultTicketClaims() {
  return {
    ticket_id: null,
    ticket_tier: null,
    is_adult_18_plus: false,
    age_tier: "MINOR_OR_UNVERIFIED",
    parental_consent_ok: false,
    app_role: "attendee",
  };
}

export function createDefaultUserProfile(userId = DEFAULT_USER_ID) {
  return {
    user_id: userId,
    display_name: "Ioana Marin",
    handle: "@ioana.festival",
    avatar_url: null,
    initials: "IM",
    avatar_color_token: "brand.plum",
  };
}

export function createDefaultUserSettings(userId = DEFAULT_USER_ID) {
  return {
    user_id: userId,
    notif_stages_concerts: true,
    notif_brand_collabs: true,
    notif_food_offers: false,
    locale: DEFAULT_LOCALE,
    share_location_on_map: false,
    is_public_account: false,
    theme_mode: DEFAULT_THEME_MODE,
    expo_push_token: null,
    updated_at: "2026-12-12T10:00:00.000Z",
  };
}

export function createInitialNotifications(userId = DEFAULT_USER_ID) {
  return [
    {
      id: "notif_t1_video_milestone",
      user_id: userId,
      category: "video",
      title_i18n: {
        ro: "Clip >10K vizualizări",
        en: "Clip passed 10K views",
      },
      body_i18n: {
        ro: "Montajul tău pe template-ul Squad la festival a depășit 10.000 de vizualizări.",
        en: "Your edit on Squad at the festival crossed 10,000 views.",
      },
      icon_type: "video",
      accent_token: "brand.orchidText",
      deep_link_path: "/",
      required_tier: 1,
      is_read: false,
      created_at: "2026-12-12T09:45:00.000Z",
    },
    {
      id: "notif_t3_stage_next",
      user_id: userId,
      category: "stage",
      title_i18n: {
        ro: "Urmează: ALBERT NBN",
        en: "Up next: ALBERT NBN",
      },
      body_i18n: {
        ro: "Main Stage · începe în 15 minute.",
        en: "Main Stage · starts in 15 minutes.",
      },
      icon_type: "stage",
      accent_token: "accent.coral",
      deep_link_path: "/stage",
      required_tier: 3,
      is_read: false,
      created_at: "2026-12-12T09:30:00.000Z",
    },
    {
      id: "notif_t6_collab",
      user_id: userId,
      category: "collab",
      title_i18n: {
        ro: "Colaborare nouă Coca-Cola",
        en: "New Coca-Cola campaign",
      },
      body_i18n: {
        ro: "Campanie TikTok deschisă pentru creatori verificați 18+.",
        en: "TikTok campaign open for verified 18+ creators.",
      },
      icon_type: "collab",
      accent_token: "brand.orchidText",
      deep_link_path: "/partners",
      required_tier: 6,
      is_read: false,
      created_at: "2026-12-12T09:00:00.000Z",
    },
    {
      id: "notif_t5_food_promo",
      user_id: userId,
      category: "food",
      title_i18n: {
        ro: "Ofertă mâncare -15% în Zona A",
        en: "Food offer -15% in Zone A",
      },
      body_i18n: {
        ro: "Ridicare rapidă cu QR fără coadă în următoarele 45 de minute.",
        en: "Skip-the-line QR pickup valid for the next 45 minutes.",
      },
      icon_type: "food",
      accent_token: "accent.coral",
      deep_link_path: "/food",
      required_tier: 5,
      is_read: false,
      created_at: "2026-12-12T08:30:00.000Z",
    },
    {
      id: "notif_t4_leaderboard",
      user_id: userId,
      category: "leaderboard",
      title_i18n: {
        ro: "Locul 3 în clasament",
        en: "Ranked #3 on leaderboard",
      },
      body_i18n: {
        ro: "Clipul tău a urcat pe podiumul StageBuddy azi.",
        en: "Your clip reached the StageBuddy podium today.",
      },
      icon_type: "leaderboard",
      accent_token: "accent.gold",
      deep_link_path: "/ranks",
      required_tier: 4,
      is_read: true,
      created_at: "2026-12-12T07:15:00.000Z",
    },
  ];
}

export function createInitialAppState(overrides = {}) {
  const userId = typeof overrides.userId === "string" && overrides.userId ? overrides.userId : DEFAULT_USER_ID;
  const enabledTiers = normalizeEnabledTiers(overrides.enabledTiers ?? ENABLED_TIERS);
  const baseSettings = createDefaultUserSettings(userId);
  const userSettings = {
    ...baseSettings,
    ...(overrides.userSettings ?? {}),
    share_location_on_map: overrides.userSettings?.share_location_on_map ?? false,
    is_public_account: overrides.userSettings?.is_public_account ?? false,
  };
  const themeMode = overrides.themeMode ?? userSettings.theme_mode ?? DEFAULT_THEME_MODE;
  const locale = overrides.locale ?? userSettings.locale ?? DEFAULT_LOCALE;

  return {
    themeMode,
    locale,
    enabledTiers,
    ticketClaims: overrides.ticketClaims ?? createDefaultTicketClaims(),
    userProfile: overrides.userProfile ?? createDefaultUserProfile(userId),
    userSettings: {
      ...userSettings,
      theme_mode: themeMode,
      locale,
    },
    notifications: Array.isArray(overrides.notifications)
      ? overrides.notifications
      : createInitialNotifications(userId),
    jitSheetVisible: Boolean(overrides.jitSheetVisible ?? false),
    jitPendingActionLabel: overrides.jitPendingActionLabel ?? null,
    hydrated: Boolean(overrides.hydrated ?? true),
  };
}

export function getVisibleNotifications(state) {
  return filterByEnabledTiers(state.notifications, state.enabledTiers);
}

export function getUnreadNotificationCount(state) {
  return getVisibleNotifications(state).filter((item) => !item.is_read).length;
}

export function resolveStateThemeTokens(themeMode = DEFAULT_THEME_MODE) {
  return getThemeTokens(themeMode);
}

export function appStateReducer(state, action) {
  if (!action || typeof action.type !== "string") {
    return state;
  }

  switch (action.type) {
    case "SET_THEME_MODE": {
      const themeMode = action.themeMode;
      if (themeMode !== "light_plum" && themeMode !== "night_oled" && themeMode !== "sunlight_hbm") {
        return state;
      }
      return {
        ...state,
        themeMode,
        userSettings: {
          ...state.userSettings,
          theme_mode: themeMode,
          updated_at: new Date().toISOString(),
        },
      };
    }

    case "SET_LOCALE": {
      const locale = action.locale;
      if (locale !== "ro" && locale !== "en") {
        return state;
      }
      return {
        ...state,
        locale,
        userSettings: {
          ...state.userSettings,
          locale,
          updated_at: new Date().toISOString(),
        },
      };
    }

    case "SET_ENABLED_TIERS": {
      return {
        ...state,
        enabledTiers: normalizeEnabledTiers(action.enabledTiers),
      };
    }

    case "UPDATE_USER_SETTINGS": {
      const patch = action.patch ?? {};
      const nextSettings = {
        ...state.userSettings,
        ...patch,
        updated_at: new Date().toISOString(),
      };
      const nextThemeMode =
        nextSettings.theme_mode === "light_plum" ||
        nextSettings.theme_mode === "night_oled" ||
        nextSettings.theme_mode === "sunlight_hbm"
          ? nextSettings.theme_mode
          : state.themeMode;
      const nextLocale =
        nextSettings.locale === "ro" || nextSettings.locale === "en"
          ? nextSettings.locale
          : state.locale;

      return {
        ...state,
        themeMode: nextThemeMode,
        locale: nextLocale,
        userSettings: {
          ...nextSettings,
          theme_mode: nextThemeMode,
          locale: nextLocale,
        },
      };
    }

    case "SET_TICKET_CLAIMS": {
      return {
        ...state,
        ticketClaims: action.claims ?? createDefaultTicketClaims(),
        jitSheetVisible: false,
        jitPendingActionLabel: null,
      };
    }

    case "CLEAR_TICKET_CLAIMS": {
      return {
        ...state,
        ticketClaims: createDefaultTicketClaims(),
      };
    }

    case "MARK_NOTIFICATIONS_READ": {
      const markAll = Boolean(action.all);
      const idSet = new Set(Array.isArray(action.notification_ids) ? action.notification_ids : []);
      const visibleIds = new Set(getVisibleNotifications(state).map((item) => item.id));
      let updatedCount = 0;

      const notifications = state.notifications.map((item) => {
        const shouldMark = markAll ? visibleIds.has(item.id) : idSet.has(item.id);
        if (shouldMark && !item.is_read) {
          updatedCount += 1;
          return { ...item, is_read: true };
        }
        return item;
      });

      if (updatedCount === 0) {
        return state;
      }
      return {
        ...state,
        notifications,
      };
    }

    case "ADD_NOTIFICATION": {
      if (!action.notification || typeof action.notification.id !== "string") {
        return state;
      }
      const exists = state.notifications.some((item) => item.id === action.notification.id);
      if (exists) {
        return state;
      }
      return {
        ...state,
        notifications: [action.notification, ...state.notifications],
      };
    }

    case "OPEN_JIT_SHEET": {
      return {
        ...state,
        jitSheetVisible: true,
        jitPendingActionLabel:
          typeof action.actionContext === "string" && action.actionContext.trim().length > 0
            ? action.actionContext.trim()
            : null,
      };
    }

    case "CLOSE_JIT_SHEET": {
      return {
        ...state,
        jitSheetVisible: false,
        jitPendingActionLabel: null,
      };
    }

    case "HYDRATE_STATE": {
      const payload = action.payload ?? {};
      const nextThemeMode =
        payload.themeMode === "light_plum" ||
        payload.themeMode === "night_oled" ||
        payload.themeMode === "sunlight_hbm"
          ? payload.themeMode
          : state.themeMode;
      const nextLocale =
        payload.locale === "ro" || payload.locale === "en" ? payload.locale : state.locale;
      return {
        ...state,
        themeMode: nextThemeMode,
        locale: nextLocale,
        ticketClaims: payload.ticketClaims ?? state.ticketClaims,
        userSettings: payload.userSettings
          ? {
              ...state.userSettings,
              ...payload.userSettings,
              theme_mode: nextThemeMode,
              locale: nextLocale,
            }
          : {
              ...state.userSettings,
              theme_mode: nextThemeMode,
              locale: nextLocale,
            },
        hydrated: true,
      };
    }

    default:
      return state;
  }
}
