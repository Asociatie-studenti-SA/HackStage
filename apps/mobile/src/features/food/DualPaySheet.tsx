import React, { useEffect, useMemo } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { computeOrderVat, type CheckoutDraftState } from "./cartAndVat.ts";
import type { FoodCart, FoodVendor, Locale, PaymentRail } from "./contracts.ts";
import { CloseIcon } from "./FoodIcons.tsx";
import { formatCountdownSeconds, formatRonFromBani, getFoodCopy } from "./i18n.ts";
import { getFoodSemanticPalette, type ThemeMode } from "./tokensAdapter.ts";

export interface DualPaySheetProps {
  readonly visible: boolean;
  readonly cart: FoodCart;
  readonly checkout: CheckoutDraftState;
  readonly walletBalanceBani: number;
  readonly fastAlternativeStalls: readonly FoodVendor[];
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly onSelectRail: (rail: PaymentRail) => void;
  readonly onToggleFiscalReceipt: (next: boolean) => void;
  readonly onSubmitPay: () => void;
  readonly onTickHoldCountdown: () => void;
  readonly onConfirmKitchenAccept: () => void;
  readonly onTriggerKitchenVoid: () => void;
  readonly onPickFastStall: (vendor: FoodVendor) => void;
  readonly onClose: () => void;
}

export function DualPaySheet({
  visible,
  cart,
  checkout,
  walletBalanceBani,
  fastAlternativeStalls,
  locale,
  themeMode,
  onSelectRail,
  onToggleFiscalReceipt,
  onSubmitPay,
  onTickHoldCountdown,
  onConfirmKitchenAccept,
  onTriggerKitchenVoid,
  onPickFastStall,
  onClose,
}: DualPaySheetProps): React.ReactElement | null {
  const copy = getFoodCopy(locale);
  const palette = useMemo(() => getFoodSemanticPalette(themeMode), [themeMode]);
  const vat = useMemo(() => computeOrderVat(cart.lines), [cart.lines]);

  useEffect(() => {
    if (!visible || checkout.phase !== "awaiting_kitchen") {
      return undefined;
    }
    const interval = setInterval(() => {
      onTickHoldCountdown();
    }, 1000);
    return () => clearInterval(interval);
  }, [visible, checkout.phase, onTickHoldCountdown]);

  const insufficientWristband =
    checkout.paymentRail === "wristband" && walletBalanceBani < vat.total_bani;

  const styles = useMemo(
    () =>
      StyleSheet.create({
        backdrop: {
          flex: 1,
          backgroundColor: palette.modalBackdrop,
          justifyContent: "flex-end",
        },
        sheet: {
          backgroundColor: palette.tokens.bg.surface,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          paddingHorizontal: 18,
          paddingTop: 12,
          paddingBottom: 20,
          borderTopWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
          gap: 14,
        },
        handle: {
          width: 44,
          height: 5,
          borderRadius: 9999,
          backgroundColor: palette.tokens.border.input,
          alignSelf: "center",
        },
        headerRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        },
        title: {
          color: palette.tokens.text.primary,
          fontSize: 18,
          lineHeight: 24,
          fontWeight: "700",
          flex: 1,
        },
        closeBtn: {
          width: 38,
          height: 38,
          borderRadius: 12,
          backgroundColor: palette.tokens.bg.sunken,
          alignItems: "center",
          justifyContent: "center",
        },
        metaText: {
          color: palette.tokens.text.secondary,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "500",
        },
        railTrack: {
          flexDirection: "row",
          backgroundColor: palette.tokens.bg.sunken,
          borderRadius: 14,
          padding: 4,
          gap: 4,
        },
        railPill: {
          flex: 1,
          paddingVertical: 10,
          borderRadius: 11,
          alignItems: "center",
          justifyContent: "center",
        },
        railPillActive: {
          backgroundColor: palette.tokens.bg.surface,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
        },
        railText: {
          color: palette.tokens.text.secondary,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "600",
        },
        railTextActive: {
          color: palette.tokens.text.primary,
          fontWeight: "700",
        },
        walletCard: {
          backgroundColor: palette.tokens.bg.sunken,
          borderRadius: 16,
          paddingHorizontal: 14,
          paddingVertical: 12,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
        },
        walletBalance: {
          color: palette.tokens.text.primary,
          fontSize: 14,
          lineHeight: 20,
          fontWeight: "700",
          fontVariant: ["tabular-nums"],
        },
        feeBadge: {
          backgroundColor: palette.fastBadgeBg,
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: 9999,
        },
        feeBadgeText: {
          color: palette.fastBadgeInk,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "700",
          fontVariant: ["tabular-nums"],
        },
        noticeText: {
          color: palette.tokens.text.secondary,
          fontSize: 12,
          lineHeight: 17,
        },
        errorText: {
          color: palette.tokens.status.negative,
          fontSize: 12,
          lineHeight: 17,
          fontWeight: "600",
        },
        receiptRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingVertical: 4,
        },
        receiptLabel: {
          color: palette.tokens.text.primary,
          fontSize: 14,
          lineHeight: 20,
          fontWeight: "600",
        },
        vatText: {
          color: palette.tokens.text.muted,
          fontSize: 12,
          lineHeight: 16,
          fontVariant: ["tabular-nums"],
        },
        payBtn: {
          borderRadius: 16,
          paddingVertical: 15,
          alignItems: "center",
          justifyContent: "center",
        },
        payBtnDisabled: {
          opacity: 0.5,
        },
        payBtnText: {
          color: palette.primaryCtaInk,
          fontSize: 15,
          lineHeight: 20,
          fontWeight: "700",
          fontVariant: ["tabular-nums"],
        },
        kitchenBox: {
          backgroundColor: palette.tokens.brand.plum,
          borderRadius: 18,
          padding: 16,
          gap: 10,
        },
        kitchenTimerText: {
          color: palette.pureWhite,
          fontSize: 16,
          lineHeight: 22,
          fontWeight: "700",
          fontVariant: ["tabular-nums"],
        },
        kitchenActionsRow: {
          flexDirection: "row",
          gap: 8,
        },
        kitchenBtn: {
          flex: 1,
          backgroundColor: palette.tokens.brand.navy,
          borderRadius: 12,
          paddingVertical: 10,
          paddingHorizontal: 10,
          alignItems: "center",
        },
        kitchenBtnText: {
          color: palette.pureWhite,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "600",
          textAlign: "center",
        },
        voidedCard: {
          backgroundColor: palette.surgeBg,
          borderRadius: 16,
          padding: 14,
          gap: 8,
        },
        voidedTitle: {
          color: palette.surgeInk,
          fontSize: 15,
          lineHeight: 20,
          fontWeight: "700",
        },
        fastStallRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          backgroundColor: palette.tokens.bg.surface,
          borderRadius: 12,
          paddingHorizontal: 12,
          paddingVertical: 10,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
        },
        fastStallName: {
          color: palette.tokens.text.primary,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
        },
        fastStallWait: {
          color: palette.fastBadgeInk,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "700",
        },
      }),
    [palette],
  );

  if (!visible) {
    return null;
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.backdrop} edges={["bottom"]}>
        <View style={styles.sheet} testID="dual-pay-sheet">
          <View style={styles.handle} />

          <View style={styles.headerRow}>
            <Text style={styles.title} numberOfLines={1}>
              {copy.checkout.title(cart.vendor_name ?? "")}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.qrPass.close}
              onPress={onClose}
              style={styles.closeBtn}
            >
              <CloseIcon color={palette.tokens.text.primary} size={18} />
            </Pressable>
          </View>

          <Text style={styles.metaText}>
            {copy.checkout.summaryMeta(
              cart.zone_label ?? "Zona A",
              cart.prep_min ?? 15,
              cart.prep_max ?? 20,
            )}
          </Text>

          {checkout.phase === "draft" ? (
            <>
              <View style={styles.railTrack}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onSelectRail("card")}
                  style={[styles.railPill, checkout.paymentRail === "card" ? styles.railPillActive : null]}
                  testID="rail-card-btn"
                >
                  <Text
                    style={[
                      styles.railText,
                      checkout.paymentRail === "card" ? styles.railTextActive : null,
                    ]}
                  >
                    {copy.checkout.railCard}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onSelectRail("wristband")}
                  style={[
                    styles.railPill,
                    checkout.paymentRail === "wristband" ? styles.railPillActive : null,
                  ]}
                  testID="rail-wristband-btn"
                >
                  <Text
                    style={[
                      styles.railText,
                      checkout.paymentRail === "wristband" ? styles.railTextActive : null,
                    ]}
                  >
                    {copy.checkout.railWristband}
                  </Text>
                </Pressable>
              </View>

              {checkout.paymentRail === "wristband" ? (
                <View style={styles.walletCard}>
                  <Text style={styles.walletBalance}>
                    {copy.checkout.wristbandBalance(formatRonFromBani(walletBalanceBani, locale))}
                  </Text>
                  <View style={styles.feeBadge}>
                    <Text style={styles.feeBadgeText}>{copy.checkout.wristbandFeeBadge}</Text>
                  </View>
                </View>
              ) : (
                <Text style={styles.noticeText}>{copy.checkout.cardHoldNotice}</Text>
              )}

              {insufficientWristband ? (
                <Text style={styles.errorText}>{copy.checkout.insufficientBalance}</Text>
              ) : null}

              <View style={styles.receiptRow}>
                <Text style={styles.receiptLabel}>{copy.checkout.fiscalReceiptLabel}</Text>
                <Switch
                  value={checkout.printFiscalReceipt}
                  onValueChange={onToggleFiscalReceipt}
                  trackColor={{
                    false: palette.tokens.border.input,
                    true: palette.tokens.brand.orchidStart,
                  }}
                  thumbColor={palette.pureWhite}
                  testID="fiscal-receipt-switch"
                />
              </View>

              <Text style={styles.vatText}>
                {copy.checkout.vatBreakdownLabel(
                  formatRonFromBani(vat.vat_11_bani, locale),
                  formatRonFromBani(vat.vat_21_bani, locale),
                )}
              </Text>

              <Pressable
                accessibilityRole="button"
                disabled={insufficientWristband || cart.lines.length === 0}
                onPress={onSubmitPay}
                style={insufficientWristband ? styles.payBtnDisabled : null}
                testID="checkout-pay-cta"
              >
                <LinearGradient
                  colors={[...palette.primaryCtaGradient]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.payBtn}
                >
                  <Text style={styles.payBtnText}>
                    {copy.checkout.payCta(formatRonFromBani(vat.total_bani, locale))}
                  </Text>
                </LinearGradient>
              </Pressable>
            </>
          ) : null}

          {checkout.phase === "awaiting_kitchen" ? (
            <View style={styles.kitchenBox} testID="card-hold-countdown-box">
              <Text style={styles.kitchenTimerText}>
                {copy.checkout.waitingKitchen(
                  formatCountdownSeconds(checkout.cardHoldRemainingSeconds),
                )}
              </Text>
              <Text style={styles.noticeText}>{copy.checkout.cardHoldNotice}</Text>
              <View style={styles.kitchenActionsRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={onConfirmKitchenAccept}
                  style={styles.kitchenBtn}
                  testID="kitchen-accept-btn"
                >
                  <Text style={styles.kitchenBtnText}>{copy.checkout.simulateKitchenAccept}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={onTriggerKitchenVoid}
                  style={styles.kitchenBtn}
                  testID="kitchen-void-btn"
                >
                  <Text style={styles.kitchenBtnText}>{copy.checkout.simulateKitchenReject}</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {checkout.phase === "hold_voided" ? (
            <View style={styles.voidedCard} testID="card-hold-voided-card">
              <Text style={styles.voidedTitle}>{copy.checkout.holdVoidedTitle}</Text>
              <Text style={styles.noticeText}>{copy.checkout.holdVoidedBody}</Text>
              {fastAlternativeStalls.map((stall) => (
                <Pressable
                  key={stall.id}
                  accessibilityRole="button"
                  onPress={() => onPickFastStall(stall)}
                  style={styles.fastStallRow}
                >
                  <Text style={styles.fastStallName}>{stall.name}</Text>
                  <Text style={styles.fastStallWait}>
                    {copy.fastWaitBadge(stall.wait_minutes + 1)} · {stall.zone_label}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}
