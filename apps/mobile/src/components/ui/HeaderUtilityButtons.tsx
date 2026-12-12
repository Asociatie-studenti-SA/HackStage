import React, { useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { resolveOnBrandPalette } from "../../state/navigation.mjs";
import { useAppState } from "../../state/AppStateContext";
import { triggerSelectionHaptic } from "./haptics";
import { TabGlyphIcon } from "./TabGlyphIcon";

export interface HeaderUtilityButtonsProps {
  readonly variant?: "default" | "onFeed";
  readonly unreadCount?: number;
  readonly showSettings?: boolean;
  readonly showNotifications?: boolean;
  readonly onPressSettings?: () => void;
  readonly onPressNotifications?: () => void;
}

const HIT_SLOP_PT = 6;

export function HeaderUtilityButtons({
  variant = "default",
  unreadCount,
  showSettings = true,
  showNotifications = true,
  onPressSettings,
  onPressNotifications,
}: HeaderUtilityButtonsProps): React.ReactElement {
  const router = useRouter();
  const { copy, themeMode, tokens, unreadNotificationCount } = useAppState();
  const effectiveUnread = unreadCount ?? unreadNotificationCount;
  const onBrand = useMemo(
    () => resolveOnBrandPalette(themeMode, tokens),
    [themeMode, tokens],
  );

  const isOnFeed = variant === "onFeed";
  const buttonSurfaceColor = isOnFeed ? tokens.brand.plum : tokens.bg.sunken;
  const iconColor = isOnFeed ? onBrand.onBrandTextColor : tokens.text.primary;

  const styles = useMemo(
    () =>
      StyleSheet.create({
        row: {
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
        },
        iconButton: {
          width: 42,
          height: 42,
          borderRadius: 14,
          backgroundColor: buttonSurfaceColor,
          borderWidth: themeMode === "sunlight_hbm" ? 1.5 : 1,
          borderColor: isOnFeed ? tokens.brand.navy : tokens.border.hairline,
          alignItems: "center",
          justifyContent: "center",
        },
        iconButtonPressed: {
          opacity: 0.85,
          transform: [{ scale: 0.96 }],
        },
        unreadDot: {
          position: "absolute",
          top: 8,
          right: 8,
          width: 8,
          height: 8,
          borderRadius: 4,
          backgroundColor: tokens.accent.coral,
          borderWidth: 1.5,
          borderColor: buttonSurfaceColor,
        },
      }),
    [buttonSurfaceColor, isOnFeed, themeMode, tokens],
  );

  const handleOpenSettings = () => {
    if (onPressSettings) {
      onPressSettings();
      return;
    }
    router.push("/settings");
  };

  const handleOpenNotifications = () => {
    if (onPressNotifications) {
      onPressNotifications();
      return;
    }
    router.push("/notifications");
  };

  const notificationsLabel =
    effectiveUnread > 0
      ? `${copy.header.notificationsLabel}, ${effectiveUnread} ${copy.header.unreadSuffix}`
      : copy.header.notificationsLabel;

  return (
    <View style={styles.row}>
      {showSettings ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.header.settingsLabel}
          hitSlop={HIT_SLOP_PT}
          onPressIn={triggerSelectionHaptic}
          onPress={handleOpenSettings}
          style={({ pressed }) => [styles.iconButton, pressed ? styles.iconButtonPressed : null]}
          testID="header-settings-button"
        >
          <TabGlyphIcon name="settings" color={iconColor} size={20} strokeWidth={2} />
        </Pressable>
      ) : null}

      {showNotifications ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={notificationsLabel}
          hitSlop={HIT_SLOP_PT}
          onPressIn={triggerSelectionHaptic}
          onPress={handleOpenNotifications}
          style={({ pressed }) => [styles.iconButton, pressed ? styles.iconButtonPressed : null]}
          testID="header-notifications-button"
        >
          <TabGlyphIcon name="bell" color={iconColor} size={20} strokeWidth={2} />
          {effectiveUnread > 0 ? <View style={styles.unreadDot} testID="header-unread-dot" /> : null}
        </Pressable>
      ) : null}
    </View>
  );
}
