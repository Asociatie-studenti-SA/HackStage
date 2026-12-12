import React, { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import type {
  Locale,
  ThemeMode,
  YouTubeChallengeResult,
  YouTubeVerifyResult,
} from "./contracts.ts";
import {
  copyPartnerTextToClipboard,
  triggerPartnerErrorHaptic,
  triggerPartnerLightImpact,
  triggerPartnerSuccessHaptic,
} from "./expoAdapters.ts";
import { getPartnersCopy } from "./i18n.ts";
import { CloseIcon, CopyIcon, ShieldCheckIcon } from "./PartnerIcons.tsx";
import { getPartnerSemanticPalette, PARTNERS_GEOMETRY } from "./tokensAdapter.ts";

export interface YouTubeBioCodeSheetProps {
  readonly visible: boolean;
  readonly initialHandle: string;
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly onIssueChallenge: (handle: string) => Promise<YouTubeChallengeResult>;
  readonly onVerifyBioCode: (params: {
    readonly handle: string;
    readonly bioCode: string;
    readonly challengeId: string;
  }) => Promise<YouTubeVerifyResult>;
  readonly onVerifiedSuccess: (result: YouTubeVerifyResult) => void;
  readonly onClose: () => void;
}

export function YouTubeBioCodeSheet({
  visible,
  initialHandle,
  locale,
  themeMode,
  onIssueChallenge,
  onVerifyBioCode,
  onVerifiedSuccess,
  onClose,
}: YouTubeBioCodeSheetProps): React.ReactElement | null {
  const copy = getPartnersCopy(locale);
  const palette = useMemo(() => getPartnerSemanticPalette(themeMode), [themeMode]);

  const [handleInput, setHandleInput] = useState(initialHandle || "@andrei.vibe");
  const [challenge, setChallenge] = useState<YouTubeChallengeResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifiedResult, setVerifiedResult] = useState<YouTubeVerifyResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const shakeX = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  useEffect(() => {
    if (!visible) return;
    let active = true;
    const targetHandle = (initialHandle || "@andrei.vibe").trim();
    setHandleInput(targetHandle);
    setVerifiedResult(null);
    setErrorMessage(null);
    setCopied(false);

    void (async () => {
      try {
        const issued = await onIssueChallenge(targetHandle);
        if (active) {
          setChallenge(issued);
        }
      } catch {
        if (active) {
          setChallenge(null);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [initialHandle, onIssueChallenge, visible]);

  const triggerShake = () => {
    shakeX.value = withSequence(
      withTiming(-6, { duration: 45, reduceMotion: ReduceMotion.System }),
      withTiming(6, { duration: 45, reduceMotion: ReduceMotion.System }),
      withTiming(-6, { duration: 45, reduceMotion: ReduceMotion.System }),
      withTiming(0, { duration: 45, reduceMotion: ReduceMotion.System }),
    );
  };

  const handleCopyBioCode = async () => {
    if (!challenge) return;
    triggerPartnerLightImpact();
    await copyPartnerTextToClipboard(challenge.bio_code);
    setCopied(true);
  };

  const handleVerifyPress = async () => {
    if (verifying) return;
    const trimmed = handleInput.trim();
    if (!trimmed) {
      triggerPartnerErrorHaptic();
      triggerShake();
      return;
    }

    setVerifying(true);
    setErrorMessage(null);
    try {
      let activeChallenge = challenge;
      if (!activeChallenge || activeChallenge.handle.toLowerCase() !== trimmed.toLowerCase()) {
        activeChallenge = await onIssueChallenge(trimmed);
        setChallenge(activeChallenge);
      }

      const result = await onVerifyBioCode({
        handle: trimmed,
        bioCode: activeChallenge.bio_code,
        challengeId: activeChallenge.challenge_id,
      });
      setVerifiedResult(result);
      triggerPartnerSuccessHaptic();
      onVerifiedSuccess(result);
    } catch {
      triggerPartnerErrorHaptic();
      triggerShake();
      setErrorMessage(copy.ytSheet.notFoundError(challenge?.bio_code ?? "SB-7F4K"));
    } finally {
      setVerifying(false);
    }
  };

  const styles = useMemo(
    () =>
      StyleSheet.create({
        backdrop: {
          flex: 1,
          backgroundColor: palette.modalBackdrop,
          justifyContent: "flex-end",
        },
        sheet: {
          minHeight: `${Math.round(PARTNERS_GEOMETRY.ytBioSheetDetentRatio * 100)}%`,
          backgroundColor: palette.tokens.bg.surface,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          paddingHorizontal: 18,
          paddingTop: 12,
          paddingBottom: 24,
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
        stepCard: {
          backgroundColor: palette.cerinteWellBg,
          borderRadius: 14,
          padding: 12,
          borderWidth: palette.borderWidth,
          borderColor: palette.cerinteWellBorder,
          gap: 8,
        },
        stepLabel: {
          color: palette.tokens.text.secondary,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "600",
        },
        codeRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        },
        bioCodeBadge: {
          backgroundColor: palette.tokens.bg.surface,
          borderRadius: 12,
          paddingHorizontal: 14,
          paddingVertical: 10,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
          flex: 1,
        },
        bioCodeText: {
          color: palette.tokens.brand.orchidText,
          fontSize: 17,
          lineHeight: 22,
          fontWeight: "800",
          fontVariant: ["tabular-nums"],
        },
        copyBtn: {
          backgroundColor: palette.ctaSaveBg,
          borderRadius: 12,
          paddingHorizontal: 14,
          paddingVertical: 11,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
        },
        copyBtnText: {
          color: palette.ctaSaveInk,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
        },
        inputRow: {
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
        },
        handleInput: {
          flex: 1,
          height: 46,
          backgroundColor: palette.tokens.bg.surface,
          borderRadius: 12,
          paddingHorizontal: 12,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.input,
          color: palette.tokens.text.primary,
          fontSize: 14,
          lineHeight: 20,
          fontWeight: "600",
        },
        verifyBtn: {
          height: 46,
          backgroundColor: palette.tokens.brand.orchidStart,
          borderRadius: 12,
          paddingHorizontal: 16,
          alignItems: "center",
          justifyContent: "center",
        },
        verifyBtnText: {
          color: palette.pureWhite,
          fontSize: 14,
          lineHeight: 19,
          fontWeight: "700",
        },
        successBox: {
          backgroundColor: palette.escrowPositiveBg,
          borderRadius: 12,
          padding: 12,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
        },
        successText: {
          color: palette.escrowPositiveInk,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
          flex: 1,
        },
        errorBox: {
          backgroundColor: palette.escrowNegativeBg,
          borderRadius: 12,
          padding: 12,
        },
        errorText: {
          color: palette.escrowNegativeInk,
          fontSize: 12,
          lineHeight: 17,
          fontWeight: "600",
        },
        serverNote: {
          color: palette.tokens.text.muted,
          fontSize: 11,
          lineHeight: 15,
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
        <Animated.View style={[styles.sheet, shakeStyle]} testID="youtube-biocode-sheet">
          <View style={styles.handle} />

          <View style={styles.headerRow}>
            <Text style={styles.title}>{copy.ytSheet.title}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.detailSheet.closeLabel}
              onPress={onClose}
              style={styles.closeBtn}
              testID="yt-sheet-close"
            >
              <CloseIcon color={palette.tokens.text.primary} size={18} />
            </Pressable>
          </View>

          <View style={styles.stepCard}>
            <Text style={styles.stepLabel}>{copy.ytSheet.step1Label}</Text>
            <View style={styles.codeRow}>
              <View style={styles.bioCodeBadge}>
                <Text style={styles.bioCodeText} testID="yt-biocode-value">
                  {challenge?.bio_code ?? "SB-7F4K"}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleCopyBioCode()}
                style={styles.copyBtn}
                testID="yt-copy-biocode-btn"
              >
                <CopyIcon color={palette.ctaSaveInk} size={15} />
                <Text style={styles.copyBtnText}>
                  {copied ? copy.ytSheet.copiedCodeCta : copy.ytSheet.copyCodeCta}
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.stepCard}>
            <Text style={styles.stepLabel}>{copy.ytSheet.step2Label}</Text>
            <View style={styles.inputRow}>
              <TextInput
                value={handleInput}
                onChangeText={setHandleInput}
                placeholder={copy.ytSheet.handlePlaceholder}
                placeholderTextColor={palette.tokens.text.muted}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.handleInput}
                testID="yt-handle-input"
              />
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleVerifyPress()}
                disabled={verifying}
                style={styles.verifyBtn}
                testID="yt-verify-btn"
              >
                <Text style={styles.verifyBtnText}>
                  {verifying ? copy.ytSheet.verifyingCta : copy.ytSheet.verifyCta}
                </Text>
              </Pressable>
            </View>
          </View>

          {verifiedResult ? (
            <View style={styles.successBox} testID="yt-verified-banner">
              <ShieldCheckIcon color={palette.escrowPositiveInk} size={17} />
              <Text style={styles.successText}>
                {copy.ytSheet.verifiedMessage(verifiedResult.bio_code, verifiedResult.latency_ms)}
              </Text>
            </View>
          ) : null}

          {errorMessage ? (
            <View style={styles.errorBox} testID="yt-error-banner">
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          <Text style={styles.serverNote}>{copy.ytSheet.serverNote}</Text>
        </Animated.View>
      </SafeAreaView>
    </Modal>
  );
}
