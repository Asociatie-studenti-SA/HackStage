import type {
  AppNotification,
  I18nText,
  Locale,
  NotificationCategory,
  Profile,
  ThemeMode,
  ThemeTokens,
  UserSettings,
  UserSettingsPatch,
} from "./sharedBridge.mjs";

export type {
  Locale,
  NotificationCategory,
  ThemeMode,
  ThemeTokens,
  UserSettings,
  UserSettingsPatch,
  I18nText as LocalizedText,
  AppNotification as NotificationItem,
  Profile as UserProfile,
};

export type NotificationFilterChipId = "all" | "stage" | "collab" | "food";

export type SettingsToggleKey =
  | "notif_stages_concerts"
  | "notif_brand_collabs"
  | "notif_food_offers"
  | "share_location_on_map"
  | "is_public_account";

export type SettingsIconName =
  | "mic"
  | "handshake"
  | "utensils"
  | "globe"
  | "sun-moon"
  | "map-pin"
  | "lock"
  | "help-circle"
  | "shield";

export type SettingsRowKind = "switch" | "picker" | "link";

export interface SettingsRowDefinition {
  id: string;
  section: "notifications" | "general" | "support";
  kind: SettingsRowKind;
  settingKey?: SettingsToggleKey | "locale" | "theme_mode";
  icon: SettingsIconName;
  required_tier: number;
  label: I18nText;
}

export interface SettingsSectionView {
  id: "notifications" | "general" | "support";
  title: string;
  rows: Array<{
    id: string;
    kind: SettingsRowKind;
    settingKey?: SettingsToggleKey | "locale" | "theme_mode";
    icon: SettingsIconName;
    required_tier: number;
    label: string;
    booleanValue?: boolean;
    displayValue?: string;
  }>;
}

export interface NotificationFilterChip {
  id: NotificationFilterChipId;
  category: NotificationCategory | null;
  required_tier: number;
  label: string;
}

export type NotificationSectionGroupId = "today" | "earlier";

export interface NotificationRowView {
  item: AppNotification;
  title: string;
  body: string;
  timestampLabel: string;
  groupId: NotificationSectionGroupId;
}

export interface NotificationGroup {
  id: NotificationSectionGroupId;
  title: string;
  items: NotificationRowView[];
}

export interface DemoWalkTapState {
  tapCount: number;
  lastTapAtMs: number | null;
  demoWalkEnabled: boolean;
}

export interface SettingsApiAdapterOptions {
  supabaseUrl?: string;
  anonKey?: string;
  accessToken?: string | null;
  fetchImpl?: typeof fetch;
  sandboxStore?: SandboxSettingsStore;
}

export interface SandboxSettingsStore {
  profile: Profile;
  settings: UserSettings;
  notifications: AppNotification[];
  deletedAt: string | null;
}
