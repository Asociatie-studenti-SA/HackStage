import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "expo-router";
import {
  Camera,
  isScannedCode,
  useCameraDevice,
  useCameraPermission,
  useObjectOutput,
  usePreviewOutput,
  type ScannedObject,
  type ScannedObjectType,
} from "react-native-vision-camera";
import { openKdsNonceStore, triggerKdsFloodFeedback } from "./expoAdapters";
import {
  buildKdsCameraConfig,
  KDS_COPY,
  KdsController,
  type KdsFloodState,
  type KdsLocale,
  type KdsManualOrder,
} from "./kdsEngine";
import { getKdsSandboxPubkey } from "./sandboxKey";
import { getKdsPalette, KDS_GEOMETRY } from "./tokensAdapter";

export interface VendorScanScreenProps {
  readonly locale: KdsLocale;
  readonly laneId: number;
  readonly vendorId?: string;
  readonly manualOrders?: readonly KdsManualOrder[];
}

const palette = getKdsPalette();

/**
 * Vendor KDS (docs/SPEC.md Section 10.2): VisionCamera ['qr-code'] only, 'preview'
 * resolution, camera active only while focused, 1200 ms lock, 56 pt torch,
 * manual order-number fallback, static floods. AMBER 18+ stays until staff decides.
 */
export function VendorScanScreen({
  locale,
  laneId,
  vendorId,
  manualOrders,
}: VendorScanScreenProps): React.ReactElement {
  const copy = KDS_COPY[locale];
  const controller = useMemo(
    () =>
      new KdsController({
        publicKey32: getKdsSandboxPubkey(),
        laneId,
        vendorId,
        nonceStore: openKdsNonceStore(),
        locale,
        manualOrders,
      }),
    [laneId, vendorId, locale, manualOrders],
  );

  const [flood, setFlood] = useState<KdsFloodState>(controller.flood);
  const [torchOn, setTorchOn] = useState(false);
  const [focused, setFocused] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const [manualOpen, setManualOpen] = useState(false);
  const [manualText, setManualText] = useState("");
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const device = useCameraDevice("back");
  const { hasPermission, requestPermission } = useCameraPermission();

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setForeground(s === "active"));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!hasPermission) {
      void requestPermission();
    }
  }, [hasPermission, requestPermission]);

  const showFlood = useCallback(
    (next: KdsFloodState) => {
      setFlood(next);
      triggerKdsFloodFeedback(next.tone);
      if (dismissTimer.current) {
        clearTimeout(dismissTimer.current);
        dismissTimer.current = null;
      }
      if (next.autoDismissAfterMs !== null && !next.requiresManualDismiss) {
        dismissTimer.current = setTimeout(() => {
          if (controller.dismiss(Date.now())) {
            setFlood(controller.flood);
          }
        }, next.autoDismissAfterMs);
      }
    },
    [controller],
  );

  useEffect(
    () => () => {
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
    },
    [],
  );

  const camera = buildKdsCameraConfig({ screenFocused: focused, appForeground: foreground, torchOn });

  const objectTypes = useMemo<ScannedObjectType[]>(
    () => camera.codeTypes.map((codeType) => (codeType === "qr-code" ? "qr" : codeType)),
    [camera.codeTypes],
  );
  const previewOutput = usePreviewOutput();
  const objectOutput = useObjectOutput({
    types: objectTypes,
    onObjectsScanned: useCallback(
      (objects: ScannedObject[]) => {
        for (const obj of objects) {
          if (!isScannedCode(obj) || !obj.value) continue;
          const outcome = controller.handleScan(obj.value, Date.now());
          if (outcome.kind === "FLOOD") showFlood(outcome.flood);
          break;
        }
      },
      [controller, showFlood],
    ),
  });

  const submitManual = () => {
    const n = Number.parseInt(manualText.replace(/\D/g, ""), 10);
    if (!Number.isFinite(n)) return;
    const outcome = controller.handleManualEntry(n, Date.now());
    if (outcome.kind === "FLOOD") showFlood(outcome.flood);
    setManualText("");
    setManualOpen(false);
  };

  const swatch = palette.floods[flood.tone];
  const floodVisible = flood.tone !== "IDLE";

  return (
    <View style={styles.root} accessibilityLabel={copy.screenTitle}>
      {device && hasPermission ? (
        <Camera
          style={StyleSheet.absoluteFill}
          device={device}
          isActive={camera.isActive && hasPermission && !!device}
          outputs={[previewOutput, objectOutput]}
          torchMode={camera.torch}
        />
      ) : (
        <View style={styles.cameraFallback}>
          <Text style={styles.hint}>{copy.cameraDenied}</Text>
        </View>
      )}

      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.torch}
          accessibilityState={{ selected: torchOn }}
          onPress={() => setTorchOn((v) => !v)}
          style={[styles.torchButton, torchOn ? styles.torchButtonOn : null]}
        >
          <Text style={[styles.torchLabel, torchOn ? styles.torchLabelOn : null]}>{copy.torch}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.manual}
          onPress={() => setManualOpen((v) => !v)}
          style={styles.manualButton}
        >
          <Text style={styles.manualLabel}>{copy.manual}</Text>
        </Pressable>
      </View>

      {manualOpen ? (
        <View style={styles.manualSheet}>
          <Text style={styles.manualPrompt}>{copy.manualPrompt}</Text>
          <TextInput
            value={manualText}
            onChangeText={setManualText}
            keyboardType="number-pad"
            maxLength={6}
            style={styles.manualInput}
            accessibilityLabel={copy.manualPrompt}
            onSubmitEditing={submitManual}
          />
          <Pressable accessibilityRole="button" onPress={submitManual} style={styles.confirmButton}>
            <Text style={styles.confirmLabel}>{copy.manualSubmit}</Text>
          </Pressable>
        </View>
      ) : null}

      {!floodVisible ? (
        <View style={styles.hintBar}>
          <Text style={styles.hint}>{copy.idleHint}</Text>
        </View>
      ) : (
        <View
          style={[styles.flood, { backgroundColor: swatch.background }]}
          accessibilityLiveRegion="assertive"
          accessibilityRole="alert"
        >
          {flood.orderCode ? (
            <Text style={[styles.orderCode, { color: swatch.ink }]}>{flood.orderCode}</Text>
          ) : null}
          <Text style={[styles.floodTitle, { color: swatch.ink }]}>{flood.title}</Text>
          {flood.detail ? (
            <Text style={[styles.floodDetail, { color: swatch.ink }]}>{flood.detail}</Text>
          ) : null}

          {flood.requiresManualDismiss ? (
            <View style={styles.amberActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => showFlood(controller.confirmAgeVerified(Date.now()))}
                style={[styles.confirmButton, styles.amberConfirm]}
              >
                <Text style={styles.confirmLabel}>{copy.ageConfirm}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setFlood(controller.refuseAgeCheck(Date.now()))}
                style={[styles.confirmButton, styles.amberRefuse]}
              >
                <Text style={[styles.confirmLabel, { color: swatch.ink }]}>{copy.ageRefuse}</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              style={StyleSheet.absoluteFill}
              onPress={() => {
                if (controller.dismiss(Date.now())) setFlood(controller.flood);
              }}
            />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.canvas },
  cameraFallback: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.canvas,
  },
  topBar: {
    position: "absolute",
    top: KDS_GEOMETRY.headerPaddingPt * 3,
    left: KDS_GEOMETRY.headerPaddingPt,
    right: KDS_GEOMETRY.headerPaddingPt,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  torchButton: {
    width: KDS_GEOMETRY.torchButtonPt,
    height: KDS_GEOMETRY.torchButtonPt,
    borderRadius: KDS_GEOMETRY.torchButtonPt / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  torchButtonOn: { backgroundColor: palette.torchActiveBg },
  torchLabel: { color: palette.canvasInk, fontSize: 11, fontWeight: "700" },
  torchLabelOn: { color: palette.torchActiveInk },
  manualButton: {
    minHeight: KDS_GEOMETRY.manualButtonMinHeightPt,
    paddingHorizontal: KDS_GEOMETRY.headerPaddingPt,
    borderRadius: KDS_GEOMETRY.cornerRadiusPt,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  manualLabel: { color: palette.canvasInk, fontSize: 16, fontWeight: "700", fontVariant: ["tabular-nums"] },
  manualSheet: {
    position: "absolute",
    top: KDS_GEOMETRY.headerPaddingPt * 3 + KDS_GEOMETRY.torchButtonPt + 12,
    left: KDS_GEOMETRY.headerPaddingPt,
    right: KDS_GEOMETRY.headerPaddingPt,
    padding: KDS_GEOMETRY.headerPaddingPt,
    borderRadius: KDS_GEOMETRY.cornerRadiusPt,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    gap: 12,
  },
  manualPrompt: { color: palette.mutedInk, fontSize: 15, fontWeight: "600" },
  manualInput: {
    height: KDS_GEOMETRY.keypadKeySizePt,
    borderRadius: KDS_GEOMETRY.cornerRadiusPt,
    borderWidth: 1,
    borderColor: palette.border,
    color: palette.canvasInk,
    fontSize: 32,
    fontWeight: "800",
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  hintBar: {
    position: "absolute",
    bottom: KDS_GEOMETRY.headerPaddingPt * 3,
    left: KDS_GEOMETRY.headerPaddingPt,
    right: KDS_GEOMETRY.headerPaddingPt,
    alignItems: "center",
  },
  hint: { color: palette.canvasInk, fontSize: 17, fontWeight: "600", textAlign: "center" },
  flood: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: KDS_GEOMETRY.headerPaddingPt * 2,
    gap: 16,
    opacity: 1,
  },
  orderCode: {
    fontSize: KDS_GEOMETRY.orderNumberSizePt,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  floodTitle: {
    fontSize: KDS_GEOMETRY.floodTitleSizePt,
    fontWeight: "900",
    textAlign: "center",
    letterSpacing: 0.5,
  },
  floodDetail: { fontSize: KDS_GEOMETRY.floodDetailSizePt, fontWeight: "700", textAlign: "center" },
  amberActions: { alignSelf: "stretch", gap: 12, marginTop: 24, zIndex: 2 },
  confirmButton: {
    minHeight: KDS_GEOMETRY.confirmButtonHeightPt,
    borderRadius: KDS_GEOMETRY.cornerRadiusPt,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: KDS_GEOMETRY.headerPaddingPt,
    backgroundColor: palette.canvas,
  },
  amberConfirm: { backgroundColor: palette.canvas },
  amberRefuse: { backgroundColor: palette.floods.AMBER.background, borderWidth: 2, borderColor: palette.canvas },
  confirmLabel: { color: palette.canvasInk, fontSize: 18, fontWeight: "800" },
});
