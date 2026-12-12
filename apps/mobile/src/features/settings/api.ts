import type {
  NotificationItem,
  SandboxSettingsStore,
  SettingsApiAdapterOptions,
  UserProfile,
  UserSettings,
  UserSettingsPatch,
} from "./types";

const BASE_USER_ID = "00000000-0000-4000-8000-000000000001";

export function createSeedNotifications(referenceDate: Date = new Date()): NotificationItem[] {
  const nowMs = referenceDate.getTime();
  const minutesAgo = (mins: number): string => new Date(nowMs - mins * 60000).toISOString();
  const hoursAgo = (hours: number): string => new Date(nowMs - hours * 3600000).toISOString();

  return [
    {
      id: "notif-stage-albert",
      user_id: BASE_USER_ID,
      category: "stage",
      title_i18n: {
        ro: "Urmează artistul ALBERT NBN",
        en: "Up next: ALBERT NBN",
      },
      body_i18n: {
        ro: "Main Stage · începe în 15 min, la 21:30",
        en: "Main Stage · starts in 15 min at 21:30",
      },
      icon_type: "mic",
      accent_token: "orchidStart",
      deep_link_path: "/(tabs)/stage",
      required_tier: 3,
      is_read: false,
      created_at: minutesAgo(1),
    },
    {
      id: "notif-video-ready",
      user_id: BASE_USER_ID,
      category: "video",
      title_i18n: {
        ro: "Montajul e gata. Drop-ul e pe beat.",
        en: "Cut ready. Drop synced.",
      },
      body_i18n: {
        ro: "Template: Squad la festival · gata de export",
        en: "Template: Festival squad · ready to export",
      },
      icon_type: "video",
      accent_token: "orchidStart",
      deep_link_path: "/",
      required_tier: 1,
      is_read: false,
      created_at: minutesAgo(6),
    },
    {
      id: "notif-stage-velea",
      user_id: BASE_USER_ID,
      category: "stage",
      title_i18n: {
        ro: "Alex Velea urcă pe scenă",
        en: "Alex Velea is taking the stage",
      },
      body_i18n: {
        ro: "Stage 2 · 22:45 – 23:15",
        en: "Stage 2 · 22:45 – 23:15",
      },
      icon_type: "mic",
      accent_token: "navy",
      deep_link_path: "/(tabs)/stage",
      required_tier: 3,
      is_read: false,
      created_at: minutesAgo(20),
    },
    {
      id: "notif-collab-cola",
      user_id: BASE_USER_ID,
      category: "collab",
      title_i18n: {
        ro: "Colaborare nouă de la Coca-Cola",
        en: "New collaboration from Coca-Cola",
      },
      body_i18n: {
        ro: "Până la 20 € la 10K vizualizări",
        en: "Up to 20 € per 10K views",
      },
      icon_type: "handshake",
      accent_token: "coral",
      deep_link_path: "/(tabs)/partners",
      required_tier: 6,
      is_read: false,
      created_at: hoursAgo(1),
    },
    {
      id: "notif-lb-tiktok",
      user_id: BASE_USER_ID,
      category: "leaderboard",
      title_i18n: {
        ro: "Ai urcat pe locul 3 în clasament",
        en: "You climbed to #3 on the leaderboard",
      },
      body_i18n: {
        ro: "TikTok · Top vizualizări azi",
        en: "TikTok · Top views today",
      },
      icon_type: "trending-up",
      accent_token: "positive",
      deep_link_path: "/(tabs)/ranks",
      required_tier: 4,
      is_read: true,
      created_at: hoursAgo(2),
    },
    {
      id: "notif-food-mcd",
      user_id: BASE_USER_ID,
      category: "food",
      title_i18n: {
        ro: "Ofertă la McDonald's: -15%",
        en: "McDonald's festival deal: -15%",
      },
      body_i18n: {
        ro: "Big Mac, Cheeseburger · până la 23:00",
        en: "Big Mac, Cheeseburger · until 23:00",
      },
      icon_type: "utensils",
      accent_token: "warning",
      deep_link_path: "/(tabs)/food",
      required_tier: 5,
      is_read: true,
      created_at: hoursAgo(26),
    },
    {
      id: "notif-video-10k",
      user_id: BASE_USER_ID,
      category: "video",
      title_i18n: {
        ro: "Clipul tău a trecut de 10K vizualizări",
        en: "Your clip passed 10K views",
      },
      body_i18n: {
        ro: "Felicitări! Continuă tot așa",
        en: "Congrats! Keep the streak going",
      },
      icon_type: "video",
      accent_token: "orchidStart",
      deep_link_path: "/",
      required_tier: 1,
      is_read: true,
      created_at: hoursAgo(27),
    },
    {
      id: "notif-stage-mgk",
      user_id: BASE_USER_ID,
      category: "stage",
      title_i18n: {
        ro: "Programul s-a schimbat",
        en: "Schedule updated",
      },
      body_i18n: {
        ro: "MGK începe acum la 00:30",
        en: "MGK now starts at 00:30",
      },
      icon_type: "calendar-clock",
      accent_token: "navy",
      deep_link_path: "/(tabs)/stage",
      required_tier: 3,
      is_read: true,
      created_at: hoursAgo(29),
    },
  ];
}

export function createSandboxSettingsStore(referenceDate: Date = new Date()): SandboxSettingsStore {
  const nowIso = referenceDate.toISOString();
  const profile: UserProfile = {
    user_id: BASE_USER_ID,
    display_name: "Ioana Popescu",
    handle: "ioana.dance",
    avatar_url: null,
    initials: "IO",
    avatar_color: "orchidStart",
    updated_at: nowIso,
  };
  const settings: UserSettings = {
    user_id: BASE_USER_ID,
    notif_stages_concerts: true,
    notif_brand_collabs: true,
    notif_food_offers: false,
    locale: "ro",
    share_location_on_map: false,
    is_public_account: false,
    theme_mode: "light_plum",
    expo_push_token: null,
    updated_at: nowIso,
  };
  return {
    profile,
    settings,
    notifications: createSeedNotifications(referenceDate),
    deletedAt: null,
  };
}

let sharedSandboxStore: SandboxSettingsStore | null = null;

export function getSharedSandboxStore(): SandboxSettingsStore {
  if (!sharedSandboxStore) {
    sharedSandboxStore = createSandboxSettingsStore();
  }
  return sharedSandboxStore;
}

function getEnvSupabaseUrl(): string | undefined {
  if (typeof process === "undefined" || !process.env) return undefined;
  return process.env.EXPO_PUBLIC_SUPABASE_URL;
}

function getEnvAnonKey(): string | undefined {
  if (typeof process === "undefined" || !process.env) return undefined;
  return process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
}

function resolveRemoteConfig(options?: SettingsApiAdapterOptions) {
  const supabaseUrl = options?.supabaseUrl ?? getEnvSupabaseUrl();
  const anonKey = options?.anonKey ?? getEnvAnonKey();
  const accessToken = options?.accessToken ?? null;
  const fetchImpl = options?.fetchImpl ?? (typeof fetch === "function" ? fetch : undefined);
  const store = options?.sandboxStore ?? getSharedSandboxStore();
  const canCallRemote = Boolean(supabaseUrl && accessToken && fetchImpl);
  return { supabaseUrl, anonKey, accessToken, fetchImpl, store, canCallRemote };
}

function buildAuthHeaders(accessToken: string, anonKey?: string): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${accessToken}`,
  };
  if (anonKey) {
    headers.apikey = anonKey;
  }
  return headers;
}

export async function patchUserSettingsApi(
  patch: UserSettingsPatch,
  options?: SettingsApiAdapterOptions,
): Promise<{ settings: UserSettings; source: "remote" | "sandbox" }> {
  const { supabaseUrl, anonKey, accessToken, fetchImpl, store, canCallRemote } =
    resolveRemoteConfig(options);

  if (canCallRemote && supabaseUrl && accessToken && fetchImpl) {
    try {
      const response = await fetchImpl(`${supabaseUrl.replace(/\/$/, "")}/functions/v1/user-settings`, {
        method: "PATCH",
        headers: buildAuthHeaders(accessToken, anonKey),
        body: JSON.stringify(patch),
      });
      if (response.ok) {
        const json = (await response.json()) as { settings?: UserSettings };
        if (json.settings) {
          store.settings = json.settings;
          return { settings: json.settings, source: "remote" };
        }
      }
    } catch {
      // Fall back to deterministic local persistence when offline or unreachable.
    }
  }

  store.settings = {
    ...store.settings,
    ...patch,
    updated_at: new Date().toISOString(),
  };
  return { settings: store.settings, source: "sandbox" };
}

export async function markNotificationsReadApi(
  payload: { notification_ids?: string[]; all?: boolean },
  options?: SettingsApiAdapterOptions,
): Promise<{ updated_count: number; source: "remote" | "sandbox" }> {
  const { supabaseUrl, anonKey, accessToken, fetchImpl, store, canCallRemote } =
    resolveRemoteConfig(options);

  if (canCallRemote && supabaseUrl && accessToken && fetchImpl) {
    try {
      const response = await fetchImpl(
        `${supabaseUrl.replace(/\/$/, "")}/functions/v1/mark-notifications-read`,
        {
          method: "POST",
          headers: buildAuthHeaders(accessToken, anonKey),
          body: JSON.stringify(payload),
        },
      );
      if (response.ok) {
        const json = (await response.json()) as { updated_count?: number };
        if (typeof json.updated_count === "number") {
          const idSet = payload.notification_ids ? new Set(payload.notification_ids) : null;
          store.notifications = store.notifications.map((item) =>
            payload.all || (idSet && idSet.has(item.id)) ? { ...item, is_read: true } : item,
          );
          return { updated_count: json.updated_count, source: "remote" };
        }
      }
    } catch {
      // Fall back to deterministic sandbox state when offline.
    }
  }

  const idSet = payload.notification_ids ? new Set(payload.notification_ids) : null;
  let updatedCount = 0;
  store.notifications = store.notifications.map((item) => {
    const shouldMark = Boolean(payload.all) || (idSet !== null && idSet.has(item.id));
    if (shouldMark && !item.is_read) {
      updatedCount += 1;
      return { ...item, is_read: true };
    }
    return item;
  });

  return { updated_count: updatedCount, source: "sandbox" };
}

export async function deleteAccountApi(
  options?: SettingsApiAdapterOptions,
): Promise<{ deleted: true; deleted_at: string; source: "remote" | "sandbox" }> {
  const { supabaseUrl, anonKey, accessToken, fetchImpl, store, canCallRemote } =
    resolveRemoteConfig(options);

  if (canCallRemote && supabaseUrl && accessToken && fetchImpl) {
    try {
      const response = await fetchImpl(
        `${supabaseUrl.replace(/\/$/, "")}/functions/v1/delete-account`,
        {
          method: "DELETE",
          headers: buildAuthHeaders(accessToken, anonKey),
        },
      );
      if (response.ok) {
        const json = (await response.json()) as { deleted?: boolean; deleted_at?: string };
        if (json.deleted && json.deleted_at) {
          store.deletedAt = json.deleted_at;
          store.notifications = [];
          return { deleted: true, deleted_at: json.deleted_at, source: "remote" };
        }
      }
    } catch {
      // Fall back to deterministic sandbox state when offline.
    }
  }

  const deletedAt = new Date().toISOString();
  store.deletedAt = deletedAt;
  store.notifications = [];
  store.settings = {
    ...store.settings,
    share_location_on_map: false,
    is_public_account: false,
    expo_push_token: null,
    updated_at: deletedAt,
  };

  return { deleted: true, deleted_at: deletedAt, source: "sandbox" };
}
