import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { SentimentSnapshot } from "./contracts";
import type { StageCopy } from "./i18n";
import { STAGE_UI_GEOMETRY } from "./motion";
import {
  SENTIMENT_NOTCH_WIDTH,
  buildSentimentBarModel
} from "./sentiment";
import { ThumbDownIcon, ThumbUpIcon } from "./StageIcons";
import { resolveStageInks, type ThemeMode, type ThemeTokens } from "./tokensAdapter";

export interface SentimentBarProps {
  readonly snapshot: SentimentSnapshot;
  readonly copy: StageCopy;
  readonly themeMode: ThemeMode;
  readonly tokens: ThemeTokens;
  readonly onVote: (choice: "up" | "down") => void;
}

/**
 * Numberless split sentiment bar (docs/SPEC.md Section 8.2).
 *
 * Renders green (left, 👍) vs red (right, 👎) split by the clamped positive
 * fraction, with a mandatory 2px pure-white center notch. It NEVER prints a
 * number or a percent: the fill width is the only quantitative signal.
 */
export function SentimentBar({
  snapshot,
  copy,
  themeMode,
  tokens,
  onVote
}: SentimentBarProps) {
  const inks = resolveStageInks(themeMode, tokens);
  const model = buildSentimentBarModel(snapshot);
  const positivePercent = model.positiveFraction * 100;

  const positiveColor = model.frozen ? tokens.text.muted : tokens.status.positive;
  const negativeColor = model.frozen ? tokens.text.muted : tokens.status.negative;

  if (model.phase === "PRE_QUORUM") {
    return (
      <View style={styles.wrap}>
        <View style={[styles.warmTrack, { backgroundColor: inks.sentimentFrame }]} />
        <Text style={[styles.caption, { color: inks.onDarkMuted }]}>
          {copy.crowdPulseWarming}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.upvoteA11y}
          hitSlop={12}
          onPress={() => onVote("up")}
        >
          <ThumbUpIcon color={positiveColor} />
        </Pressable>

        <View
          style={[styles.bar, { borderColor: inks.sentimentFrame }]}
          accessibilityRole="progressbar"
          accessibilityLabel={copy.crowdPulse}
        >
          <View
            style={[
              styles.positiveFill,
              { backgroundColor: positiveColor, width: `${positivePercent}%` }
            ]}
          />
          <View style={[styles.negativeFill, { backgroundColor: negativeColor }]} />
          <View style={[styles.notch, { backgroundColor: inks.notch }]} />
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.downvoteA11y}
          hitSlop={12}
          onPress={() => onVote("down")}
        >
          <ThumbDownIcon color={negativeColor} />
        </Pressable>
      </View>
      <Text style={[styles.caption, { color: inks.onDarkMuted }]}>
        {model.frozen ? copy.votingClosed : copy.crowdPulse}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 6
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  bar: {
    flex: 1,
    height: STAGE_UI_GEOMETRY.sentimentBarHeight,
    borderRadius: STAGE_UI_GEOMETRY.sentimentBarRadius,
    borderWidth: 1,
    overflow: "hidden",
    flexDirection: "row",
    position: "relative"
  },
  positiveFill: {
    height: "100%"
  },
  negativeFill: {
    height: "100%",
    flex: 1
  },
  notch: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: "50%",
    width: SENTIMENT_NOTCH_WIDTH,
    marginLeft: -SENTIMENT_NOTCH_WIDTH / 2
  },
  warmTrack: {
    height: STAGE_UI_GEOMETRY.sentimentBarHeight,
    borderRadius: STAGE_UI_GEOMETRY.sentimentBarRadius
  },
  caption: {
    fontSize: 12,
    fontWeight: "600"
  }
});
