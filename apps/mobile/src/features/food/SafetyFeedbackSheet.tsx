import React, { useEffect, useMemo, useRef } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Locale, SafetyIssueTag, SafetyPhotoAttachment } from "./contracts.ts";
import { pickAndStripSafetyPhoto, triggerFoodSuccessHaptic } from "./expoAdapters.ts";
import { CameraIcon, CheckIcon, CloseIcon, MedicalCrossIcon } from "./FoodIcons.tsx";
import { formatOrderCode, getFoodCopy } from "./i18n.ts";
import {
  canOpenNearestMedicalPoint,
  canSubmitSafetyReport,
  hasMedicalIssueSelected,
  SAFETY_PILL_IDS,
  type SafetySheetState,
} from "./safetyFunnel.ts";
import { FOOD_GEOMETRY, getFoodSemanticPalette, type ThemeMode } from "./tokensAdapter.ts";

export interface SafetyFeedbackSheetProps {
  readonly visible: boolean;
  readonly state: SafetySheetState | null;
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly onPressThumbsUp: () => void;
  readonly onPressThumbsDown: () => void;
  readonly onToggleTag: (tag: SafetyIssueTag) => void;
  readonly onAttachPhoto: (photo: SafetyPhotoAttachment | null) => void;
  readonly onToggleArt9Consent: (checked: boolean) => void;
  readonly onOpenNearestMedical: () => void;
  readonly onSubmit: () => void;
  readonly onClose: () => void;
}

export function SafetyFeedbackSheet({
  visible,
  state,
  locale,
  themeMode,
  onPressThumbsUp,
  onPressThumbsDown,
  onToggleTag,
  onAttachPhoto,
  onToggleArt9Consent,
  onOpenNearestMedical,
  onSubmit,
  onClose,
}: SafetyFeedbackSheetProps): React.ReactElement | null {
  const copy = getFoodCopy(locale);
  const palette = useMemo(() => getFoodSemanticPalette(themeMode), [themeMode]);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!visible || !state?.closingFast) {
      return undefined;
    }
    triggerFoodSuccessHaptic();
    closeTimerRef.current = setTimeout(() => {
      onClose();
    }, FOOD_GEOMETRY.thumbsUpCloseDelayMs);
    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [visible, state?.closingFast, onClose]);

  const showMedicalStage = Boolean(state && canOpenNearestMedicalPoint(state));
  const needsArt9 = Boolean(state && hasMedicalIssueSelected(state.selectedTags));
  const submitEnabled = Boolean(state && canSubmitSafetyReport(state));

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
          paddingBottom: 22,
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
          gap: 10,
        },
        headerMetaWrap: {
          flex: 1,
          gap: 2,
        },
        metaTitle: {
          color: palette.tokens.text.primary,
          fontSize: 15,
          lineHeight: 20,
          fontWeight: "700",
        },
        metaSub: {
          color: palette.tokens.text.secondary,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "500",
        },
        closeBtn: {
          width: 38,
          height: 38,
          borderRadius: 12,
          backgroundColor: palette.tokens.bg.sunken,
          alignItems: "center",
          justifyContent: "center",
        },
        question: {
          color: palette.tokens.text.primary,
          fontSize: 20,
          lineHeight: 27,
          fontWeight: "700",
        },
        thumbsRow: {
          flexDirection: "row",
          gap: 10,
        },
        thumbBtn: {
          flex: 1,
          backgroundColor: palette.tokens.bg.sunken,
          borderRadius: 16,
          paddingVertical: 14,
          alignItems: "center",
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
        },
        thumbBtnActive: {
          backgroundColor: palette.tokens.brand.orchidSoft,
          borderColor: palette.tokens.brand.orchidStart,
        },
        thumbText: {
          color: palette.tokens.text.primary,
          fontSize: 15,
          lineHeight: 20,
          fontWeight: "700",
        },
        fastCloseText: {
          color: palette.tokens.status.positive,
          fontSize: 14,
          lineHeight: 20,
          fontWeight: "700",
          textAlign: "center",
          paddingVertical: 8,
        },
        pillsWrap: {
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 8,
        },
        pill: {
          borderRadius: 9999,
          paddingHorizontal: 14,
          paddingVertical: 9,
          backgroundColor: palette.tokens.bg.sunken,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
        },
        pillActive: {
          backgroundColor: palette.tokens.brand.plum,
          borderColor: palette.tokens.brand.plum,
        },
        pillText: {
          color: palette.tokens.text.primary,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "600",
        },
        pillTextActive: {
          color: palette.pureWhite,
        },
        zeroFreeTextHint: {
          color: palette.tokens.text.muted,
          fontSize: 12,
          lineHeight: 16,
        },
        medicalBox: {
          backgroundColor: palette.lock18Bg,
          borderRadius: 18,
          padding: 14,
          gap: 10,
          borderWidth: palette.borderWidth,
          borderColor: palette.lock18Border,
        },
        medicalCta: {
          backgroundColor: palette.medicalCtaBg,
          borderRadius: 14,
          paddingVertical: 13,
          paddingHorizontal: 14,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
        },
        medicalCtaText: {
          color: palette.medicalCtaInk,
          fontSize: 14,
          lineHeight: 20,
          fontWeight: "700",
        },
        medicalHint: {
          color: palette.tokens.text.secondary,
          fontSize: 12,
          lineHeight: 17,
        },
        photoRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        },
        onsetPill: {
          backgroundColor: palette.tokens.bg.surface,
          borderRadius: 9999,
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
        },
        onsetText: {
          color: palette.tokens.text.primary,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "600",
        },
        photoBtn: {
          flex: 1,
          backgroundColor: palette.tokens.bg.surface,
          borderRadius: 12,
          paddingHorizontal: 12,
          paddingVertical: 9,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
        },
        photoBtnText: {
          color: palette.tokens.text.primary,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "600",
          flex: 1,
        },
        consentRow: {
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
        },
        checkbox: {
          width: 22,
          height: 22,
          borderRadius: 6,
          borderWidth: 1.5,
          borderColor: palette.tokens.border.input,
          backgroundColor: palette.tokens.bg.surface,
          alignItems: "center",
          justifyContent: "center",
        },
        checkboxChecked: {
          backgroundColor: palette.tokens.brand.orchidStart,
          borderColor: palette.tokens.brand.orchidStart,
        },
        consentLabel: {
          color: palette.tokens.text.primary,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "600",
          flex: 1,
        },
        submitBtn: {
          borderRadius: 16,
          paddingVertical: 14,
          alignItems: "center",
        },
        submitBtnDisabled: {
          opacity: 0.45,
        },
        submitBtnText: {
          color: palette.primaryCtaInk,
          fontSize: 15,
          lineHeight: 20,
          fontWeight: "700",
        },
      }),
    [palette],
  );

  if (!visible || !state) {
    return null;
  }

  const handlePickPhoto = async () => {
    const attachment = await pickAndStripSafetyPhoto();
    if (attachment) {
      onAttachPhoto(attachment);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.backdrop} edges={["bottom"]}>
        <View style={styles.sheet} testID="safety-feedback-sheet">
          <View style={styles.handle} />

          <View style={styles.headerRow}>
            <View style={styles.headerMetaWrap}>
              <Text style={styles.metaTitle}>
                {copy.safety.headerMeta(state.vendorName, formatOrderCode(state.orderNumber))}
              </Text>
              <Text style={styles.metaSub}>{copy.safety.pickedUp1h}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.qrPass.close}
              onPress={onClose}
              style={styles.closeBtn}
            >
              <CloseIcon color={palette.tokens.text.primary} size={18} />
            </Pressable>
          </View>

          <Text style={styles.question}>{copy.safety.question}</Text>

          <View style={styles.thumbsRow}>
            <Pressable
              accessibilityRole="button"
              onPress={onPressThumbsUp}
              style={[styles.thumbBtn, state.rating === "up" ? styles.thumbBtnActive : null]}
              testID="safety-thumbs-up"
            >
              <Text style={styles.thumbText}>{copy.safety.thumbsUp}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onPressThumbsDown}
              style={[styles.thumbBtn, state.rating === "down" ? styles.thumbBtnActive : null]}
              testID="safety-thumbs-down"
            >
              <Text style={styles.thumbText}>{copy.safety.thumbsDown}</Text>
            </Pressable>
          </View>

          {state.closingFast ? (
            <Text style={styles.fastCloseText}>{copy.safety.thanksFastClose}</Text>
          ) : null}

          {state.stage >= 2 && !state.closingFast ? (
            <>
              <View style={styles.pillsWrap} testID="safety-pills-grid">
                {SAFETY_PILL_IDS.map((tag) => {
                  const selected = state.selectedTags.includes(tag);
                  return (
                    <Pressable
                      key={tag}
                      accessibilityRole="button"
                      onPress={() => onToggleTag(tag)}
                      style={[styles.pill, selected ? styles.pillActive : null]}
                      testID={`safety-pill-${tag}`}
                    >
                      <Text style={[styles.pillText, selected ? styles.pillTextActive : null]}>
                        {copy.safety.pills[tag]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.zeroFreeTextHint}>{copy.safety.zeroFreeTextNote}</Text>
            </>
          ) : null}

          {showMedicalStage && !state.closingFast ? (
            <View style={styles.medicalBox} testID="safety-medical-stage3">
              {/* Zero-Consent Nearest Medical Point CTA — works immediately without Art. 9 checkbox */}
              <Pressable
                accessibilityRole="button"
                onPress={onOpenNearestMedical}
                style={styles.medicalCta}
                testID="safety-nearest-medical-cta"
              >
                <MedicalCrossIcon color={palette.medicalCtaInk} size={18} />
                <Text style={styles.medicalCtaText}>{copy.safety.nearestMedicalCta}</Text>
              </Pressable>
              <Text style={styles.medicalHint}>{copy.safety.nearestMedicalHint}</Text>

              <View style={styles.photoRow}>
                <View style={styles.onsetPill}>
                  <Text style={styles.onsetText}>{copy.safety.symptomOnset}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    void handlePickPhoto();
                  }}
                  style={styles.photoBtn}
                  testID="safety-attach-photo"
                >
                  <CameraIcon color={palette.tokens.text.primary} size={16} />
                  <Text style={styles.photoBtnText} numberOfLines={1}>
                    {state.photo
                      ? copy.safety.photoReady(Math.max(1, Math.round(state.photo.byteSize / 1024)))
                      : copy.safety.addPhoto}
                  </Text>
                </Pressable>
              </View>

              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: state.medicalConsent }}
                onPress={() => onToggleArt9Consent(!state.medicalConsent)}
                style={styles.consentRow}
                testID="safety-art9-checkbox"
              >
                <View style={[styles.checkbox, state.medicalConsent ? styles.checkboxChecked : null]}>
                  {state.medicalConsent ? <CheckIcon color={palette.pureWhite} size={14} /> : null}
                </View>
                <Text style={styles.consentLabel}>{copy.safety.art9ConsentLabel}</Text>
              </Pressable>

              {needsArt9 && !state.medicalConsent ? (
                <Text style={styles.zeroFreeTextHint}>{copy.safety.art9RequiredHint}</Text>
              ) : null}
            </View>
          ) : null}

          {state.stage >= 2 && !state.closingFast ? (
            <Pressable
              accessibilityRole="button"
              disabled={!submitEnabled}
              onPress={onSubmit}
              style={!submitEnabled ? styles.submitBtnDisabled : null}
              testID="safety-submit-btn"
            >
              <LinearGradient
                colors={[...palette.primaryCtaGradient]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.submitBtn}
              >
                <Text style={styles.submitBtnText}>{copy.safety.submitFeedback}</Text>
              </LinearGradient>
            </Pressable>
          ) : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}
