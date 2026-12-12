import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Locale, LiveCamera } from "./contracts";
import { formatCompactCount } from "../../../../../packages/shared/src/index.ts";
import type { StageCopy } from "./i18n";
import { STAGE_UI_GEOMETRY } from "./motion";
import { EyeIcon, LiveDotIcon, PlayIcon } from "./StageIcons";
import { resolveStageInks, type ThemeMode, type ThemeTokens } from "./tokensAdapter";

export interface LiveCamerasBandProps {
  readonly cameras: readonly LiveCamera[];
  readonly copy: StageCopy;
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly tokens: ThemeTokens;
  readonly onOpenCamera: (camera: LiveCamera) => void;
}

/** Band 3: "Transmisiune live" (2 camere) — stage plum + crowd navy cards. */
export function LiveCamerasBand({
  cameras,
  copy,
  locale,
  themeMode,
  tokens,
  onOpenCamera
}: LiveCamerasBandProps) {
  const inks = resolveStageInks(themeMode, tokens);

  return (
    <View style={styles.band}>
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: tokens.text.primary }]}>
          {copy.liveBroadcastTitle}
        </Text>
        <Text style={[styles.count, { color: tokens.text.secondary }]}>{copy.twoCameras}</Text>
      </View>
      <View style={styles.cameraRow}>
        {cameras.map((camera) => {
          const surface = camera.kind === "stage" ? tokens.brand.plum : tokens.brand.navy;
          const title = locale === "ro" ? camera.titleRo : camera.titleEn;
          return (
            <Pressable
              key={camera.id}
              accessibilityRole="button"
              accessibilityLabel={`${title} — ${copy.openCameraA11y}`}
              disabled={!camera.isLive}
              onPress={() => onOpenCamera(camera)}
              style={[styles.cameraCard, { backgroundColor: surface }]}
            >
              <View style={styles.cameraTopRow}>
                {camera.isLive ? (
                  <View style={styles.livePill}>
                    <LiveDotIcon color={tokens.accent.coral} size={8} />
                    <Text style={[styles.livePillText, { color: inks.onDarkSurface }]}>
                      {copy.liveNow}
                    </Text>
                  </View>
                ) : (
                  <Text style={[styles.unavailable, { color: inks.onDarkMuted }]}>
                    {copy.broadcastUnavailable}
                  </Text>
                )}
                {camera.isLive ? (
                  <View style={styles.viewers}>
                    <EyeIcon color={inks.onDarkMuted} size={14} />
                    <Text style={[styles.viewersText, { color: inks.onDarkMuted }]}>
                      {formatCompactCount(camera.viewers, locale)}
                    </Text>
                  </View>
                ) : null}
              </View>

              {camera.isLive ? (
                <View style={[styles.playCircle, { borderColor: inks.chipBorder }]}>
                  <PlayIcon color={inks.onDarkSurface} size={22} />
                </View>
              ) : (
                <View style={styles.playCircle} />
              )}

              <Text style={[styles.cameraTitle, { color: inks.onDarkSurface }]}>{title}</Text>
            </Pressable>
          );
        })}
      </View>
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
  count: {
    fontSize: 14,
    fontWeight: "600"
  },
  cameraRow: {
    flexDirection: "row",
    gap: 12
  },
  cameraCard: {
    flex: 1,
    borderRadius: STAGE_UI_GEOMETRY.cameraRadius,
    padding: 14,
    aspectRatio: 1,
    justifyContent: "space-between"
  },
  cameraTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  livePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5
  },
  livePillText: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.5
  },
  unavailable: {
    fontSize: 11,
    fontWeight: "600",
    flexShrink: 1
  },
  viewers: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4
  },
  viewersText: {
    fontSize: 12,
    fontWeight: "600",
    fontVariant: ["tabular-nums"]
  },
  playCircle: {
    alignSelf: "center",
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  cameraTitle: {
    fontSize: 14,
    fontWeight: "700"
  }
});
