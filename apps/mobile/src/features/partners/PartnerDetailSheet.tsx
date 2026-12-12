import React, { useMemo } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import type {
  AgeTier,
  AudioChoice,
  CampaignClaimResult,
  EscrowLedgerEntry,
  Locale,
  RankedPartnerCampaign,
  ThemeMode,
} from "./contracts.ts";
import { EscrowDrawer } from "./EscrowDrawer.tsx";
import {
  openExternalComplianceLink,
  triggerPartnerErrorHaptic,
  triggerPartnerLightImpact,
  triggerPartnerSuccessHaptic,
} from "./expoAdapters.ts";
import { formatEurFromCents, getPartnersCopy } from "./i18n.ts";
import { CloseIcon, LockBadgeIcon } from "./PartnerIcons.tsx";
import { DSA_ARTICLE_28_URL, formatPlatformDisplayName } from "./partnersLogic.ts";
import { getPartnerSemanticPalette, PARTNERS_GEOMETRY } from "./tokensAdapter.ts";

export interface PartnerDetailSheetProps {
  readonly visible: boolean;
  readonly campaign: RankedPartnerCampaign | null;
  readonly ageTier: AgeTier;
  readonly audioChoice: AudioChoice;
  readonly activeClaim: CampaignClaimResult | null;
  readonly activeEscrow: EscrowLedgerEntry | null;
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly onSelectAudioChoice: (choice: AudioChoice) => void;
  readonly onApplyAndFilm: (campaign: RankedPartnerCampaign) => void;
  readonly onRequestTicketLink: () => void;
  readonly onClose: () => void;
}

export function PartnerDetailSheet({
  visible,
  campaign,
  ageTier,
  audioChoice,
  activeClaim,
  activeEscrow,
  locale,
  themeMode,
  onSelectAudioChoice,
  onApplyAndFilm,
  onRequestTicketLink,
  onClose,
}: PartnerDetailSheetProps): React.ReactElement | null {
  const copy = getPartnersCopy(locale);
  const palette = useMemo(() => getPartnerSemanticPalette(themeMode), [themeMode]);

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
          maxHeight: "90%",
          gap: 12,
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
        headerInfo: {
          flex: 1,
          gap: 2,
        },
        headerTitle: {
          color: palette.tokens.text.primary,
          fontSize: 18,
          lineHeight: 24,
          fontWeight: "700",
        },
        headerRate: {
          color: palette.rateHighlightInk,
          fontSize: 15,
          lineHeight: 20,
          fontWeight: "700",
          fontVariant: ["tabular-nums"],
        },
        closeBtn: {
          width: 38,
          height: 38,
          borderRadius: 12,
          backgroundColor: palette.tokens.bg.sunken,
          alignItems: "center",
          justifyContent: "center",
        },
        scrollBody: {
          gap: 12,
          paddingBottom: 6,
        },
        briefCard: {
          backgroundColor: palette.cerinteWellBg,
          borderRadius: PARTNERS_GEOMETRY.cerinteWellRadius,
          padding: 12,
          borderWidth: palette.borderWidth,
          borderColor: palette.cerinteWellBorder,
          gap: 8,
        },
        briefLabel: {
          color: palette.tokens.text.secondary,
          fontSize: 11,
          lineHeight: 15,
          fontWeight: "700",
          letterSpacing: 0.5,
        },
        briefBody: {
          color: palette.tokens.text.primary,
          fontSize: 14,
          lineHeight: 20,
          fontWeight: "600",
        },
        disclosureRow: {
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 6,
        },
        disclosureTag: {
          backgroundColor: palette.ctaSaveBg,
          borderRadius: 9999,
          paddingHorizontal: 9,
          paddingVertical: 3,
        },
        disclosureTagText: {
          color: palette.ctaSaveInk,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "700",
        },
        disclosureNote: {
          color: palette.tokens.text.secondary,
          fontSize: 12,
          lineHeight: 17,
        },
        audioSection: {
          gap: 6,
        },
        audioTitle: {
          color: palette.tokens.text.secondary,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "700",
        },
        audioRow: {
          flexDirection: "row",
          gap: 8,
        },
        audioPill: {
          flex: 1,
          borderRadius: 12,
          paddingHorizontal: 10,
          paddingVertical: 10,
          backgroundColor: palette.tokens.bg.sunken,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
          alignItems: "center",
          justifyContent: "center",
        },
        audioPillActive: {
          backgroundColor: palette.ctaSaveBg,
          borderColor: palette.tokens.brand.orchidText,
        },
        audioPillText: {
          color: palette.tokens.text.secondary,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "600",
          textAlign: "center",
        },
        audioPillTextActive: {
          color: palette.ctaSaveInk,
          fontWeight: "700",
        },
        matchPill: {
          backgroundColor: palette.tokens.bg.sunken,
          borderRadius: 9999,
          paddingHorizontal: 12,
          paddingVertical: 7,
          alignSelf: "flex-start",
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
        },
        matchPillText: {
          color: palette.tokens.text.primary,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "700",
          fontVariant: ["tabular-nums"],
        },
        cnaBanner: {
          backgroundColor: palette.stretchDeltaBg,
          borderRadius: 12,
          paddingHorizontal: 12,
          paddingVertical: 8,
        },
        cnaBannerText: {
          color: palette.stretchDeltaInk,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "600",
        },
        dsaCard: {
          backgroundColor: palette.badge18PlusBg,
          borderRadius: 14,
          padding: 12,
          gap: 8,
        },
        dsaHeader: {
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
        },
        dsaTitle: {
          color: palette.badge18PlusInk,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
          flex: 1,
        },
        dsaBody: {
          color: palette.tokens.text.primary,
          fontSize: 12,
          lineHeight: 17,
        },
        dsaActions: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
        },
        dsaLinkText: {
          color: palette.tokens.brand.orchidText,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "700",
          textDecorationLine: "underline",
        },
        dsaTicketBtn: {
          backgroundColor: palette.tokens.brand.plum,
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderRadius: 9999,
        },
        dsaTicketBtnText: {
          color: palette.pureWhite,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "700",
        },
        ctaWrap: {
          width: PARTNERS_GEOMETRY.ctaClaimWidthPt,
          maxWidth: "100%",
          alignSelf: "center",
          paddingTop: 4,
        },
        claimGradient: {
          height: PARTNERS_GEOMETRY.ctaClaimHeightPt,
          borderRadius: 16,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 16,
        },
        claimText: {
          color: palette.ctaClaimInk,
          fontSize: 16,
          lineHeight: 22,
          fontWeight: "700",
        },
        disabledCta: {
          opacity: 0.55,
        },
      }),
    [palette],
  );

  if (!visible || !campaign) {
    return null;
  }

  const requiresAdultGate =
    (campaign.requires_18_plus || campaign.is_alcohol) && ageTier !== "18_PLUS_VERIFIED";
  const canClaimNow = (campaign.can_claim || activeClaim !== null) && !requiresAdultGate;
  const payoutText =
    campaign.payout_rate_eur_cents > 0
      ? formatEurFromCents(campaign.payout_rate_eur_cents, locale)
      : campaign.payout_label_i18n[locale];

  const handlePressClaim = () => {
    if (requiresAdultGate) {
      triggerPartnerErrorHaptic();
      onRequestTicketLink();
      return;
    }
    if (!canClaimNow) {
      triggerPartnerErrorHaptic();
      return;
    }
    triggerPartnerSuccessHaptic();
    onApplyAndFilm(campaign);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.backdrop} edges={["bottom"]}>
        <View style={styles.sheet} testID="partner-detail-sheet">
          <View style={styles.handle} />

          <View style={styles.headerRow}>
            <View style={styles.headerInfo}>
              <Text style={styles.headerTitle} numberOfLines={1}>
                {campaign.brand_name} · {formatPlatformDisplayName(campaign.platform, locale)}
              </Text>
              <Text style={styles.headerRate} maxFontSizeMultiplier={1.15}>
                {payoutText}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.detailSheet.closeLabel}
              onPress={onClose}
              style={styles.closeBtn}
              testID="detail-sheet-close"
            >
              <CloseIcon color={palette.tokens.text.primary} size={18} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollBody}
          >
            <View style={styles.briefCard}>
              <Text style={styles.briefLabel}>{copy.detailSheet.briefLabel}</Text>
              <Text style={styles.briefBody}>{campaign.deliverable_brief_i18n[locale]}</Text>

              <View style={styles.disclosureRow}>
                <View style={styles.disclosureTag}>
                  <Text style={styles.disclosureTagText}>{campaign.brand_handle}</Text>
                </View>
                {campaign.disclosure_preview.mandatory_hashtags.map((tag) => (
                  <View key={tag} style={styles.disclosureTag}>
                    <Text style={styles.disclosureTagText}>{tag}</Text>
                  </View>
                ))}
              </View>

              <Text style={styles.disclosureNote}>{copy.detailSheet.disclosureLockNote}</Text>
            </View>

            <View style={styles.audioSection}>
              <Text style={styles.audioTitle}>{copy.detailSheet.audioTitle}</Text>
              <View style={styles.audioRow}>
                {(["TIER_A_BRAND_AD", "ORIGINAL_MIC_VOICE_ONLY"] as const).map((option) => {
                  const selected = audioChoice === option;
                  return (
                    <Pressable
                      key={option}
                      accessibilityRole="button"
                      onPress={() => {
                        triggerPartnerLightImpact();
                        onSelectAudioChoice(option);
                      }}
                      style={[styles.audioPill, selected ? styles.audioPillActive : null]}
                      testID={`audio-choice-${option}`}
                    >
                      <Text
                        style={[
                          styles.audioPillText,
                          selected ? styles.audioPillTextActive : null,
                        ]}
                        maxFontSizeMultiplier={1.15}
                      >
                        {copy.detailSheet.audioOptions[option]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.matchPill}>
              <Text style={styles.matchPillText}>
                {copy.detailSheet.matchLine(
                  campaign.match_pct,
                  campaign.slots_remaining,
                  campaign.claim_ttl_hours,
                )}
              </Text>
            </View>

            {campaign.cna_notice_required ? (
              <View style={styles.cnaBanner} testID="cna-116-notice">
                <Text style={styles.cnaBannerText}>{copy.detailSheet.cnaNotice}</Text>
              </View>
            ) : null}

            {requiresAdultGate ? (
              <View style={styles.dsaCard} testID="detail-dsa-age-gate">
                <View style={styles.dsaHeader}>
                  <LockBadgeIcon color={palette.badge18PlusInk} size={15} />
                  <Text style={styles.dsaTitle}>{copy.dsa.ageGateBannerTitle}</Text>
                </View>
                <Text style={styles.dsaBody}>{copy.dsa.ageGateBannerBody}</Text>
                <View style={styles.dsaActions}>
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => void openExternalComplianceLink(DSA_ARTICLE_28_URL)}
                    testID="dsa-paragraph-48-link"
                  >
                    <Text style={styles.dsaLinkText}>{copy.dsa.dsaArticleLink}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={onRequestTicketLink}
                    style={styles.dsaTicketBtn}
                    testID="dsa-link-ticket-btn"
                  >
                    <Text style={styles.dsaTicketBtnText}>{copy.dsa.linkTicketCta}</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            <EscrowDrawer
              campaign={campaign}
              claim={activeClaim}
              escrow={activeEscrow}
              locale={locale}
              themeMode={themeMode}
            />
          </ScrollView>

          <Pressable
            accessibilityRole="button"
            onPress={handlePressClaim}
            disabled={!canClaimNow && !requiresAdultGate}
            style={[styles.ctaWrap, !canClaimNow && !requiresAdultGate ? styles.disabledCta : null]}
            testID="detail-apply-film-cta"
          >
            <LinearGradient
              colors={[...palette.ctaClaimGradient]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.claimGradient}
            >
              <Text style={styles.claimText} maxFontSizeMultiplier={1.15}>
                {activeClaim
                  ? copy.detailSheet.alreadyClaimedCta
                  : canClaimNow
                    ? copy.detailSheet.applyAndFilmCta
                    : copy.detailSheet.lockedCta}
              </Text>
            </LinearGradient>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}
