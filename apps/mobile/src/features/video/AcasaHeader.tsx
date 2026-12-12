import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { AcasaSegment, Locale, ThemeMode } from "./contracts";
import { triggerSelectionHaptic } from "./expoAdapters";
import { VIDEO_COPY } from "./i18n";
import { VIDEO_UI_GEOMETRY } from "./motion";
import {
  resolveBorderWidth,
  resolveSemanticInks,
  resolveThemeTokens
} from "./themeAdapter";
import { BellIcon, GearIcon } from "./VideoIcons";

export interface AcasaHeaderProps {
  readonly activeSegment: AcasaSegment;
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly unreadNotifications: number;
  readonly onSelectSegment: (segment: AcasaSegment) => void;
  readonly onPressSettings: () => void;
  readonly onPressNotifications: () => void;
}

export function AcasaHeader({
  activeSegment,
  locale,
  themeMode,
  unreadNotifications,
  onSelectSegment,
  onPressSettings,
  onPressNotifications
}: AcasaHeaderProps) {
  const copy = VIDEO_COPY[locale];
  const tokens = resolveThemeTokens(themeMode);
  const inks = resolveSemanticInks(themeMode, tokens);
  const borderWidth = resolveBorderWidth(themeMode);
  const isFeed = activeSegment === "feed";

  const activeTextColor = isFeed ? inks.onDarkSurface : tokens.text.primary;
  const inactiveTextColor = isFeed ? inks.onDarkMuted : tokens.text.muted;
  const activeBarColor = isFeed ? inks.onDarkSurface : tokens.brand.orchidStart;
  const buttonSurfaceColor = isFeed ? tokens.bg.surface : tokens.bg.sunken;
  const buttonIconColor = isFeed
    ? themeMode === "light_plum"
      ? tokens.text.primary
      : inks.onDarkSurface
    : tokens.text.primary;

  const handleSegmentPress = (segment: AcasaSegment) => {
    void triggerSelectionHaptic();
    onSelectSegment(segment);
  };

  return (
    <View style={styles.container}>
      <View style={styles.segmentsRow}>
        <Pressable
          onPress={() => handleSegmentPress("feed")}
          hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
          accessibilityRole="tab"
          accessibilityState={{ selected: isFeed }}
          style={styles.segmentButton}
        >
          <Text
            style={[
              styles.segmentLabel,
              { color: isFeed ? activeTextColor : inactiveTextColor }
            ]}
          >
            {copy.segments.feed}
          </Text>
          <View
            style={[
              styles.segmentBar,
              {
                backgroundColor: isFeed ? activeBarColor : "transparent"
              }
            ]}
          />
        </Pressable>

        <Pressable
          onPress={() => handleSegmentPress("create")}
          hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
          accessibilityRole="tab"
          accessibilityState={{ selected: !isFeed }}
          style={styles.segmentButton}
        >
          <Text
            style={[
              styles.segmentLabel,
              { color: !isFeed ? activeTextColor : inactiveTextColor }
            ]}
          >
            {copy.segments.create}
          </Text>
          <View
            style={[
              styles.segmentBar,
              {
                backgroundColor: !isFeed ? activeBarColor : "transparent"
              }
            ]}
          />
        </Pressable>
      </View>

      <View style={styles.utilityRow}>
        <Pressable
          onPress={() => {
            void triggerSelectionHaptic();
            onPressSettings();
          }}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel={copy.header.settingsA11y}
          style={[
            styles.utilityButton,
            {
              backgroundColor: buttonSurfaceColor,
              borderColor: tokens.border.hairline,
              borderWidth: isFeed ? 0 : borderWidth
            }
          ]}
        >
          <GearIcon color={buttonIconColor} size={20} />
        </Pressable>

        <Pressable
          onPress={() => {
            void triggerSelectionHaptic();
            onPressNotifications();
          }}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel={copy.header.notificationsA11y}
          style={[
            styles.utilityButton,
            {
              backgroundColor: buttonSurfaceColor,
              borderColor: tokens.border.hairline,
              borderWidth: isFeed ? 0 : borderWidth
            }
          ]}
        >
          <BellIcon color={buttonIconColor} size={20} />
          {unreadNotifications > 0 ? (
            <View
              style={[
                styles.unreadDot,
                {
                  backgroundColor: tokens.accent.coral,
                  borderColor: buttonSurfaceColor
                }
              ]}
            />
          ) : null}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 10
  },
  segmentsRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 20
  },
  segmentButton: {
    alignItems: "center",
    minHeight: 36,
    justifyContent: "center"
  },
  segmentLabel: {
    fontSize: 20,
    lineHeight: 27,
    fontWeight: "700"
  },
  segmentBar: {
    width: VIDEO_UI_GEOMETRY.segmentBarWidth,
    height: VIDEO_UI_GEOMETRY.segmentBarHeight,
    borderRadius: 999,
    marginTop: 4
  },
  utilityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  utilityButton: {
    width: VIDEO_UI_GEOMETRY.headerIconButtonSize,
    height: VIDEO_UI_GEOMETRY.headerIconButtonSize,
    borderRadius: VIDEO_UI_GEOMETRY.headerIconRadius,
    alignItems: "center",
    justifyContent: "center"
  },
  unreadDot: {
    position: "absolute",
    top: 8,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: 999,
    borderWidth: 1.5
  }
});
