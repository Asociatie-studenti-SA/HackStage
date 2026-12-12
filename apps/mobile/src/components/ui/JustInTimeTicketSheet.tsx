import React, { useEffect, useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { resolveOnBrandPalette } from "../../state/navigation.mjs";
import { isMinorUnder16 } from "../../state/ticketValidation.mjs";
import { useAppState } from "../../state/AppStateContext";
import { triggerImpactLightHaptic, triggerSelectionHaptic } from "./haptics";
import { TabGlyphIcon } from "./TabGlyphIcon";

export function JustInTimeTicketSheet(): React.ReactElement {
  const insets = useSafeAreaInsets();
  const {
    copy,
    jitSheetVisible,
    jitPendingActionLabel,
    closeJitTicketSheet,
    linkTicket,
    themeMode,
    tokens,
  } = useAppState();

  const [ticketCode, setTicketCode] = useState("");
  const [dob, setDob] = useState("");
  const [parentalConsentToken, setParentalConsentToken] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [needsParentalField, setNeedsParentalField] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const onBrand = useMemo(
    () => resolveOnBrandPalette(themeMode, tokens),
    [themeMode, tokens],
  );

  useEffect(() => {
    if (!jitSheetVisible) {
      setErrorMessage(null);
      setSubmitting(false);
    }
  }, [jitSheetVisible]);

  useEffect(() => {
    if (isMinorUnder16(dob)) {
      setNeedsParentalField(true);
    }
  }, [dob]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        overlay: {
          flex: 1,
          justifyContent: "flex-end",
        },
        backdropPressable: {
          ...StyleSheet.absoluteFillObject,
          backgroundColor: tokens.brand.plum,
          opacity: 0.56,
        },
        sheetCard: {
          minHeight: 240,
          backgroundColor: tokens.bg.surface,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          borderTopWidth: themeMode === "sunlight_hbm" ? 1.5 : 1,
          borderLeftWidth: themeMode === "sunlight_hbm" ? 1.5 : 1,
          borderRightWidth: themeMode === "sunlight_hbm" ? 1.5 : 1,
          borderColor: tokens.border.hairline,
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: Math.max(insets.bottom, 16) + 12,
          gap: 12,
        },
        handleBar: {
          alignSelf: "center",
          width: 40,
          height: 4,
          borderRadius: 2,
          backgroundColor: tokens.border.input,
          marginBottom: 4,
        },
        headerRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        },
        titleGroup: {
          flex: 1,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
        },
        ticketBadge: {
          width: 36,
          height: 36,
          borderRadius: 12,
          backgroundColor: tokens.brand.orchidSoft,
          alignItems: "center",
          justifyContent: "center",
        },
        titleText: {
          flex: 1,
          fontSize: 18,
          lineHeight: 24,
          fontWeight: "700",
          color: tokens.text.primary,
          includeFontPadding: false,
        },
        closeButton: {
          width: 36,
          height: 36,
          borderRadius: 12,
          backgroundColor: tokens.bg.sunken,
          alignItems: "center",
          justifyContent: "center",
        },
        subtitleText: {
          fontSize: 14,
          lineHeight: 20,
          color: tokens.text.secondary,
          includeFontPadding: false,
        },
        actionContextBadge: {
          alignSelf: "flex-start",
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: 9999,
          backgroundColor: tokens.brand.orchidSoft,
        },
        actionContextText: {
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "600",
          color: tokens.brand.orchidText,
          includeFontPadding: false,
        },
        fieldGroup: {
          gap: 6,
        },
        fieldLabel: {
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "600",
          color: tokens.text.secondary,
          includeFontPadding: false,
        },
        input: {
          height: 46,
          borderRadius: 14,
          borderWidth: themeMode === "sunlight_hbm" ? 1.5 : 1,
          borderColor: tokens.border.input,
          backgroundColor: tokens.bg.sunken,
          paddingHorizontal: 14,
          fontSize: 15,
          lineHeight: 20,
          color: tokens.text.primary,
          fontVariant: ["tabular-nums"],
          includeFontPadding: false,
        },
        errorText: {
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "600",
          color: tokens.status.negative,
          includeFontPadding: false,
        },
        ctaWrapper: {
          borderRadius: 16,
          overflow: "hidden",
          marginTop: 4,
        },
        ctaGradient: {
          height: 50,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 20,
        },
        ctaDisabled: {
          opacity: 0.65,
        },
        ctaText: {
          fontSize: 15,
          lineHeight: 20,
          fontWeight: "700",
          color: onBrand.onBrandTextColor,
          includeFontPadding: false,
        },
        cancelButton: {
          height: 40,
          alignItems: "center",
          justifyContent: "center",
        },
        cancelText: {
          fontSize: 14,
          lineHeight: 20,
          fontWeight: "600",
          color: tokens.text.secondary,
          includeFontPadding: false,
        },
      }),
    [insets.bottom, onBrand, themeMode, tokens],
  );

  const handleSubmit = async () => {
    if (submitting) {
      return;
    }
    setSubmitting(true);
    setErrorMessage(null);

    const result = await linkTicket({
      ticket_code: ticketCode,
      dob,
      ...(parentalConsentToken.trim()
        ? { parental_consent_token: parentalConsentToken.trim() }
        : {}),
    });

    setSubmitting(false);

    if (!result.ok) {
      if (result.error === "PARENTAL_CONSENT_REQUIRED") {
        setNeedsParentalField(true);
      }
      setErrorMessage(copy.jitTicket.errors[result.error] ?? copy.jitTicket.errors.NETWORK_ERROR);
      return;
    }

    setTicketCode("");
    setDob("");
    setParentalConsentToken("");
    setNeedsParentalField(false);
    setErrorMessage(null);
  };

  return (
    <Modal
      visible={jitSheetVisible}
      transparent
      animationType="slide"
      presentationStyle="overFullScreen"
      onRequestClose={closeJitTicketSheet}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.overlay}
      >
        <Pressable
          accessibilityLabel={copy.jitTicket.closeLabel}
          onPress={closeJitTicketSheet}
          style={styles.backdropPressable}
        />

        <View style={styles.sheetCard} testID="jit-ticket-sheet">
          <View style={styles.handleBar} />

          <View style={styles.headerRow}>
            <View style={styles.titleGroup}>
              <View style={styles.ticketBadge}>
                <TabGlyphIcon name="ticket" color={tokens.brand.orchidText} size={18} strokeWidth={2} />
              </View>
              <Text maxFontSizeMultiplier={1.15} style={styles.titleText}>
                {copy.jitTicket.title}
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.jitTicket.closeLabel}
              hitSlop={8}
              onPressIn={triggerSelectionHaptic}
              onPress={closeJitTicketSheet}
              style={styles.closeButton}
            >
              <TabGlyphIcon name="close" color={tokens.text.primary} size={18} strokeWidth={2} />
            </Pressable>
          </View>

          {jitPendingActionLabel ? (
            <View style={styles.actionContextBadge}>
              <Text maxFontSizeMultiplier={1.15} style={styles.actionContextText}>
                {jitPendingActionLabel}
              </Text>
            </View>
          ) : null}

          <Text maxFontSizeMultiplier={1.15} style={styles.subtitleText}>
            {copy.jitTicket.subtitle}
          </Text>

          <View style={styles.fieldGroup}>
            <Text maxFontSizeMultiplier={1.15} style={styles.fieldLabel}>
              {copy.jitTicket.ticketCodeLabel}
            </Text>
            <TextInput
              value={ticketCode}
              onChangeText={setTicketCode}
              placeholder={copy.jitTicket.ticketCodePlaceholder}
              placeholderTextColor={tokens.text.muted}
              autoCapitalize="characters"
              autoCorrect={false}
              style={styles.input}
              testID="jit-ticket-code-input"
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text maxFontSizeMultiplier={1.15} style={styles.fieldLabel}>
              {copy.jitTicket.dobLabel}
            </Text>
            <TextInput
              value={dob}
              onChangeText={setDob}
              placeholder={copy.jitTicket.dobPlaceholder}
              placeholderTextColor={tokens.text.muted}
              keyboardType="numbers-and-punctuation"
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
              testID="jit-ticket-dob-input"
            />
          </View>

          {needsParentalField ? (
            <View style={styles.fieldGroup}>
              <Text maxFontSizeMultiplier={1.15} style={styles.fieldLabel}>
                {copy.jitTicket.parentalConsentLabel}
              </Text>
              <TextInput
                value={parentalConsentToken}
                onChangeText={setParentalConsentToken}
                placeholder={copy.jitTicket.parentalConsentPlaceholder}
                placeholderTextColor={tokens.text.muted}
                autoCapitalize="characters"
                autoCorrect={false}
                style={styles.input}
                testID="jit-parental-consent-input"
              />
            </View>
          ) : null}

          {errorMessage ? (
            <Text maxFontSizeMultiplier={1.15} style={styles.errorText} testID="jit-ticket-error">
              {errorMessage}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: submitting, busy: submitting }}
            disabled={submitting}
            onPressIn={triggerImpactLightHaptic}
            onPress={() => void handleSubmit()}
            style={[styles.ctaWrapper, submitting ? styles.ctaDisabled : null]}
            testID="jit-ticket-submit"
          >
            <LinearGradient
              colors={[tokens.brand.orchidStart, tokens.brand.orchidEnd]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.ctaGradient}
            >
              <Text maxFontSizeMultiplier={1.15} style={styles.ctaText}>
                {submitting ? copy.jitTicket.submittingCta : copy.jitTicket.submitCta}
              </Text>
            </LinearGradient>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPressIn={triggerSelectionHaptic}
            onPress={closeJitTicketSheet}
            style={styles.cancelButton}
          >
            <Text maxFontSizeMultiplier={1.15} style={styles.cancelText}>
              {copy.jitTicket.cancelCta}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
