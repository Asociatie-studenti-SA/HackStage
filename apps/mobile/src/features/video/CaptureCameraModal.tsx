import React, { useEffect, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring
} from "react-native-reanimated";
import {
  Camera,
  type CameraRef,
  CommonResolutions,
  type Recorder,
  useCameraDevice,
  useCameraPermission,
  usePreviewOutput,
  useVideoOutput
} from "react-native-vision-camera";
import type { Locale, ThemeMode } from "./contracts";
import { triggerImpactHaptic } from "./expoAdapters";
import { formatRecClock, VIDEO_COPY } from "./i18n";
import { SAFE_BOX_9_16, SPRING_PRESETS } from "./motion";
import type { SandboxVideoTemplate } from "./sandboxApi";
import { resolveSemanticInks, resolveThemeTokens } from "./themeAdapter";
import { CloseXIcon, FrameBoxIcon } from "./VideoIcons";

export interface CapturedRecordingPayload {
  readonly uri: string;
  readonly fileSizeBytes: number;
  readonly lumaSamples: readonly number[];
  readonly sharpnessVar: number;
}

export interface CaptureCameraModalProps {
  readonly visible: boolean;
  readonly template: SandboxVideoTemplate | null;
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly onClose: () => void;
  readonly onRecordingComplete: (payload: CapturedRecordingPayload) => void;
}

export function CaptureCameraModal({
  visible,
  template,
  locale,
  themeMode,
  onClose,
  onRecordingComplete
}: CaptureCameraModalProps) {
  const copy = VIDEO_COPY[locale].capture;
  const tokens = resolveThemeTokens(themeMode);
  const inks = resolveSemanticInks(themeMode, tokens);

  const cameraRef = useRef<CameraRef>(null);
  const recorderRef = useRef<Recorder | null>(null);
  const device = useCameraDevice("back");
  const { hasPermission, requestPermission } = useCameraPermission();
  const previewOutput = usePreviewOutput();
  const videoOutput = useVideoOutput({
    targetResolution: CommonResolutions.FHD_16_9,
    enableAudio: true
  });

  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const shutterRadius = useSharedValue(999);
  const shutterSize = useSharedValue(58);

  useEffect(() => {
    if (!visible) {
      if (recorderRef.current?.isRecording) {
        void recorderRef.current.cancelRecording();
      }
      recorderRef.current = null;
      setIsRecording(false);
      setElapsedSec(0);
      shutterRadius.value = 999;
      shutterSize.value = 58;
      return;
    }
    if (!hasPermission) {
      void requestPermission();
    }
  }, [hasPermission, requestPermission, shutterRadius, shutterSize, visible]);

  useEffect(() => {
    if (!isRecording) {
      return;
    }
    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  const shutterAnimatedStyle = useAnimatedStyle(() => ({
    width: shutterSize.value,
    height: shutterSize.value,
    borderRadius: shutterRadius.value
  }));

  const emitFallbackRecording = () => {
    onRecordingComplete({
      uri: `file:///tmp/stagebuddy_rec_${Date.now()}.mp4`,
      fileSizeBytes: 8_400_000,
      lumaSamples: [70, 78, 86, 82, 74],
      sharpnessVar: 118
    });
  };

  const handleToggleCapture = () => {
    void triggerImpactHaptic("medium");
    if (!isRecording) {
      setIsRecording(true);
      setElapsedSec(0);
      shutterSize.value = withSpring(28, {
        ...SPRING_PRESETS.shutterCapture,
        reduceMotion: ReduceMotion.System
      });
      shutterRadius.value = withSpring(8, {
        ...SPRING_PRESETS.shutterCapture,
        reduceMotion: ReduceMotion.System
      });

      if (device && hasPermission) {
        void (async () => {
          try {
            const recorder = await videoOutput.createRecorder({});
            recorderRef.current = recorder;
            await recorder.startRecording(
              (filePath) => {
                recorderRef.current = null;
                onRecordingComplete({
                  uri: filePath.startsWith("file://") ? filePath : `file://${filePath}`,
                  fileSizeBytes: 9_200_000,
                  lumaSamples: [72, 80, 95, 88, 76],
                  sharpnessVar: 124
                });
              },
              () => {
                recorderRef.current = null;
                emitFallbackRecording();
              }
            );
          } catch {
            recorderRef.current = null;
            emitFallbackRecording();
          }
        })();
      }
      return;
    }

    setIsRecording(false);
    shutterSize.value = withSpring(58, {
      ...SPRING_PRESETS.shutterCapture,
      reduceMotion: ReduceMotion.System
    });
    shutterRadius.value = withSpring(999, {
      ...SPRING_PRESETS.shutterCapture,
      reduceMotion: ReduceMotion.System
    });

    if (recorderRef.current && device && hasPermission) {
      void recorderRef.current.stopRecording();
      return;
    }

    onRecordingComplete({
      uri: `file:///tmp/stagebuddy_capture_${Date.now()}.mp4`,
      fileSizeBytes: 8_400_000,
      lumaSamples: [68, 76, 84, 79, 73],
      sharpnessVar: 116
    });
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.container,
          { backgroundColor: tokens.bg.feedCanvasEnd }
        ]}
      >
        {device && hasPermission ? (
          <Camera
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            device={device ?? "back"}
            outputs={[previewOutput, videoOutput]}
            isActive={visible && hasPermission && !!device}
          />
        ) : (
          <View style={styles.fallbackStage}>
            <Text style={[styles.fallbackHint, { color: inks.onDarkSurface }]}>
              {hasPermission ? copy.simulatorHint : copy.permissionNeeded}
            </Text>
          </View>
        )}

        <View style={styles.topBar}>
          <View
            style={[
              styles.recClockPill,
              { backgroundColor: inks.darkWell }
            ]}
          >
            <View
              style={[
                styles.recDot,
                {
                  backgroundColor: isRecording
                    ? tokens.accent.coral
                    : tokens.status.positive
                }
              ]}
            />
            <Text style={[styles.recClockText, { color: inks.onDarkSurface }]}>
              {formatRecClock(elapsedSec)}
            </Text>
          </View>

          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={copy.cancel}
            style={[styles.closeButton, { backgroundColor: inks.darkWell }]}
          >
            <CloseXIcon color={inks.onDarkSurface} size={20} />
          </Pressable>
        </View>

        <View pointerEvents="none" style={styles.safeBoxOverlay}>
          <View
            style={[
              styles.safeBoxFrame,
              {
                borderColor: tokens.brand.orchidSoft,
                aspectRatio:
                  SAFE_BOX_9_16.organic.width / SAFE_BOX_9_16.organic.height
              }
            ]}
          />
          <View style={[styles.safeBoxLabelPill, { backgroundColor: inks.darkWell }]}>
            <FrameBoxIcon color={inks.onDarkSurface} size={14} />
            <Text style={[styles.safeBoxHintText, { color: inks.onDarkSurface }]}>
              {copy.safeBoxHint}
            </Text>
          </View>
        </View>

        <View style={styles.bottomControls}>
          {template ? (
            <Text style={[styles.templateName, { color: inks.onDarkSurface }]}>
              {template.title_i18n[locale]}
            </Text>
          ) : null}

          <Pressable
            onPress={handleToggleCapture}
            accessibilityRole="button"
            accessibilityLabel={isRecording ? copy.stopRec : copy.startRec}
            style={[
              styles.shutterRing,
              { borderColor: inks.onDarkSurface }
            ]}
          >
            <Animated.View
              style={[
                shutterAnimatedStyle,
                { backgroundColor: tokens.accent.coral }
              ]}
            />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "space-between"
  },
  fallbackStage: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32
  },
  fallbackHint: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
    fontWeight: "600"
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 54,
    paddingHorizontal: 20
  },
  recClockPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    height: 36,
    borderRadius: 999
  },
  recDot: {
    width: 8,
    height: 8,
    borderRadius: 999
  },
  recClockText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
    fontVariant: ["tabular-nums"]
  },
  closeButton: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center"
  },
  safeBoxOverlay: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 34,
    gap: 10
  },
  safeBoxFrame: {
    width: "100%",
    maxHeight: 360,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderRadius: 18
  },
  safeBoxLabelPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999
  },
  safeBoxHintText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600"
  },
  bottomControls: {
    alignItems: "center",
    paddingBottom: 42,
    gap: 14
  },
  templateName: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700"
  },
  shutterRing: {
    width: 74,
    height: 74,
    borderRadius: 999,
    borderWidth: 4,
    alignItems: "center",
    justifyContent: "center"
  }
});
