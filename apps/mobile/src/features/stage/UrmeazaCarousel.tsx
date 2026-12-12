import React, { useCallback } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import type { LineupEntry } from "./contracts";
import type { StageCopy } from "./i18n";
import { STAGE_UI_GEOMETRY } from "./motion";
import { BellIcon } from "./StageIcons";
import { resolveStageInks, type ThemeMode, type ThemeTokens } from "./tokensAdapter";

export interface UrmeazaCarouselProps {
  readonly entries: readonly LineupEntry[];
  readonly copy: StageCopy;
  readonly themeMode: ThemeMode;
  readonly tokens: ThemeTokens;
  readonly onToggleBell: (entry: LineupEntry) => void;
}

/**
 * Band 4: "Urmează:" lineup carousel (comma-below diacritics, never the typo).
 * Each card carries a T-15m bell bookmark opt-in synced to Setări & Notificări.
 */
export function UrmeazaCarousel({
  entries,
  copy,
  themeMode,
  tokens,
  onToggleBell
}: UrmeazaCarouselProps) {
  const inks = resolveStageInks(themeMode, tokens);

  const renderItem = useCallback(
    ({ item }: { item: LineupEntry }) => (
      <View style={[styles.card, { backgroundColor: tokens.brand.plum }]}>
        <View style={styles.cardTopRow}>
          <Text numberOfLines={1} style={[styles.artist, { color: inks.onDarkSurface }]}>
            {item.artistName}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: item.bellArmed }}
            accessibilityLabel={item.bellArmed ? copy.bellDisarmA11y : copy.bellArmA11y}
            hitSlop={12}
            onPress={() => onToggleBell(item)}
          >
            <BellIcon
              color={item.bellArmed ? tokens.accent.gold : inks.onDarkMuted}
              filled={item.bellArmed}
              size={20}
            />
          </Pressable>
        </View>
        <Text style={[styles.time, { color: inks.onDarkMuted }]}>
          {`${copy.startLabel} ${item.startLabel} · ${copy.endLabel} ${item.endLabel}`}
        </Text>
      </View>
    ),
    [copy, inks, onToggleBell, tokens]
  );

  return (
    <View style={styles.band}>
      <Text style={[styles.title, { color: tokens.text.primary }]}>{copy.upNext}</Text>
      <FlashList
        data={entries as LineupEntry[]}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyExtractor={(item) => item.id}
        getItemType={() => "lineup"}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  band: {
    gap: 12
  },
  title: {
    fontSize: 18,
    fontWeight: "700"
  },
  listContent: {
    paddingRight: 12
  },
  card: {
    width: STAGE_UI_GEOMETRY.lineupCardWidth,
    borderRadius: STAGE_UI_GEOMETRY.lineupCardRadius,
    marginRight: 12,
    padding: 14,
    gap: 10
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8
  },
  artist: {
    fontSize: 15,
    fontWeight: "700",
    flexShrink: 1
  },
  time: {
    fontSize: 12,
    fontWeight: "600",
    fontVariant: ["tabular-nums"]
  }
});
