import React, { useEffect, useRef } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming
} from "react-native-reanimated";
import type { StageCopy } from "./i18n";
import { BrightnessGuard, type PreparedCue } from "./lightshow";
import { expoBrightnessController } from "./expoAdapters";
import { resolveMosaicPalette, resolveStageInks, type ThemeMode, type ThemeTokens } from "./tokensAdapter";

export interface LightshowOverlayProps {
  readonly cue: PreparedCue | null;
  readonly copy: StageCopy;
  readonly themeMode: ThemeMode;
  readonly tokens: ThemeTokens;
  readonly onClose: () => void;
}

/**
 * Full-screen safe-mosaic lightshow fallback. The pulse period is derived from
 * the already-clamped effective frequency, so the overlay can never exceed
 * 2.5 Hz (0.5 Hz in Gentle Glow), and every colour is a safe non-red swatch.
 */
export function LightshowOverlay({
  cue,
  copy,
  themeMode,
  tokens,
  onClose
}: LightshowOverlayProps) {
  const inks = resolveStageInks(themeMode, tokens);
  const palette = resolveMosaicPalette(themeMode, tokens);
  const progress = useSharedValue(0);
  const brightnessGuardRef = useRef(new BrightnessGuard(expoBrightnessController));

  const hz = cue?.effectiveHz ?? 0;
  const halfPeriodMs = hz > 0 ? 1000 / (hz * 2) : 0;

  useEffect(() => {
    const guard = brightnessGuardRef.current;
    if (!cue || hz <= 0) {
      progress.value = 0;
      void guard.exit();
      return;
    }
    void guard.enter(1);
    progress.value = 0;
    progress.value = withRepeat(
      withTiming(1, { duration: halfPeriodMs }),
      -1,
      true,
      undefined,
      ReduceMotion.System
    );
    return () => {
      void guard.exit();
    };
  }, [cue, halfPeriodMs, hz, progress]);

  const swatches = cue ? cue.swatches.map((name) => palette[name]) : [];

  const animatedStyle = useAnimatedStyle(() => {
    if (swatches.length === 0) {
      return { backgroundColor: tokens.brand.plum };
    }
    const index = Math.min(
      swatches.length - 1,
      Math.floor(progress.value * swatches.length)
    );
    return { backgroundColor: swatches[index] };
  });

  return (
    <Modal visible={cue !== null} animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.fill} onPress={onClose} accessibilityRole="button">
        <Animated.View style={[styles.fill, animatedStyle]} />
        <View style={styles.caption}>
          <Text style={[styles.captionText, { color: inks.onDarkSurface }]}>
            {copy.lightshowSafety}
          </Text>
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1
  },
  caption: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 48,
    alignItems: "center"
  },
  captionText: {
    fontSize: 13,
    fontWeight: "700"
  }
});
