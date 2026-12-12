import {
  ENABLED_TIERS,
  SETTING_REQUIRED_TIER,
  isRequiredTierVisible,
  t,
} from "./sharedBridge.mjs";
import type {
  DemoWalkTapState,
  Locale,
  SettingsRowDefinition,
  SettingsSectionView,
  SettingsToggleKey,
  ThemeMode,
  UserProfile,
  UserSettings,
} from "./types";

export const APP_VERSION = "1.0.0";
export const DEMO_WALK_TAP_THRESHOLD = 5;
export const DEMO_WALK_TAP_WINDOW_MS = 2000;
export const DEFAULT_ENABLED_TIERS: readonly number[] = ENABLED_TIERS;

export const DEFAULT_USER_PROFILE: UserProfile = {
  user_id: "00000000-0000-4000-8000-000000000001",
  display_name: "Ioana Popescu",
  handle: "ioana.dance",
  avatar_url: null,
  initials: "IO",
  avatar_color: "orchidStart",
  updated_at: "2026-12-12T10:00:00.000Z",
};

export const DEFAULT_USER_SETTINGS: UserSettings = {
  user_id: "00000000-0000-4000-8000-000000000001",
  notif_stages_concerts: true,
  notif_brand_collabs: true,
  notif_food_offers: false,
  locale: "ro",
  share_location_on_map: false,
  is_public_account: false,
  theme_mode: "light_plum",
  expo_push_token: null,
  updated_at: "2026-12-12T10:00:00.000Z",
};

export const SETTINGS_ROW_DEFINITIONS: readonly SettingsRowDefinition[] = [
  {
    id: "notif_stages_concerts",
    section: "notifications",
    kind: "switch",
    settingKey: "notif_stages_concerts",
    icon: "mic",
    required_tier: SETTING_REQUIRED_TIER.notif_stages_concerts,
    label: {
      ro: t("ro", "settings.notifStagesConcerts"),
      en: "Stage & concert schedule",
    },
  },
  {
    id: "notif_brand_collabs",
    section: "notifications",
    kind: "switch",
    settingKey: "notif_brand_collabs",
    icon: "handshake",
    required_tier: SETTING_REQUIRED_TIER.notif_brand_collabs,
    label: {
      ro: t("ro", "settings.notifBrandCollabs"),
      en: "New brand collaborations",
    },
  },
  {
    id: "notif_food_offers",
    section: "notifications",
    kind: "switch",
    settingKey: "notif_food_offers",
    icon: "utensils",
    required_tier: SETTING_REQUIRED_TIER.notif_food_offers,
    label: {
      ro: t("ro", "settings.notifFoodOffers"),
      en: t("en", "settings.notifFoodOffers"),
    },
  },
  {
    id: "locale",
    section: "general",
    kind: "picker",
    settingKey: "locale",
    icon: "globe",
    required_tier: SETTING_REQUIRED_TIER.locale,
    label: {
      ro: t("ro", "settings.language"),
      en: t("en", "settings.language"),
    },
  },
  {
    id: "theme_mode",
    section: "general",
    kind: "picker",
    settingKey: "theme_mode",
    icon: "sun-moon",
    required_tier: SETTING_REQUIRED_TIER.theme_mode,
    label: {
      ro: t("ro", "settings.theme"),
      en: t("en", "settings.theme"),
    },
  },
  {
    id: "share_location_on_map",
    section: "general",
    kind: "switch",
    settingKey: "share_location_on_map",
    icon: "map-pin",
    required_tier: SETTING_REQUIRED_TIER.share_location_on_map,
    label: {
      ro: t("ro", "settings.shareLocation"),
      en: "My location on map",
    },
  },
  {
    id: "is_public_account",
    section: "general",
    kind: "switch",
    settingKey: "is_public_account",
    icon: "lock",
    required_tier: SETTING_REQUIRED_TIER.is_public_account,
    label: {
      ro: t("ro", "settings.publicAccount"),
      en: t("en", "settings.publicAccount"),
    },
  },
  {
    id: "help_support",
    section: "support",
    kind: "link",
    icon: "help-circle",
    required_tier: 0,
    label: {
      ro: t("ro", "settings.help"),
      en: "Help & support",
    },
  },
  {
    id: "terms_privacy",
    section: "support",
    kind: "link",
    icon: "shield",
    required_tier: 0,
    label: {
      ro: t("ro", "settings.terms"),
      en: "Terms & privacy",
    },
  },
];

const SECTION_ORDER: ReadonlyArray<{
  id: "notifications" | "general" | "support";
  title: { ro: string; en: string };
}> = [
  {
    id: "notifications",
    title: {
      ro: t("ro", "settings.section.notifications"),
      en: t("en", "settings.section.notifications"),
    },
  },
  {
    id: "general",
    title: {
      ro: t("ro", "settings.section.general"),
      en: t("en", "settings.section.general"),
    },
  },
  {
    id: "support",
    title: {
      ro: t("ro", "settings.section.support"),
      en: t("en", "settings.section.support"),
    },
  },
];

const THEME_LABELS: Record<Locale, Record<ThemeMode, string>> = {
  ro: {
    light_plum: "Plum Editorial",
    night_oled: t("ro", "theme.night_oled"),
    sunlight_hbm: t("ro", "theme.sunlight_hbm"),
  },
  en: {
    light_plum: "Plum Editorial",
    night_oled: "Night OLED",
    sunlight_hbm: "Sunlight HBM",
  },
};

const LANGUAGE_LABELS: Record<Locale, string> = {
  ro: t("ro", "locale.ro"),
  en: t("en", "locale.en"),
};

export function isTierEnabled(requiredTier: number, enabledTiers: readonly number[]): boolean {
  return isRequiredTierVisible(requiredTier, enabledTiers);
}

export function getVisibleSettingsRows(
  enabledTiers: readonly number[],
): readonly SettingsRowDefinition[] {
  return SETTINGS_ROW_DEFINITIONS.filter((row) => isTierEnabled(row.required_tier, enabledTiers));
}

export function getVisibleSettingsSections(
  enabledTiers: readonly number[],
  settings: UserSettings,
  locale: Locale = settings.locale,
): SettingsSectionView[] {
  const visibleRows = getVisibleSettingsRows(enabledTiers);

  return SECTION_ORDER.map((section) => {
    const rows = visibleRows
      .filter((row) => row.section === section.id)
      .map((row) => {
        if (row.kind === "switch" && row.settingKey) {
          const toggleKey = row.settingKey as SettingsToggleKey;
          return {
            id: row.id,
            kind: row.kind,
            settingKey: row.settingKey,
            icon: row.icon,
            required_tier: row.required_tier,
            label: row.label[locale],
            booleanValue: Boolean(settings[toggleKey]),
          };
        }

        let displayValue: string | undefined;
        if (row.settingKey === "locale") {
          displayValue = LANGUAGE_LABELS[settings.locale];
        } else if (row.settingKey === "theme_mode") {
          displayValue = THEME_LABELS[locale][settings.theme_mode];
        }

        return {
          id: row.id,
          kind: row.kind,
          settingKey: row.settingKey,
          icon: row.icon,
          required_tier: row.required_tier,
          label: row.label[locale],
          displayValue,
        };
      });

    return {
      id: section.id,
      title: section.title[locale],
      rows,
    };
  }).filter((section) => section.rows.length > 0);
}

export function createGdprDefaultSettings(userId: string = DEFAULT_USER_SETTINGS.user_id): UserSettings {
  return {
    ...DEFAULT_USER_SETTINGS,
    user_id: userId,
    share_location_on_map: false,
    is_public_account: false,
    updated_at: new Date().toISOString(),
  };
}

export function applySettingsPatch(
  current: UserSettings,
  patch: Partial<UserSettings>,
): UserSettings {
  return {
    ...current,
    ...patch,
    updated_at: new Date().toISOString(),
  };
}

export function computeInitials(displayName: string): string {
  const parts = displayName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "SB";
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function normalizeHandle(rawHandle: string): string {
  return rawHandle.trim().replace(/^@+/, "").toLowerCase();
}

export function validateProfileDraft(
  displayName: string,
  rawHandle: string,
): { ok: true; display_name: string; handle: string; initials: string } | { ok: false } {
  const trimmedName = displayName.trim();
  const normalizedHandle = normalizeHandle(rawHandle);
  const validHandle = /^[a-z0-9._]{2,30}$/.test(normalizedHandle);

  if (trimmedName.length < 2 || trimmedName.length > 48 || !validHandle) {
    return { ok: false };
  }

  return {
    ok: true,
    display_name: trimmedName,
    handle: normalizedHandle,
    initials: computeInitials(trimmedName),
  };
}

export function createDemoWalkState(initialEnabled: boolean = false): DemoWalkTapState {
  return {
    tapCount: 0,
    lastTapAtMs: null,
    demoWalkEnabled: initialEnabled,
  };
}

export function registerVersionTap(
  state: DemoWalkTapState,
  nowMs: number,
  _enabledTiers: readonly number[] = DEFAULT_ENABLED_TIERS,
): { nextState: DemoWalkTapState; toggled: boolean } {
  const withinWindow =
    state.lastTapAtMs !== null && nowMs - state.lastTapAtMs <= DEMO_WALK_TAP_WINDOW_MS;
  const nextCount = withinWindow ? state.tapCount + 1 : 1;

  if (nextCount >= DEMO_WALK_TAP_THRESHOLD) {
    return {
      nextState: {
        tapCount: 0,
        lastTapAtMs: nowMs,
        demoWalkEnabled: !state.demoWalkEnabled,
      },
      toggled: true,
    };
  }

  return {
    nextState: {
      tapCount: nextCount,
      lastTapAtMs: nowMs,
      demoWalkEnabled: state.demoWalkEnabled,
    },
    toggled: false,
  };
}

export function formatVersionLabel(locale: Locale = "ro"): string {
  return t(locale, "settings.version", { version: APP_VERSION });
}
