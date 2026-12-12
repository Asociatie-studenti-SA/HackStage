import React, { useCallback } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import type { TopTrack } from "./contracts";
import type { StageCopy } from "./i18n";
import { STAGE_UI_GEOMETRY } from "./motion";
import { ChevronRightIcon, PlayIcon } from "./StageIcons";
import { type ThemeMode, type ThemeTokens } from "./tokensAdapter";

export interface TopTracksBandProps {
  readonly tracks: readonly TopTrack[];
  readonly copy: StageCopy;
  readonly themeMode: ThemeMode;
  readonly tokens: ThemeTokens;
  readonly onPlay: (track: TopTrack) => void;
  readonly onSeeAll: () => void;
}

/** Band 2: "Cele mai ascultate piese" horizontal track cards (Toate >). */
export function TopTracksBand({
  tracks,
  copy,
  tokens,
  onPlay,
  onSeeAll
}: TopTracksBandProps) {
  const renderItem = useCallback(
    ({ item }: { item: TopTrack }) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={copy.playTrackA11y}
        onPress={() => onPlay(item)}
        style={[styles.trackCard, { backgroundColor: tokens.brand.plum }]}
      >
        <View style={[styles.playBadge, { backgroundColor: tokens.brand.orchidEnd }]}>
          <PlayIcon color={tokens.bg.canvas} size={18} />
        </View>
        <Text numberOfLines={2} style={[styles.trackTitle, { color: tokens.bg.surface }]}>
          {item.title}
        </Text>
      </Pressable>
    ),
    [copy.playTrackA11y, onPlay, tokens]
  );

  return (
    <View style={styles.band}>
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: tokens.text.primary }]}>{copy.topTracksTitle}</Text>
        <Pressable
          accessibilityRole="link"
          onPress={onSeeAll}
          hitSlop={10}
          style={styles.seeAll}
        >
          <Text style={[styles.seeAllText, { color: tokens.brand.orchidText }]}>
            {copy.topTracksSeeAll}
          </Text>
          <ChevronRightIcon color={tokens.brand.orchidText} size={16} />
        </Pressable>
      </View>
      <FlashList
        data={tracks as TopTrack[]}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyExtractor={(item) => item.id}
        getItemType={() => "track"}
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
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  title: {
    fontSize: 18,
    fontWeight: "700"
  },
  seeAll: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2
  },
  seeAllText: {
    fontSize: 14,
    fontWeight: "600"
  },
  listContent: {
    paddingRight: 12
  },
  trackCard: {
    width: STAGE_UI_GEOMETRY.trackCardSize,
    height: STAGE_UI_GEOMETRY.trackCardSize,
    borderRadius: STAGE_UI_GEOMETRY.trackCardRadius,
    marginRight: 12,
    padding: 12,
    justifyContent: "space-between"
  },
  playBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center"
  },
  trackTitle: {
    fontSize: 13,
    fontWeight: "600"
  }
});
