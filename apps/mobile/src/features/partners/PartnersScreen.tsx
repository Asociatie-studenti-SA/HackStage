import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { useRouter } from "expo-router";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { HeaderUtilityButtons } from "../../components/ui/HeaderUtilityButtons";
import { triggerSelectionHaptic } from "../../components/ui/haptics";
import type {
  AudioChoice,
  CampaignPlatformFilter,
  PartnerListRow,
  RankedPartnerCampaign,
  YouTubeVerifyResult,
} from "./contracts.ts";
import {
  openExternalComplianceLink,
  triggerPartnerLightImpact,
  triggerPartnerSuccessHaptic,
} from "./expoAdapters.ts";
import {
  formatCompactFollowers,
  getPartnersCopy,
  PARTNER_PLATFORM_FILTERS,
} from "./i18n.ts";
import { LockBadgeIcon, PlatformIcon, ShieldCheckIcon } from "./PartnerIcons.tsx";
import { PartnerDetailSheet } from "./PartnerDetailSheet.tsx";
import { PartnerOfferCard } from "./PartnerOfferCard.tsx";
import {
  buildClaimCreateDeepLink,
  buildPartnersFlashListRows,
  DSA_ARTICLE_28_URL,
  resolveAuthoritativeAgeTier,
} from "./partnersLogic.ts";
import { usePartnersAppBridge } from "./S7Bridge.tsx";
import { PartnersSandboxStore } from "./sandboxApi.ts";
import {
  getPartnersBottomClearance,
  getPartnerSemanticPalette,
  PARTNERS_GEOMETRY,
  type ThemeMode,
} from "./tokensAdapter.ts";
import { YouTubeBioCodeSheet } from "./YouTubeBioCodeSheet.tsx";

function PartnersSkeleton({ themeMode }: { readonly themeMode: ThemeMode }): React.ReactElement {
  const palette = useMemo(() => getPartnerSemanticPalette(themeMode), [themeMode]);
  const pulse = useRef(new Animated.Value(0.6)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: PARTNERS_GEOMETRY.skeletonPulseMs / 2,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.6,
          duration: PARTNERS_GEOMETRY.skeletonPulseMs / 2,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        wrap: {
          paddingHorizontal: PARTNERS_GEOMETRY.headerPaddingHorizontal,
          paddingTop: 12,
          gap: 12,
        },
        card: {
          height: 210,
          borderRadius: PARTNERS_GEOMETRY.cardRadius,
          backgroundColor: palette.tokens.bg.sunken,
        },
      }),
    [palette],
  );

  return (
    <View style={styles.wrap} testID="partners-loading-skeleton">
      {[0, 1, 2].map((idx) => (
        <Animated.View key={idx} style={[styles.card, { opacity: pulse }]} />
      ))}
    </View>
  );
}

export function PartnersScreen(): React.ReactElement {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const appState = usePartnersAppBridge();
  const storeRef = useRef(new PartnersSandboxStore());

  const [platformFilter, setPlatformFilter] = useState<CampaignPlatformFilter>("all");
  const [savedOnly, setSavedOnly] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [isHydrating, setIsHydrating] = useState(false);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [audioChoice, setAudioChoice] = useState<AudioChoice>("TIER_A_BRAND_AD");
  const [ytSheetVisible, setYtSheetVisible] = useState(false);

  const copy = getPartnersCopy(appState.locale);
  const palette = useMemo(() => getPartnerSemanticPalette(appState.themeMode), [appState.themeMode]);
  const ageTier = resolveAuthoritativeAgeTier(appState.ticketClaims);
  const bottomClearance = getPartnersBottomClearance(appState.enabledTiers, insets.bottom);

  const feed = useMemo(() => {
    void refreshTick;
    return storeRef.current.listCampaigns({
      userId: appState.userId,
      ticketClaims: appState.ticketClaims,
      platform: "all",
      savedOnly: false,
    });
  }, [appState.ticketClaims, appState.userId, refreshTick]);

  const listRows = useMemo<PartnerListRow[]>(
    () =>
      buildPartnersFlashListRows({
        campaigns: feed.campaigns,
        platformFilter,
        savedOnly,
        ageTier,
      }),
    [ageTier, feed.campaigns, platformFilter, savedOnly],
  );

  const selectedCampaign = useMemo(
    () => feed.campaigns.find((c) => c.id === selectedCampaignId) ?? null,
    [feed.campaigns, selectedCampaignId],
  );

  const activeClaim = useMemo(
    () => (selectedCampaign ? storeRef.current.getClaimForCampaign(selectedCampaign.id) : null),
    [selectedCampaign, refreshTick],
  );

  const activeEscrow = useMemo(
    () => (activeClaim ? storeRef.current.getEscrowForClaim(activeClaim.claim_id) : null),
    [activeClaim, refreshTick],
  );

  const handleToggleSave = useCallback(
    (campaign: RankedPartnerCampaign) => {
      storeRef.current.toggleBookmark({
        userId: appState.userId,
        ticketClaims: appState.ticketClaims,
        campaignId: campaign.id,
      });
      setRefreshTick((t) => t + 1);
    },
    [appState.ticketClaims, appState.userId],
  );

  const handleOpenDetails = useCallback((campaign: RankedPartnerCampaign) => {
    setAudioChoice("TIER_A_BRAND_AD");
    setSelectedCampaignId(campaign.id);
  }, []);

  const handleRecheckStats = useCallback(() => {
    triggerPartnerLightImpact();
    setYtSheetVisible(true);
  }, []);

  const handleApplyAndFilm = useCallback(
    (campaign: RankedPartnerCampaign) => {
      const executeClaimAndRoute = () => {
        const existing = storeRef.current.getClaimForCampaign(campaign.id);
        if (!existing) {
          storeRef.current.claimCampaign({
            userId: appState.userId,
            ticketClaims: appState.ticketClaims,
            campaignId: campaign.id,
            audioChoice,
          });
          setRefreshTick((t) => t + 1);
        }
        const deepLinkPayload = buildClaimCreateDeepLink(campaign, audioChoice);
        setSelectedCampaignId(null);
        router.push({
          pathname: deepLinkPayload.pathname,
          params: deepLinkPayload.params,
        });
      };

      if (campaign.requires_18_plus || campaign.is_alcohol) {
        if (!appState.ticketClaims.ticket_id) {
          appState.openJitTicketSheet(copy.dsa.ageGateBannerTitle);
          return;
        }
      }
      executeClaimAndRoute();
    },
    [appState, audioChoice, copy.dsa.ageGateBannerTitle, router],
  );

  const handleIssueYouTubeChallenge = useCallback(
    (handle: string) =>
      storeRef.current.issueYouTubeChallenge({
        userId: appState.userId,
        handle,
      }),
    [appState.userId],
  );

  const handleVerifyYouTubeBioCode = useCallback(
    (params: { readonly handle: string; readonly bioCode: string; readonly challengeId: string }) =>
      storeRef.current.verifyYouTubeBioCode({
        userId: appState.userId,
        handle: params.handle,
        bioCode: params.bioCode,
        challengeId: params.challengeId,
      }),
    [appState.userId],
  );

  const handleYouTubeVerified = useCallback((_result: YouTubeVerifyResult) => {
    setRefreshTick((t) => t + 1);
  }, []);

  const handleRetryReload = useCallback(() => {
    triggerPartnerLightImpact();
    setIsHydrating(true);
    setPlatformFilter("all");
    setSavedOnly(false);
    setTimeout(() => {
      setRefreshTick((t) => t + 1);
      setIsHydrating(false);
    }, 150);
  }, []);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        screen: {
          flex: 1,
          backgroundColor: palette.tokens.bg.canvas,
        },
        headerWrap: {
          paddingHorizontal: PARTNERS_GEOMETRY.headerPaddingHorizontal,
          paddingTop: 6,
          paddingBottom: 10,
          gap: 10,
        },
        titleRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        },
        titleText: {
          color: palette.tokens.text.primary,
          fontSize: 30,
          lineHeight: 36,
          fontWeight: "700",
          includeFontPadding: false,
          flex: 1,
        },
        subtitleText: {
          color: palette.tokens.text.secondary,
          fontSize: 14,
          lineHeight: 20,
          fontWeight: "500",
        },
        ytBanner: {
          backgroundColor: palette.tokens.bg.sunken,
          borderRadius: 14,
          paddingHorizontal: 12,
          paddingVertical: 10,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        },
        ytBannerLeft: {
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          flex: 1,
        },
        ytBannerText: {
          color: palette.tokens.text.primary,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "600",
          flex: 1,
        },
        ytFastPill: {
          backgroundColor: palette.ctaSaveBg,
          borderRadius: 9999,
          paddingHorizontal: 9,
          paddingVertical: 4,
        },
        ytFastPillText: {
          color: palette.ctaSaveInk,
          fontSize: 11,
          lineHeight: 15,
          fontWeight: "700",
        },
        filterStrip: {
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingVertical: 2,
        },
        filterPill: {
          borderRadius: 9999,
          paddingHorizontal: 14,
          paddingVertical: 8,
          backgroundColor: palette.tokens.bg.sunken,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
        },
        filterPillActive: {
          backgroundColor: palette.tokens.brand.plum,
          borderColor: palette.tokens.brand.plum,
        },
        filterText: {
          color: palette.tokens.text.secondary,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "600",
        },
        filterTextActive: {
          color: palette.pureWhite,
          fontWeight: "700",
        },
        listContent: {
          paddingHorizontal: PARTNERS_GEOMETRY.headerPaddingHorizontal,
          paddingBottom: bottomClearance,
        },
        itemGap: {
          marginBottom: 14,
        },
        sectionHeader: {
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingVertical: 8,
          marginBottom: 6,
        },
        sectionLine: {
          flex: 1,
          height: 1,
          backgroundColor: palette.tokens.border.hairline,
        },
        sectionTitle: {
          color: palette.tokens.text.secondary,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "700",
        },
        dsaNoticeCard: {
          backgroundColor: palette.badge18PlusBg,
          borderRadius: 16,
          padding: 12,
          gap: 6,
          marginBottom: 14,
        },
        dsaNoticeTitleRow: {
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
        },
        dsaNoticeTitle: {
          color: palette.badge18PlusInk,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
          flex: 1,
        },
        dsaNoticeBody: {
          color: palette.tokens.text.primary,
          fontSize: 12,
          lineHeight: 17,
        },
        dsaNoticeActions: {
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
          borderRadius: 9999,
          paddingHorizontal: 12,
          paddingVertical: 7,
        },
        dsaTicketBtnText: {
          color: palette.pureWhite,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "700",
        },
        emptyCard: {
          backgroundColor: palette.tokens.bg.sunken,
          borderRadius: PARTNERS_GEOMETRY.cardRadius,
          padding: 20,
          alignItems: "center",
          gap: 8,
        },
        emptyTitle: {
          color: palette.tokens.text.primary,
          fontSize: 16,
          lineHeight: 22,
          fontWeight: "700",
          textAlign: "center",
        },
        emptySubtitle: {
          color: palette.tokens.text.secondary,
          fontSize: 13,
          lineHeight: 18,
          textAlign: "center",
        },
        retryBtn: {
          backgroundColor: palette.ctaSaveBg,
          borderRadius: 12,
          paddingHorizontal: 14,
          paddingVertical: 9,
          marginTop: 4,
        },
        retryBtnText: {
          color: palette.ctaSaveInk,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
        },
      }),
    [bottomClearance, palette],
  );

  const ytCreator = feed.creator_profile;
  const ytConnected = Boolean(ytCreator && ytCreator.verified_platforms.includes("youtube") && ytCreator.youtube_handle);

  const renderListItem = useCallback(
    ({ item }: { readonly item: PartnerListRow }) => {
      if (item.kind === "dsa_notice") {
        return (
          <View style={styles.dsaNoticeCard} testID="partners-dsa-banner">
            <View style={styles.dsaNoticeTitleRow}>
              <LockBadgeIcon color={palette.badge18PlusInk} size={15} />
              <Text style={styles.dsaNoticeTitle}>{copy.dsa.ageGateBannerTitle}</Text>
            </View>
            <Text style={styles.dsaNoticeBody}>{copy.dsa.ageGateBannerBody}</Text>
            <View style={styles.dsaNoticeActions}>
              <Pressable
                accessibilityRole="link"
                onPress={() => void openExternalComplianceLink(DSA_ARTICLE_28_URL)}
              >
                <Text style={styles.dsaLinkText}>{copy.dsa.dsaArticleLink}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => appState.openJitTicketSheet(copy.dsa.ageGateBannerTitle)}
                style={styles.dsaTicketBtn}
                testID="partners-link-ticket-btn"
              >
                <Text style={styles.dsaTicketBtnText}>{copy.dsa.linkTicketCta}</Text>
              </Pressable>
            </View>
          </View>
        );
      }

      if (item.kind === "section_header") {
        const label =
          item.section === "tier2_stretch" ? copy.sections.tier2Title : copy.sections.tier3Title;
        return (
          <View style={styles.sectionHeader} testID={`partners-section-${item.section}`}>
            <View style={styles.sectionLine} />
            <Text style={styles.sectionTitle}>{label}</Text>
            <View style={styles.sectionLine} />
          </View>
        );
      }

      if (item.kind === "empty_state") {
        return (
          <View style={styles.emptyCard} testID="partners-empty-state">
            <Text style={styles.emptyTitle}>
              {item.filteredBySaved ? copy.empty.savedTitle : copy.empty.title}
            </Text>
            <Text style={styles.emptySubtitle}>{copy.empty.subtitle}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={handleRetryReload}
              style={styles.retryBtn}
              testID="partners-retry-btn"
            >
              <Text style={styles.retryBtnText}>{copy.empty.retryCta}</Text>
            </Pressable>
          </View>
        );
      }

      return (
        <View style={styles.itemGap}>
          <PartnerOfferCard
            campaign={item.campaign}
            locale={appState.locale}
            themeMode={appState.themeMode}
            onToggleSave={handleToggleSave}
            onOpenDetails={handleOpenDetails}
            onRecheckStats={handleRecheckStats}
          />
        </View>
      );
    },
    [
      appState,
      copy,
      handleOpenDetails,
      handleRecheckStats,
      handleRetryReload,
      handleToggleSave,
      palette.badge18PlusInk,
      styles,
    ],
  );

  return (
    <SafeAreaView style={styles.screen} edges={["top"]} testID="partners-screen">
      <View style={styles.headerWrap}>
        <View style={styles.titleRow}>
          <Text style={styles.titleText} maxFontSizeMultiplier={1.15}>
            {copy.title}
          </Text>
          <HeaderUtilityButtons />
        </View>

        <Text style={styles.subtitleText}>{copy.subtitle}</Text>

        <Pressable
          accessibilityRole="button"
          onPress={() => {
            triggerPartnerLightImpact();
            setYtSheetVisible(true);
          }}
          style={styles.ytBanner}
          testID="open-youtube-biocode-btn"
        >
          <View style={styles.ytBannerLeft}>
            {ytConnected ? (
              <ShieldCheckIcon color={palette.tokens.status.positive} size={17} />
            ) : (
              <PlatformIcon platform="youtube" color={palette.tokens.brand.orchidText} size={17} />
            )}
            <Text style={styles.ytBannerText} numberOfLines={1}>
              {ytConnected && ytCreator?.youtube_handle
                ? copy.youtubeBanner.connectedLabel(
                    ytCreator.youtube_handle,
                    formatCompactFollowers(ytCreator.followers),
                  )
                : copy.youtubeBanner.connectCta}
            </Text>
          </View>
          <View style={styles.ytFastPill}>
            <Text style={styles.ytFastPillText}>{copy.youtubeBanner.verifyFastPill}</Text>
          </View>
        </Pressable>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterStrip}
        >
          {PARTNER_PLATFORM_FILTERS.map((filter) => {
            const active = platformFilter === filter && !savedOnly;
            return (
              <Pressable
                key={filter}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  triggerSelectionHaptic();
                  setSavedOnly(false);
                  setPlatformFilter(filter);
                }}
                style={[styles.filterPill, active ? styles.filterPillActive : null]}
                testID={`partner-filter-${filter}`}
              >
                <Text
                  style={[styles.filterText, active ? styles.filterTextActive : null]}
                  maxFontSizeMultiplier={1.15}
                >
                  {copy.filters[filter]}
                </Text>
              </Pressable>
            );
          })}

          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: savedOnly }}
            onPress={() => {
              triggerPartnerSuccessHaptic();
              setSavedOnly((prev) => !prev);
            }}
            style={[styles.filterPill, savedOnly ? styles.filterPillActive : null]}
            testID="partner-filter-saved"
          >
            <Text
              style={[styles.filterText, savedOnly ? styles.filterTextActive : null]}
              maxFontSizeMultiplier={1.15}
            >
              {copy.savedToggleLabel} ({feed.saved_campaign_ids.length})
            </Text>
          </Pressable>
        </ScrollView>
      </View>

      {isHydrating ? (
        <PartnersSkeleton themeMode={appState.themeMode} />
      ) : (
        <FlashList
          data={listRows}
          keyExtractor={(item) => item.key}
          getItemType={(item) => item.kind}
          renderItem={renderListItem}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        />
      )}

      <PartnerDetailSheet
        visible={selectedCampaign !== null}
        campaign={selectedCampaign}
        ageTier={ageTier}
        audioChoice={audioChoice}
        activeClaim={activeClaim}
        activeEscrow={activeEscrow}
        locale={appState.locale}
        themeMode={appState.themeMode}
        onSelectAudioChoice={setAudioChoice}
        onApplyAndFilm={handleApplyAndFilm}
        onRequestTicketLink={() => {
          setSelectedCampaignId(null);
          appState.openJitTicketSheet(copy.dsa.ageGateBannerTitle);
        }}
        onClose={() => setSelectedCampaignId(null)}
      />

      <YouTubeBioCodeSheet
        visible={ytSheetVisible}
        initialHandle={ytCreator?.youtube_handle ?? appState.userHandle}
        locale={appState.locale}
        themeMode={appState.themeMode}
        onIssueChallenge={handleIssueYouTubeChallenge}
        onVerifyBioCode={handleVerifyYouTubeBioCode}
        onVerifiedSuccess={handleYouTubeVerified}
        onClose={() => setYtSheetVisible(false)}
      />
    </SafeAreaView>
  );
}
