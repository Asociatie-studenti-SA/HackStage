import React, { useMemo, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { FlashList } from "@shopify/flash-list";
import * as Haptics from "expo-haptics";

import {
  countUnreadNotifications,
  getCopy,
  getDerivedModalSurfaces,
  getThemeTokens,
  getVisibleNotificationChips,
  groupNotificationsByRecency,
  resolveNotificationDeepLink,
  resolveSelectedNotificationChip,
  SettingsVectorIcon,
  shouldShowNotificationChipStrip,
  type NotificationCategory,
  type NotificationFilterChipId,
  type NotificationRowView,
  type ThemeTokens,
  type VectorIconName,
  useSettingsStore,
} from "../src/features/settings";

type NotificationFeedListEntry =
  | {
      kind: "header";
      id: string;
      title: string;
      showMarkAll: boolean;
    }
  | {
      kind: "row";
      id: string;
      row: NotificationRowView;
      isFirstInGroup: boolean;
      isLastInGroup: boolean;
    };

function triggerSelectionHaptic(): void {
  try {
    if (Platform.OS !== "web") {
      void Haptics.selectionAsync();
    }
  } catch {
    // Ignore haptic failures on unsupported hardware.
  }
}

function resolveNotificationIconName(
  iconType: string,
  category: NotificationCategory,
): VectorIconName {
  if (iconType === "calendar-clock") return "calendar-clock";
  if (iconType === "trending-up") return "trending-up";
  if (iconType === "alert-triangle") return "alert-triangle";
  if (category === "stage") return "mic";
  if (category === "collab") return "handshake";
  if (category === "food") return "utensils";
  if (category === "leaderboard") return "trending-up";
  if (category === "safety") return "alert-triangle";
  return "video";
}

function resolveNotificationPlateColor(
  accentToken: string,
  category: NotificationCategory,
  tokens: ThemeTokens,
): string {
  const normalized = accentToken.split(".").pop() ?? accentToken;
  if (normalized === "navy") return tokens.brand.navy;
  if (normalized === "coral") return tokens.accent.coral;
  if (normalized === "positive") return tokens.status.positive;
  if (normalized === "warning") return tokens.status.warning;
  if (normalized === "plum") return tokens.brand.plum;
  if (normalized === "orchidStart" || normalized === "orchidText") return tokens.brand.orchidStart;
  if (category === "collab" || category === "safety") return tokens.accent.coral;
  if (category === "food") return tokens.status.warning;
  if (category === "leaderboard") return tokens.status.positive;
  return tokens.brand.orchidStart;
}

export default function NotificationsScreen(): React.ReactElement {
  const router = useRouter();
  const { settings, notifications, enabledTiers, markNotificationsRead } = useSettingsStore();

  const [selectedChipId, setSelectedChipId] = useState<NotificationFilterChipId>("all");

  const tokens = useMemo(() => getThemeTokens(settings.theme_mode), [settings.theme_mode]);
  const surfaces = useMemo(
    () => getDerivedModalSurfaces(settings.theme_mode),
    [settings.theme_mode],
  );
  const copy = useMemo(() => getCopy(settings.locale), [settings.locale]);

  const showChipStrip = useMemo(
    () => shouldShowNotificationChipStrip(enabledTiers),
    [enabledTiers],
  );
  const visibleChips = useMemo(
    () => getVisibleNotificationChips(enabledTiers, settings.locale),
    [enabledTiers, settings.locale],
  );
  const activeChipId = useMemo(
    () => resolveSelectedNotificationChip(selectedChipId, enabledTiers),
    [selectedChipId, enabledTiers],
  );
  const unreadCount = useMemo(
    () => countUnreadNotifications(notifications, enabledTiers),
    [notifications, enabledTiers],
  );

  const listEntries = useMemo<NotificationFeedListEntry[]>(() => {
    const groups = groupNotificationsByRecency(
      notifications,
      enabledTiers,
      activeChipId,
      settings.locale,
      new Date(),
    );
    const entries: NotificationFeedListEntry[] = [];

    groups.forEach((group, groupIndex) => {
      entries.push({
        kind: "header",
        id: `header-${group.id}`,
        title: group.title,
        showMarkAll: groupIndex === 0,
      });

      group.items.forEach((row, itemIndex) => {
        entries.push({
          kind: "row",
          id: row.item.id,
          row,
          isFirstInGroup: itemIndex === 0,
          isLastInGroup: itemIndex === group.items.length - 1,
        });
      });
    });

    return entries;
  }, [notifications, enabledTiers, activeChipId, settings.locale]);

  const handleClose = (): void => {
    triggerSelectionHaptic();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  const handleMarkAllRead = (): void => {
    triggerSelectionHaptic();
    void markNotificationsRead({ all: true });
  };

  const handlePressRow = (row: NotificationRowView): void => {
    triggerSelectionHaptic();
    if (!row.item.is_read) {
      void markNotificationsRead({ notification_ids: [row.item.id] });
    }
    const targetRoute = resolveNotificationDeepLink(
      row.item.deep_link_path,
      enabledTiers,
      row.item.required_tier,
    );
    router.replace(targetRoute as never);
  };

  const handleOpenSettings = (): void => {
    triggerSelectionHaptic();
    router.push("/settings");
  };

  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      style={[styles.safeArea, { backgroundColor: tokens.bg.canvas }]}
    >
      <View style={styles.headerRow}>
        <Text
          style={[styles.headerTitle, { color: tokens.text.primary }]}
          maxFontSizeMultiplier={1.25}
        >
          {copy.notificationsTitle}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.cancel}
          hitSlop={8}
          onPress={handleClose}
          style={({ pressed }) => [
            styles.closeButton,
            { backgroundColor: tokens.bg.sunken, opacity: pressed ? 0.78 : 1 },
          ]}
        >
          <SettingsVectorIcon name="x" color={tokens.text.primary} size={20} />
        </Pressable>
      </View>

      {showChipStrip ? (
        <View style={styles.chipStrip}>
          {visibleChips.map((chip) => {
            const isSelected = chip.id === activeChipId;
            return (
              <Pressable
                key={chip.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: isSelected }}
                onPress={() => {
                  triggerSelectionHaptic();
                  setSelectedChipId(chip.id);
                }}
                style={({ pressed }) => [
                  styles.filterChip,
                  {
                    backgroundColor: isSelected
                      ? tokens.brand.orchidStart
                      : tokens.bg.sunken,
                    opacity: pressed ? 0.84 : 1,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.15}
                  style={[
                    styles.filterChipText,
                    {
                      color: isSelected ? surfaces.onDarkInk : tokens.text.primary,
                    },
                  ]}
                >
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <FlashList
        data={listEntries}
        keyExtractor={(entry) => entry.id}
        getItemType={(entry) => entry.kind}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View
            style={[
              styles.emptyCard,
              {
                backgroundColor: tokens.bg.surface,
                borderColor: tokens.border.hairline,
                borderWidth: surfaces.hairlineWidth,
              },
            ]}
          >
            <View
              style={[
                styles.emptyIconCircle,
                { backgroundColor: tokens.brand.orchidSoft },
              ]}
            >
              <SettingsVectorIcon
                name="bell"
                color={tokens.brand.orchidText}
                size={22}
              />
            </View>
            <Text style={[styles.emptyTitle, { color: tokens.text.primary }]}>
              {copy.emptyNotificationsTitle}
            </Text>
            <Text style={[styles.emptyBody, { color: tokens.text.secondary }]}>
              {copy.emptyNotificationsBody}
            </Text>
          </View>
        }
        ListFooterComponent={
          <Pressable
            accessibilityRole="button"
            onPress={handleOpenSettings}
            style={({ pressed }) => [
              styles.manageButton,
              {
                backgroundColor: tokens.brand.orchidSoft,
                opacity: pressed ? 0.82 : 1,
              },
            ]}
          >
            <SettingsVectorIcon
              name="settings"
              color={tokens.brand.orchidText}
              size={18}
            />
            <Text
              style={[styles.manageButtonText, { color: tokens.brand.orchidText }]}
            >
              {copy.manageNotifications}
            </Text>
            <SettingsVectorIcon
              name="chevron-right"
              color={tokens.brand.orchidText}
              size={18}
            />
          </Pressable>
        }
        renderItem={({ item }) => {
          if (item.kind === "header") {
            return (
              <View style={styles.groupHeaderRow}>
                <Text style={[styles.groupHeaderTitle, { color: tokens.text.secondary }]}>
                  {item.title}
                </Text>
                {item.showMarkAll ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={unreadCount === 0}
                    hitSlop={8}
                    onPress={handleMarkAllRead}
                    style={({ pressed }) => [{ opacity: pressed ? 0.68 : unreadCount === 0 ? 0.5 : 1 }]}
                  >
                    <Text
                      style={[
                        styles.markReadText,
                        { color: tokens.brand.orchidText },
                      ]}
                    >
                      {copy.markAllRead}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            );
          }

          const { row, isFirstInGroup, isLastInGroup } = item;
          const plateBg = resolveNotificationPlateColor(
            row.item.accent_token,
            row.item.category,
            tokens,
          );
          const iconName = resolveNotificationIconName(
            row.item.icon_type,
            row.item.category,
          );

          return (
            <Pressable
              accessibilityRole="button"
              onPress={() => handlePressRow(row)}
              style={({ pressed }) => [
                styles.notificationCardRow,
                {
                  backgroundColor: tokens.bg.surface,
                  borderColor: tokens.border.hairline,
                  borderLeftWidth: surfaces.hairlineWidth,
                  borderRightWidth: surfaces.hairlineWidth,
                  borderTopWidth: isFirstInGroup ? surfaces.hairlineWidth : 0,
                  borderBottomWidth: isLastInGroup ? surfaces.hairlineWidth : 0,
                  borderTopLeftRadius: isFirstInGroup ? 20 : 0,
                  borderTopRightRadius: isFirstInGroup ? 20 : 0,
                  borderBottomLeftRadius: isLastInGroup ? 20 : 0,
                  borderBottomRightRadius: isLastInGroup ? 20 : 0,
                  marginBottom: isLastInGroup ? 16 : 0,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}
            >
              <View style={styles.notificationRowInner}>
                <View style={[styles.iconPlate, { backgroundColor: plateBg }]}>
                  <SettingsVectorIcon
                    name={iconName}
                    color={surfaces.onDarkInk}
                    size={20}
                  />
                </View>

                <View style={styles.rowTextColumn}>
                  <Text
                    style={[styles.rowTitle, { color: tokens.text.primary }]}
                    numberOfLines={2}
                  >
                    {row.title}
                  </Text>
                  <Text
                    style={[styles.rowBody, { color: tokens.text.secondary }]}
                    numberOfLines={2}
                  >
                    {row.body}
                  </Text>
                </View>

                <View style={styles.rowMetaColumn}>
                  <Text style={[styles.rowTimestamp, { color: tokens.text.muted }]}>
                    {row.timestampLabel}
                  </Text>
                  {!row.item.is_read ? (
                    <View
                      style={[
                        styles.unreadDot,
                        { backgroundColor: tokens.accent.coral },
                      ]}
                    />
                  ) : null}
                </View>
              </View>

              {!isLastInGroup ? (
                <View
                  style={[
                    styles.rowDivider,
                    {
                      backgroundColor: tokens.border.hairline,
                      height: surfaces.hairlineWidth,
                    },
                  ]}
                />
              ) : null}
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 12,
  },
  headerTitle: {
    fontSize: 30,
    lineHeight: 40,
    fontWeight: "700",
    includeFontPadding: false,
  },
  closeButton: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  chipStrip: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  filterChip: {
    borderRadius: 9999,
    paddingHorizontal: 15,
    paddingVertical: 9,
    minHeight: 38,
    justifyContent: "center",
  },
  filterChipText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    includeFontPadding: false,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 28,
  },
  groupHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 4,
    paddingTop: 4,
    paddingBottom: 8,
  },
  groupHeaderTitle: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    letterSpacing: 0.6,
    includeFontPadding: false,
  },
  markReadText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    includeFontPadding: false,
  },
  notificationCardRow: {
    overflow: "hidden",
  },
  notificationRowInner: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  iconPlate: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  rowTextColumn: {
    flex: 1,
    paddingRight: 10,
  },
  rowTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
    includeFontPadding: false,
  },
  rowBody: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "400",
    marginTop: 3,
    includeFontPadding: false,
  },
  rowMetaColumn: {
    alignItems: "flex-end",
    justifyContent: "space-between",
    minWidth: 42,
    gap: 10,
  },
  rowTimestamp: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
  },
  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 9999,
  },
  rowDivider: {
    marginLeft: 70,
  },
  emptyCard: {
    borderRadius: 20,
    padding: 24,
    alignItems: "center",
    marginVertical: 12,
  },
  emptyIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "700",
    marginBottom: 4,
    includeFontPadding: false,
  },
  emptyBody: {
    fontSize: 14,
    lineHeight: 19,
    textAlign: "center",
    includeFontPadding: false,
  },
  manageButton: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 15,
    minHeight: 52,
    marginTop: 6,
    gap: 10,
  },
  manageButtonText: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "600",
    includeFontPadding: false,
  },
});
