export type Locale = "ro" | "en";

export type ThemeMode = "light_plum" | "night_oled" | "sunlight_hbm";

export type NotificationCategory =
  | "stage"
  | "collab"
  | "food"
  | "leaderboard"
  | "video"
  | "safety";

export type NotificationFilterChipId = "all" | "stage" | "collab" | "food";

export interface ThemeTokens {
  mode: ThemeMode;
  bg: {
    canvas: string;
    feedCanvasStart: string;
    feedCanvasEnd: string;
    surface: string;
    sunken: string;
  };
  brand: {
    plum: string;
    navy: string;
    orchidStart: string;
    orchidEnd: string;
    dockEnd: string;
    orchidSoft: string;
    orchidText: string;
  };
  border: {
    hairline: string;
    input: string;
  };
  text: {
    primary: string;
    secondary: string;
    muted: string;
  };
  accent: {
    coral: string;
    gold: string;
    silver: string;
    bronze: string;
  };
  status: {
    positive: string;
    negative: string;
    warning: string;
  };
}

export interface UserProfile {
  user_id: string;
  display_name: string;
  handle: string;
  avatar_url: string | null;
  initials: string;
  avatar_color: string;
  updated_at: string;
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

export type UserSettingsPatch = Partial<
  Pick<
    UserSettings,
    | "notif_stages_concerts"
    | "notif_brand_collabs"
    | "notif_food_offers"
    | "locale"
    | "share_location_on_map"
    | "is_public_account"
    | "theme_mode"
    | "expo_push_token"
  >
>;

export interface LocalizedText {
  ro: string;
  en: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  category: NotificationCategory;
  title_i18n: LocalizedText;
  body_i18n: LocalizedText;
  icon_type: string;
  accent_token: string;
  deep_link_path: string;
  required_tier: number;
  is_read: boolean;
  created_at: string;
}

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
  label: LocalizedText;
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
  item: NotificationItem;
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
  profile: UserProfile;
  settings: UserSettings;
  notifications: NotificationItem[];
  deletedAt: string | null;
}
