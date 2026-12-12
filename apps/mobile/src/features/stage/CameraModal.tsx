import React from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import type { Locale, LiveCamera } from "./contracts";
import type { StageCopy } from "./i18n";
import { resolveStageInks, type ThemeMode, type ThemeTokens } from "./tokensAdapter";

export interface CameraModalProps {
  readonly camera: LiveCamera | null;
  readonly copy: StageCopy;
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly tokens: ThemeTokens;
  readonly onClose: () => void;
}

/** Fullscreen expo-video playback for a selected camera, or an unavailable notice. */
export function CameraModal({
  camera,
  copy,
  locale,
  themeMode,
  tokens,
  onClose
}: CameraModalProps) {
  const inks = resolveStageInks(themeMode, tokens);
  const streamUrl = camera?.streamUrl ?? "";

  const player = useVideoPlayer(streamUrl, (instance) => {
    instance.loop = true;
    instance.muted = false;
    if (streamUrl) instance.play();
  });

  const visible = camera !== null;
  const title = camera ? (locale === "ro" ? camera.titleRo : camera.titleEn) : "";
  const available = Boolean(camera?.isLive && camera?.streamUrl);

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: inks.modalBackdrop }]}>
        <View style={[styles.sheet, { backgroundColor: tokens.brand.plum }]}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: inks.onDarkSurface }]}>{title}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.openCameraA11y}
              hitSlop={12}
              onPress={onClose}
            >
              <Text style={[styles.close, { color: inks.onDarkSurface }]}>×</Text>
            </Pressable>
          </View>

          {available ? (
            <VideoView
              player={player}
              contentFit="cover"
              nativeControls
              style={styles.video}
            />
          ) : (
            <View style={styles.unavailableBox}>
              <Text style={[styles.unavailable, { color: inks.onDarkMuted }]}>
                {copy.broadcastUnavailable}
              </Text>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    padding: 16
  },
  sheet: {
    borderRadius: 24,
    padding: 16,
    gap: 14
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  title: {
    fontSize: 18,
    fontWeight: "700"
  },
  close: {
    fontSize: 28,
    fontWeight: "700",
    lineHeight: 28
  },
  video: {
    width: "100%",
    aspectRatio: 9 / 16,
    borderRadius: 16,
    overflow: "hidden"
  },
  unavailableBox: {
    width: "100%",
    aspectRatio: 9 / 16,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center"
  },
  unavailable: {
    fontSize: 15,
    fontWeight: "600"
  }
});
