import type {
  Locale,
  LocalizedText,
  NotificationCategory,
  NotificationFilterChip,
  NotificationFilterChipId,
  NotificationGroup,
  NotificationItem,
  NotificationRowView,
} from "./types";

interface NotificationChipDefinition {
  id: NotificationFilterChipId;
  category: NotificationCategory | null;
  required_tier: number;
  label: LocalizedText;
}

export const NOTIFICATION_CHIP_DEFINITIONS: readonly NotificationChipDefinition[] = [
  {
    id: "all",
    category: null,
    required_tier: 0,
    label: { ro: "Toate", en: "All" },
  },
  {
    id: "stage",
    category: "stage",
    required_tier: 3,
    label: { ro: "Scene", en: "Stages" },
  },
  {
    id: "collab",
    category: "collab",
    required_tier: 6,
    label: { ro: "Colaborări", en: "Collabs" },
  },
  {
    id: "food",
    category: "food",
    required_tier: 5,
    label: { ro: "Mâncare", en: "Food" },
  },
];

const ROUTE_REQUIRED_TIERS: ReadonlyArray<{ prefix: string; tier: number }> = [
  { prefix: "/map", tier: 2 },
  { prefix: "/(tabs)/map", tier: 2 },
  { prefix: "/friends", tier: 2 },
  { prefix: "/stage", tier: 3 },
  { prefix: "/(tabs)/stage", tier: 3 },
  { prefix: "/ranks", tier: 4 },
  { prefix: "/(tabs)/ranks", tier: 4 },
  { prefix: "/food", tier: 5 },
  { prefix: "/(tabs)/food", tier: 5 },
  { prefix: "/vendor-scan", tier: 5 },
  { prefix: "/partners", tier: 6 },
  { prefix: "/(tabs)/partners", tier: 6 },
  { prefix: "/create", tier: 1 },
  { prefix: "/(tabs)", tier: 1 },
];

function isTierAllowed(requiredTier: number, enabledTiers: readonly number[]): boolean {
  return requiredTier === 0 || enabledTiers.includes(requiredTier);
}

export function getVisibleNotificationChips(
  enabledTiers: readonly number[],
  locale: Locale = "ro",
): NotificationFilterChip[] {
  return NOTIFICATION_CHIP_DEFINITIONS.filter((chip) =>
    isTierAllowed(chip.required_tier, enabledTiers),
  ).map((chip) => ({
    id: chip.id,
    category: chip.category,
    required_tier: chip.required_tier,
    label: chip.label[locale],
  }));
}

export function shouldShowNotificationChipStrip(enabledTiers: readonly number[]): boolean {
  return getVisibleNotificationChips(enabledTiers).length > 1;
}

export function resolveSelectedNotificationChip(
  requestedChipId: NotificationFilterChipId,
  enabledTiers: readonly number[],
): NotificationFilterChipId {
  const visible = getVisibleNotificationChips(enabledTiers);
  return visible.some((chip) => chip.id === requestedChipId) ? requestedChipId : "all";
}

export function filterNotifications(
  items: readonly NotificationItem[],
  enabledTiers: readonly number[],
  selectedChipId: NotificationFilterChipId = "all",
): NotificationItem[] {
  const activeChipId = resolveSelectedNotificationChip(selectedChipId, enabledTiers);
  const chipDef = NOTIFICATION_CHIP_DEFINITIONS.find((chip) => chip.id === activeChipId);
  const categoryFilter = chipDef?.category ?? null;

  return items
    .filter((item) => isTierAllowed(item.required_tier, enabledTiers))
    .filter((item) => categoryFilter === null || item.category === categoryFilter)
    .slice()
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

export function countUnreadNotifications(
  items: readonly NotificationItem[],
  enabledTiers: readonly number[],
): number {
  return items.filter(
    (item) => isTierAllowed(item.required_tier, enabledTiers) && !item.is_read,
  ).length;
}

function getUtcDayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function formatNotificationTimestamp(
  createdAtIso: string,
  referenceDate: Date = new Date(),
  locale: Locale = "ro",
): string {
  const createdMs = Date.parse(createdAtIso);
  const refMs = referenceDate.getTime();
  if (Number.isNaN(createdMs)) {
    return locale === "en" ? "now" : "acum";
  }

  const diffMs = Math.max(0, refMs - createdMs);
  const diffMins = Math.floor(diffMs / 60000);

  if (diffMins < 2) {
    return locale === "en" ? "now" : "acum";
  }
  if (diffMins < 60) {
    return `${diffMins} min`;
  }

  const diffHours = Math.floor(diffMins / 60);
  const createdDate = new Date(createdMs);
  if (getUtcDayKey(createdDate) === getUtcDayKey(referenceDate) && diffHours < 24) {
    return `${diffHours} h`;
  }

  const dayStartRef = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate(),
  );
  const dayStartCreated = Date.UTC(
    createdDate.getUTCFullYear(),
    createdDate.getUTCMonth(),
    createdDate.getUTCDate(),
  );
  const calendarDays = Math.round((dayStartRef - dayStartCreated) / 86400000);

  if (calendarDays <= 1) {
    return locale === "en" ? "Yesterday" : "Ieri";
  }
  if (calendarDays < 7) {
    return locale === "en" ? `${calendarDays}d` : `${calendarDays} zile`;
  }
  return createdDate.toISOString().slice(0, 10);
}

export function groupNotificationsByRecency(
  items: readonly NotificationItem[],
  enabledTiers: readonly number[],
  selectedChipId: NotificationFilterChipId = "all",
  locale: Locale = "ro",
  referenceDate: Date = new Date(),
): NotificationGroup[] {
  const filtered = filterNotifications(items, enabledTiers, selectedChipId);
  const todayKey = getUtcDayKey(referenceDate);

  const todayItems: NotificationRowView[] = [];
  const earlierItems: NotificationRowView[] = [];

  for (const item of filtered) {
    const createdDate = new Date(item.created_at);
    const isToday =
      !Number.isNaN(createdDate.getTime()) && getUtcDayKey(createdDate) === todayKey;
    const rowView: NotificationRowView = {
      item,
      title: item.title_i18n[locale] ?? item.title_i18n.ro,
      body: item.body_i18n[locale] ?? item.body_i18n.ro,
      timestampLabel: formatNotificationTimestamp(item.created_at, referenceDate, locale),
      groupId: isToday ? "today" : "earlier",
    };

    if (isToday) {
      todayItems.push(rowView);
    } else {
      earlierItems.push(rowView);
    }
  }

  const groups: NotificationGroup[] = [];
  if (todayItems.length > 0) {
    groups.push({
      id: "today",
      title: locale === "en" ? "TODAY" : "AZI",
      items: todayItems,
    });
  }
  if (earlierItems.length > 0) {
    groups.push({
      id: "earlier",
      title: locale === "en" ? "EARLIER" : "MAI DEVREME",
      items: earlierItems,
    });
  }

  return groups;
}

export function markNotificationsReadLocally(
  items: readonly NotificationItem[],
  options: { notification_ids?: readonly string[]; all?: boolean },
): { items: NotificationItem[]; updatedCount: number } {
  const idSet = options.notification_ids ? new Set(options.notification_ids) : null;
  let updatedCount = 0;

  const nextItems = items.map((item) => {
    const shouldMark = Boolean(options.all) || (idSet !== null && idSet.has(item.id));
    if (shouldMark && !item.is_read) {
      updatedCount += 1;
      return { ...item, is_read: true };
    }
    return item;
  });

  return { items: nextItems, updatedCount };
}

export function normalizeDeepLinkPath(rawPath: string): string {
  const withoutScheme = rawPath.replace(/^stagebuddy:\/\//i, "/").replace(/^\/+/, "/");
  const pathOnly = withoutScheme.split("?")[0]?.split("#")[0] || "/";
  return pathOnly.startsWith("/") ? pathOnly : `/${pathOnly}`;
}

export function getRequiredTierForPath(rawPath: string): number {
  const normalized = normalizeDeepLinkPath(rawPath);
  for (const entry of ROUTE_REQUIRED_TIERS) {
    if (normalized === entry.prefix || normalized.startsWith(`${entry.prefix}/`)) {
      return entry.tier;
    }
  }
  return 0;
}

export function resolveNotificationDeepLink(
  rawPath: string,
  enabledTiers: readonly number[],
  itemRequiredTier: number = 0,
): string {
  const normalized = normalizeDeepLinkPath(rawPath);
  const pathTier = getRequiredTierForPath(normalized);
  const requiredTier = Math.max(itemRequiredTier, pathTier);

  if (!isTierAllowed(requiredTier, enabledTiers)) {
    return "/";
  }
  return normalized;
}
