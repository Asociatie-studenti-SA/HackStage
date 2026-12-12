import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { triggerImpactLightHaptic } from "../../components/ui/haptics";
import { formatCompactMetric, RANKS_COPY } from "./i18n";
import { ChevronRightIcon, PlatformGlyphIcon } from "./RanksIcons";
import { getPublicitateBadgeText } from "./scoring";
import {
  getRanksSemanticPalette,
  RANKS_GEOMETRY,
  type ThemeMode,
} from "./themeAdapter";
import type { LeaderboardEntry, Locale, PlatformOverviewCardData } from "./types";

export interface OverviewPlatformCardProps {
  readonly card: PlatformOverviewCardData;
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly onPressDrillDown: (card: PlatformOverviewCardData) => void;
}

export function OverviewPlatformCard({
  card,
  locale,
  themeMode,
  onPressDrillDown,
}: OverviewPlatformCardProps): React.ReactElement {
  const copy = RANKS_COPY[locale];
  const palette = useMemo(() => getRanksSemanticPalette(themeMode), [themeMode]);
  const badgeStyle = palette.platformBadges[card.platform_id];
  const isMapCard = card.platform_id === "map_explorers";

  const styles = useMemo(
    () =>
      StyleSheet.create({
        card: {
          backgroundColor: palette.tokens.brand.plum,
          borderRadius: RANKS_GEOMETRY.cardRadius,
          padding: 16,
          marginBottom: 14,
          borderWidth: themeMode === "sunlight_hbm" ? 1.5 : 0,
          borderColor: palette.tokens.border.hairline,
        },
        cardPressed: {
          transform: [{ scale: 0.985 }],
          opacity: 0.95,
        },
        headerRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 14,
        },
        headerLeft: {
          flexDirection: "row",
          alignItems: "center",
          flex: 1,
          gap: 12,
        },
        platformBadge: {
          width: RANKS_GEOMETRY.platformBadgeSize,
          height: RANKS_GEOMETRY.platformBadgeSize,
          borderRadius: RANKS_GEOMETRY.platformBadgeRadius,
          backgroundColor: badgeStyle.bg,
          alignItems: "center",
          justifyContent: "center",
        },
        headerTextCol: {
          flex: 1,
        },
        titleRow: {
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
        },
        platformTitle: {
          fontSize: 18,
          lineHeight: 24,
          fontWeight: "700",
          color: palette.onPlumPrimary,
          includeFontPadding: false,
        },
        sourcePill: {
          paddingHorizontal: 8,
          paddingVertical: 2,
          borderRadius: 999,
          backgroundColor: palette.onPlumWell,
        },
        sourcePillText: {
          fontSize: 10,
          lineHeight: 14,
          fontWeight: "600",
          color: palette.onPlumSecondary,
          includeFontPadding: false,
        },
        subtitle: {
          fontSize: 12,
          lineHeight: 17,
          color: palette.onPlumSecondary,
          marginTop: 2,
          includeFontPadding: false,
        },
        chevronButton: {
          width: 36,
          height: 36,
          borderRadius: 12,
          backgroundColor: palette.onPlumWell,
          alignItems: "center",
          justifyContent: "center",
          marginLeft: 8,
        },
        rankRow: {
          flexDirection: "row",
          alignItems: "center",
          paddingVertical: 10,
          gap: 10,
        },
        rankRowDivider: {
          borderTopWidth: 1,
          borderTopColor: palette.onPlumDivider,
        },
        medalCircle: {
          width: RANKS_GEOMETRY.medalSize,
          height: RANKS_GEOMETRY.medalSize,
          borderRadius: 9999,
          alignItems: "center",
          justifyContent: "center",
        },
        medalGold: {
          backgroundColor: palette.medalGoldBg,
        },
        medalSilver: {
          backgroundColor: palette.medalSilverBg,
        },
        medalBronze: {
          backgroundColor: palette.medalBronzeBg,
        },
        medalText: {
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "800",
          color: palette.medalInk,
          fontVariant: ["tabular-nums"],
          includeFontPadding: false,
        },
        initialsCircle: {
          width: RANKS_GEOMETRY.medalSize,
          height: RANKS_GEOMETRY.medalSize,
          borderRadius: 9999,
          backgroundColor: palette.onPlumWell,
          alignItems: "center",
          justifyContent: "center",
        },
        initialsText: {
          fontSize: 11,
          lineHeight: 15,
          fontWeight: "700",
          color: palette.onPlumPrimary,
          includeFontPadding: false,
        },
        handleCol: {
          flex: 1,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          flexWrap: "wrap",
        },
        handleText: {
          fontSize: 14,
          lineHeight: 20,
          fontWeight: "600",
          color: palette.onPlumPrimary,
          includeFontPadding: false,
        },
        publicitateBadge: {
          paddingHorizontal: 6,
          paddingVertical: 2,
          borderRadius: 999,
          backgroundColor: palette.publicitateBg,
          borderWidth: 1,
          borderColor: palette.publicitateBorder,
        },
        publicitateText: {
          fontSize: 10,
          lineHeight: 14,
          fontWeight: "700",
          color: palette.publicitateInk,
          includeFontPadding: false,
        },
        metricText: {
          fontSize: 15,
          lineHeight: 20,
          fontWeight: "700",
          color: palette.onPlumPrimary,
          fontVariant: ["tabular-nums"],
          includeFontPadding: false,
        },
      }),
    [badgeStyle.bg, palette, themeMode],
  );

  const sourceLabel =
    card.source_mode === "offline_snapshot"
      ? copy.offlineSavedBadge
      : card.source_mode === "demo_snapshot"
        ? copy.demoSnapshotBadge
        : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${copy.a11y.openBoardPrefix} ${card.title_i18n[locale]}`}
      onPress={() => {
        triggerImpactLightHaptic();
        onPressDrillDown(card);
      }}
      style={({ pressed }) => [styles.card, pressed ? styles.cardPressed : null]}
      testID={`overview-card-${card.platform_id}`}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View style={styles.platformBadge}>
            <PlatformGlyphIcon platform={card.platform_id} color={badgeStyle.ink} size={20} />
          </View>

          <View style={styles.headerTextCol}>
            <View style={styles.titleRow}>
              <Text style={styles.platformTitle} numberOfLines={1}>
                {card.title_i18n[locale]}
              </Text>
              {sourceLabel ? (
                <View style={styles.sourcePill}>
                  <Text style={styles.sourcePillText} numberOfLines={1}>
                    {sourceLabel}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.subtitle} numberOfLines={1}>
              {isMapCard ? card.subtitle_i18n[locale] : copy.windowSubtitles[card.window]}
            </Text>
          </View>
        </View>

        <View style={styles.chevronButton} hitSlop={8}>
          <ChevronRightIcon color={palette.onPlumPrimary} size={18} />
        </View>
      </View>

      {card.top_three.map((entry: LeaderboardEntry, idx: number) => {
        const publicitateText = getPublicitateBadgeText(entry);
        return (
          <View
            key={entry.id}
            style={[styles.rankRow, idx > 0 ? styles.rankRowDivider : null]}
          >
            <View
              style={[
                styles.medalCircle,
                entry.rank === 1
                  ? styles.medalGold
                  : entry.rank === 2
                    ? styles.medalSilver
                    : styles.medalBronze,
              ]}
            >
              <Text style={styles.medalText}>{entry.rank}</Text>
            </View>

            <View style={styles.initialsCircle}>
              <Text style={styles.initialsText}>{entry.initials}</Text>
            </View>

            <View style={styles.handleCol}>
              <Text style={styles.handleText} numberOfLines={1}>
                {entry.handle}
              </Text>
              {publicitateText ? (
                <View style={styles.publicitateBadge}>
                  <Text style={styles.publicitateText}>{publicitateText}</Text>
                </View>
              ) : null}
            </View>

            <Text style={styles.metricText}>
              {formatCompactMetric(entry.metric_value, locale, isMapCard)}
            </Text>
          </View>
        );
      })}
    </Pressable>
  );
}
