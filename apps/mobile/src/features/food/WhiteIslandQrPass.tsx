import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Svg, { Circle, Rect } from "react-native-svg";
import { SafeAreaView } from "react-native-safe-area-context";
import type { FoodOrder, Locale } from "./contracts.ts";
import { expoFoodBrightnessController, triggerFoodMediumImpact } from "./expoAdapters.ts";
import { CloseIcon } from "./FoodIcons.tsx";
import { formatOrderCode, getFoodCopy, laneLetterFromId } from "./i18n.ts";
import { getFoodSemanticPalette, type ThemeMode } from "./tokensAdapter.ts";
import {
  computeTotpRingState,
  computeWhiteIslandGeometry,
  encodeWhiteIslandQrMatrix,
  resolveWhiteIslandColors,
  WhiteIslandBrightnessGuard,
} from "./whiteIslandQr.ts";

export interface WhiteIslandQrPassProps {
  readonly visible: boolean;
  readonly order: FoodOrder | null;
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly onClose: () => void;
  readonly onSimulatePickupComplete?: (orderId: string) => void;
}

export function WhiteIslandQrPass({
  visible,
  order,
  locale,
  themeMode,
  onClose,
  onSimulatePickupComplete,
}: WhiteIslandQrPassProps): React.ReactElement | null {
  const { width: screenWidth } = useWindowDimensions();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const brightnessGuardRef = useRef<WhiteIslandBrightnessGuard | null>(null);

  if (!brightnessGuardRef.current) {
    brightnessGuardRef.current = new WhiteIslandBrightnessGuard(expoFoodBrightnessController);
  }

  useEffect(() => {
    const guard = brightnessGuardRef.current;
    if (!guard) return;

    if (visible && order) {
      triggerFoodMediumImpact();
      void guard.enter();
      const timer = setInterval(() => {
        setNowMs(Date.now());
      }, 1000);
      return () => {
        clearInterval(timer);
        void guard.exit();
      };
    }

    void guard.exit();
    return undefined;
  }, [visible, order]);

  const copy = getFoodCopy(locale);
  const palette = useMemo(() => getFoodSemanticPalette(themeMode), [themeMode]);
  const geometry = useMemo(() => computeWhiteIslandGeometry(screenWidth), [screenWidth]);
  const islandColors = useMemo(
    () => resolveWhiteIslandColors(themeMode, nowMs),
    [themeMode, nowMs],
  );

  const matrix = useMemo(
    () => (order ? encodeWhiteIslandQrMatrix(order.qr_payload) : []),
    [order],
  );

  const totp = useMemo(
    () => computeTotpRingState(order?.nonce ?? "seed", nowMs),
    [order?.nonce, nowMs],
  );

  const styles = useMemo(
    () =>
      StyleSheet.create({
        backdrop: {
          flex: 1,
          backgroundColor: palette.tokens.brand.plum,
          paddingHorizontal: 16,
          justifyContent: "space-between",
        },
        topBar: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingTop: 12,
          paddingBottom: 12,
        },
        brightnessBadge: {
          backgroundColor: palette.tokens.brand.navy,
          borderRadius: 9999,
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderWidth: 1,
          borderColor: palette.tokens.border.hairline,
        },
        brightnessText: {
          color: palette.pureWhite,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "600",
          fontVariant: ["tabular-nums"],
        },
        closeBtn: {
          width: 42,
          height: 42,
          borderRadius: 14,
          backgroundColor: palette.tokens.brand.navy,
          alignItems: "center",
          justifyContent: "center",
        },
        whiteIsland: {
          width: geometry.islandSizePt,
          alignSelf: "center",
          backgroundColor: islandColors.background,
          borderRadius: 24,
          overflow: "hidden",
          alignItems: "center",
          paddingBottom: 20,
        },
        hourBar: {
          width: "100%",
          height: geometry.hourColorBarHeightPt,
          backgroundColor: islandColors.hourBarColor,
        },
        orderHeaderRow: {
          width: "100%",
          paddingHorizontal: 20,
          paddingTop: 14,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        },
        orderCodeText: {
          color: islandColors.foreground,
          fontSize: 40,
          lineHeight: 54,
          fontWeight: "800",
          fontVariant: ["tabular-nums"],
        },
        windowBadge: {
          backgroundColor: islandColors.windowBadgeBg,
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderRadius: 12,
        },
        windowBadgeText: {
          color: islandColors.windowBadgeInk,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
        },
        qrQuietFrame: {
          padding: geometry.quietZonePt,
          backgroundColor: islandColors.background,
          alignItems: "center",
          justifyContent: "center",
        },
        totpRow: {
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingHorizontal: 20,
          marginTop: 4,
        },
        totpText: {
          color: islandColors.foreground,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "600",
          fontVariant: ["tabular-nums"],
        },
        customerItemsText: {
          color: islandColors.foreground,
          fontSize: 14,
          lineHeight: 20,
          fontWeight: "700",
          textAlign: "center",
          paddingHorizontal: 20,
          marginTop: 10,
        },
        ageNoticePill: {
          marginTop: 10,
          backgroundColor: palette.qrWindowBadgeBg,
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderRadius: 9999,
        },
        ageNoticeText: {
          color: palette.qrWindowBadgeInk,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "700",
        },
        footerActions: {
          paddingBottom: 18,
          gap: 10,
        },
        pickupConfirmBtn: {
          backgroundColor: palette.tokens.brand.navy,
          borderRadius: 16,
          paddingVertical: 14,
          alignItems: "center",
        },
        pickupConfirmText: {
          color: palette.pureWhite,
          fontSize: 14,
          lineHeight: 20,
          fontWeight: "600",
        },
      }),
    [geometry, islandColors, palette],
  );

  if (!visible || !order) {
    return null;
  }

  const ringRadius = 11;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringStrokeOffset = ringCircumference * (1 - totp.progressFraction);
  const itemSummary = order.items
    .map((line) => `${line.quantity}x ${locale === "en" ? line.item.name_i18n.en : line.item.name_i18n.ro}`)
    .join(", ");
  const laneLetter = laneLetterFromId(order.lane_id);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.backdrop} edges={["top", "bottom"]}>
        <View style={styles.topBar}>
          <View style={styles.brightnessBadge} testID="qr-brightness-badge">
            <Text style={styles.brightnessText}>{copy.qrPass.brightnessLocked}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copy.qrPass.close}
            onPress={onClose}
            style={styles.closeBtn}
            testID="qr-pass-close"
          >
            <CloseIcon color={palette.pureWhite} size={20} />
          </Pressable>
        </View>

        <View style={styles.whiteIsland} testID="white-island-card">
          <View style={styles.hourBar} testID="qr-hour-color-bar" />

          <View style={styles.orderHeaderRow}>
            <Text style={styles.orderCodeText}>{formatOrderCode(order.order_number)}</Text>
            <View style={styles.windowBadge}>
              <Text style={styles.windowBadgeText}>{copy.qrPass.pickupWindow(laneLetter)}</Text>
            </View>
          </View>

          <View style={styles.qrQuietFrame} testID="white-island-quiet-zone">
            <Svg
              width={geometry.matrixSizePt}
              height={geometry.matrixSizePt}
              viewBox={`0 0 ${geometry.moduleCount} ${geometry.moduleCount}`}
            >
              <Rect
                x={0}
                y={0}
                width={geometry.moduleCount}
                height={geometry.moduleCount}
                fill={islandColors.background}
              />
              {matrix.map((row, r) =>
                row.map((dark, c) =>
                  dark ? (
                    <Rect
                      key={`${r}-${c}`}
                      x={c}
                      y={r}
                      width={1}
                      height={1}
                      fill={islandColors.foreground}
                    />
                  ) : null,
                ),
              )}
            </Svg>
          </View>

          <View style={styles.totpRow}>
            <Svg width={28} height={28} viewBox="0 0 28 28">
              <Circle
                cx={14}
                cy={14}
                r={ringRadius}
                stroke={palette.tokens.border.input}
                strokeWidth={2.5}
                fill="none"
              />
              <Circle
                cx={14}
                cy={14}
                r={ringRadius}
                stroke={palette.tokens.brand.orchidStart}
                strokeWidth={2.5}
                strokeDasharray={`${ringCircumference}`}
                strokeDashoffset={ringStrokeOffset}
                strokeLinecap="round"
                fill="none"
              />
            </Svg>
            <Text style={styles.totpText}>
              {copy.qrPass.refreshStatus(totp.remainingSeconds)} · {totp.offlineCode}
            </Text>
          </View>

          <Text style={styles.customerItemsText} numberOfLines={2}>
            {order.customer_first_name} · {itemSummary}
          </Text>

          {order.age_check_required ? (
            <View style={styles.ageNoticePill}>
              <Text style={styles.ageNoticeText}>{copy.qrPass.ageCheckNotice}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.footerActions}>
          {onSimulatePickupComplete && order.status !== "QR_SCANNED_COMPLETED" ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => onSimulatePickupComplete(order.order_id)}
              style={styles.pickupConfirmBtn}
              testID="qr-simulate-pickup"
            >
              <Text style={styles.pickupConfirmText}>
                {locale === "ro"
                  ? "Confirmă ridicarea la ghișeu (+1h check-in)"
                  : "Mark picked up at window (+1h check-in)"}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}
