import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import type { Locale, SentimentSnapshot, StageChip, StageSet } from "./contracts";
import type { StageCopy } from "./i18n";
import { STAGE_UI_GEOMETRY } from "./motion";
import { SentimentBar } from "./SentimentBar";
import { LiveDotIcon } from "./StageIcons";
import { resolveStageInks, type ThemeMode, type ThemeTokens } from "./tokensAdapter";

export interface LiveHeroProps {
  readonly set: StageSet;
  readonly sentiment: SentimentSnapshot;
  readonly copy: StageCopy;
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly tokens: ThemeTokens;
  readonly onOpenArtist: () => void;
  readonly onVote: (choice: "up" | "down") => void;
  readonly onPressLightshow: () => void;
}

function chipLabel(chip: StageChip, locale: Locale): string {
  const text = locale === "ro" ? chip.labelRo : chip.labelEn;
  return chip.glyph ? `${chip.glyph} ${text}` : text;
}

/**
 * Band 1: Deep Plum LIVE ACUM hero (brand.plum, borderRadius 24).
 * Tapping the card opens the 88% artist bio/bookmark modal.
 */
export function LiveHero({
  set,
  sentiment,
  copy,
  locale,
  themeMode,
  tokens,
  onOpenArtist,
  onVote,
  onPressLightshow
}: LiveHeroProps) {
  const inks = resolveStageInks(themeMode, tokens);
  const stageName = locale === "ro" ? set.stageNameRo : set.stageNameEn;

  return (
    <View style={[styles.card, { backgroundColor: tokens.brand.plum }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={copy.openArtistA11y}
        onPress={onOpenArtist}
      >
        <View style={styles.topRow}>
          <Text style={[styles.stageLabel, { color: inks.onDarkMuted }]}>
            {`${stageName} · ${set.startLabel}–${set.endLabel}`}
          </Text>
          <View style={styles.liveTag}>
            <LiveDotIcon color={tokens.accent.coral} />
            <Text style={[styles.liveTagText, { color: inks.onDarkSurface }]}>
              {copy.liveNow}
            </Text>
          </View>
        </View>

        <View style={styles.artistRow}>
          <Text style={[styles.artistName, { color: inks.onDarkSurface }]}>{set.artist.name}</Text>
          {set.artist.cutoutUrl ? (
            <View style={styles.cutoutWrap}>
              <Image
                source={{ uri: set.artist.cutoutUrl }}
                style={styles.cutout}
                contentFit="contain"
                recyclingKey={set.artist.id}
                accessibilityIgnoresInvertColors
              />
              <LinearGradient
                colors={[inks.cutoutScrim, tokens.brand.plum]}
                style={styles.cutoutScrim}
                pointerEvents="none"
              />
            </View>
          ) : null}
        </View>

        <View style={styles.chipGrid}>
          {set.chips.map((chip) =>
            chip.kind === "lightshow" ? (
              <Pressable
                key={chip.kind}
                accessibilityRole="button"
                accessibilityLabel={chipLabel(chip, locale)}
                onPress={onPressLightshow}
                style={[
                  styles.chip,
                  { backgroundColor: inks.chipFill, borderColor: inks.chipBorder }
                ]}
              >
                <Text style={[styles.chipText, { color: inks.onDarkSurface }]}>
                  {chipLabel(chip, locale)}
                </Text>
              </Pressable>
            ) : (
              <View
                key={chip.kind}
                style={[
                  styles.chip,
                  { backgroundColor: inks.chipFill, borderColor: inks.chipBorder }
                ]}
              >
                <Text style={[styles.chipText, { color: inks.onDarkSurface }]}>
                  {chipLabel(chip, locale)}
                </Text>
              </View>
            )
          )}
        </View>

        <View style={styles.progressBlock}>
          <View style={[styles.progressTrack, { backgroundColor: inks.progressTrack }]}>
            <View
              style={[
                styles.progressFill,
                {
                  backgroundColor: inks.progressFill,
                  width: `${Math.max(0, Math.min(1, set.progress)) * 100}%`
                }
              ]}
            />
          </View>
          <View style={styles.progressLabels}>
            <Text style={[styles.progressLabel, { color: inks.onDarkMuted }]}>
              {`${copy.startLabel} ${set.startLabel}`}
            </Text>
            <Text style={[styles.progressLabel, { color: inks.onDarkMuted }]}>
              {`${copy.endLabel} ${set.endLabel}`}
            </Text>
          </View>
        </View>
      </Pressable>

      <SentimentBar
        snapshot={sentiment}
        copy={copy}
        themeMode={themeMode}
        tokens={tokens}
        onVote={onVote}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: STAGE_UI_GEOMETRY.heroRadius,
    padding: 18,
    gap: 16
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  stageLabel: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.4,
    flexShrink: 1
  },
  liveTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6
  },
  liveTagText: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.6
  },
  artistRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    minHeight: 72
  },
  artistName: {
    fontSize: 32,
    fontWeight: "700",
    letterSpacing: 0.5,
    flexShrink: 1
  },
  cutoutWrap: {
    width: 108,
    height: 108
  },
  cutout: {
    width: "100%",
    height: "100%"
  },
  cutoutScrim: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 36
  },
  chipGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  chip: {
    borderRadius: STAGE_UI_GEOMETRY.chipRadius,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 14,
    minWidth: "47%"
  },
  chipText: {
    fontSize: 13,
    fontWeight: "600"
  },
  progressBlock: {
    gap: 6
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: "hidden"
  },
  progressFill: {
    height: "100%",
    borderRadius: 3
  },
  progressLabels: {
    flexDirection: "row",
    justifyContent: "space-between"
  },
  progressLabel: {
    fontSize: 11,
    fontWeight: "600"
  }
});
