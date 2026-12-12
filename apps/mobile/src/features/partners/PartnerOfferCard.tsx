import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLayoutState } from "@shopify/flash-list";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import type { Locale, RankedPartnerCampaign, ThemeMode } from "./contracts.ts";
import {
  triggerPartnerLightImpact,
  triggerPartnerSuccessHaptic,
} from "./expoAdapters.ts";
import {
  formatCompactFollowers,
  formatEurFromCents,
  getPartnersCopy,
} from "./i18n.ts";
import {
  BookmarkIcon,
  ChevronDownIcon,
  LockBadgeIcon,
  PlatformIcon,
  TargetIcon,
  UsersIcon,
  VideoCamIcon,
} from "./PartnerIcons.tsx";
import { formatPlatformDisplayName } from "./partnersLogic.ts";
import {
  getPartnerSemanticPalette,
  PARTNER_SPRINGS,
  PARTNERS_GEOMETRY,
} from "./tokensAdapter.ts";

export interface PartnerOfferCardProps {
  readonly campaign: RankedPartnerCampaign;
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly onToggleSave: (campaign: RankedPartnerCampaign) => void;
  readonly onOpenDetails: (campaign: RankedPartnerCampaign) => void;
  readonly onRecheckStats: () => void;
}

export function PartnerOfferCard({
  campaign,
  locale,
  themeMode,
  onToggleSave,
  onOpenDetails,
  onRecheckStats,
}: PartnerOfferCardProps): React.ReactElement {
  const copy = getPartnersCopy(locale);
  const palette = useMemo(() => getPartnerSemanticPalette(themeMode), [themeMode]);
  const [tier3Expanded, setTier3Expanded] = useLayoutState(campaign.is_micro_perk);

  const pressScale = useSharedValue(1);
  const animatedCardStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  const plateColors = palette.sponsorPlates[campaign.logo_plate_variant];
  const isTier2 = campaign.tier === 2;
  const isTier3 = campaign.tier === 3;
  const followerDelta = campaign.unlock_deltas.find((d) => d.metric === "followers")?.delta ?? 0;

  const payoutText =
    campaign.payout_rate_eur_cents > 0
      ? formatEurFromCents(campaign.payout_rate_eur_cents, locale)
      : campaign.payout_label_i18n[locale];

  const handlePressInCard = () => {
    pressScale.value = withSpring(0.97, {
      ...PARTNER_SPRINGS.cardPress,
      reduceMotion: ReduceMotion.System,
    });
  };

  const handlePressOutCard = () => {
    pressScale.value = withSpring(1, {
      ...PARTNER_SPRINGS.cardPress,
      reduceMotion: ReduceMotion.System,
    });
  };

  const handleToggleSave = () => {
    triggerPartnerSuccessHaptic();
    onToggleSave(campaign);
  };

  const handleOpenDetails = () => {
    triggerPartnerLightImpact();
    onOpenDetails(campaign);
  };

  const styles = useMemo(
    () =>
      StyleSheet.create({
        card: {
          backgroundColor: isTier2 ? palette.tier2CardBg : palette.cardBg,
          borderRadius: PARTNERS_GEOMETRY.cardRadius,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
          padding: 16,
          gap: 12,
        },
        headerRow: {
          flexDirection: "row",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 12,
        },
        brandGroup: {
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          flex: 1,
        },
        brandPlate: {
          width: PARTNERS_GEOMETRY.sponsorPlateSize,
          height: PARTNERS_GEOMETRY.sponsorPlateSize,
          borderRadius: PARTNERS_GEOMETRY.sponsorPlateRadius,
          backgroundColor: plateColors.bg,
          borderWidth: palette.borderWidth,
          borderColor: plateColors.border,
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        },
        brandLogo: {
          width: 30,
          height: 30,
        },
        brandMonogram: {
          color: plateColors.ink,
          fontSize: 14,
          lineHeight: 18,
          fontWeight: "800",
        },
        brandMeta: {
          flex: 1,
          gap: 3,
        },
        brandName: {
          color: palette.tokens.text.primary,
          fontSize: 16,
          lineHeight: 22,
          fontWeight: "700",
        },
        platformRow: {
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
        },
        platformText: {
          color: palette.tokens.text.secondary,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "600",
        },
        rateColumn: {
          alignItems: "flex-end",
          maxWidth: 152,
        },
        rateText: {
          color: palette.rateHighlightInk,
          fontSize: 16,
          lineHeight: 22,
          fontWeight: "700",
          textAlign: "right",
          fontVariant: ["tabular-nums"],
        },
        cerinteWell: {
          backgroundColor: palette.cerinteWellBg,
          borderRadius: PARTNERS_GEOMETRY.cerinteWellRadius,
          padding: PARTNERS_GEOMETRY.cerinteWellPadding,
          borderWidth: palette.borderWidth,
          borderColor: palette.cerinteWellBorder,
          gap: 7,
        },
        cerinteTopRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        },
        cerinteLabel: {
          color: palette.tokens.text.secondary,
          fontSize: 11,
          lineHeight: 15,
          fontWeight: "700",
          letterSpacing: 0.6,
        },
        disclosureBadge: {
          backgroundColor: palette.ctaSaveBg,
          paddingHorizontal: 8,
          paddingVertical: 2,
          borderRadius: 9999,
        },
        disclosureBadgeText: {
          color: palette.ctaSaveInk,
          fontSize: 11,
          lineHeight: 15,
          fontWeight: "700",
        },
        cerinteRow: {
          flexDirection: "row",
          alignItems: "center",
          gap: 7,
        },
        cerinteText: {
          color: palette.tokens.text.primary,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "500",
          flex: 1,
        },
        alcoholBanner: {
          backgroundColor: palette.badge18PlusBg,
          borderRadius: 10,
          paddingHorizontal: 10,
          paddingVertical: 6,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
        },
        alcoholBannerText: {
          color: palette.badge18PlusInk,
          fontSize: 11,
          lineHeight: 15,
          fontWeight: "600",
          flex: 1,
        },
        stretchGroup: {
          gap: 8,
        },
        stretchPill: {
          backgroundColor: palette.stretchDeltaBg,
          borderRadius: 9999,
          paddingHorizontal: 12,
          paddingVertical: 6,
          alignSelf: "flex-start",
        },
        stretchPillText: {
          color: palette.stretchDeltaInk,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "700",
          fontVariant: ["tabular-nums"],
        },
        recheckButton: {
          height: PARTNERS_GEOMETRY.stretchButtonHeightPt,
          borderRadius: 14,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.brand.orchidText,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 14,
        },
        recheckButtonText: {
          color: palette.tokens.brand.orchidText,
          fontSize: 14,
          lineHeight: 19,
          fontWeight: "700",
        },
        tier3ToggleRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingVertical: 4,
        },
        tier3ToggleText: {
          color: palette.tokens.text.secondary,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "600",
        },
        actionRow: {
          flexDirection: "row",
          alignItems: "stretch",
          gap: 10,
        },
        saveButton: {
          flex: 1,
          minHeight: 44,
          borderRadius: 14,
          backgroundColor: palette.ctaSaveBg,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          paddingHorizontal: 10,
        },
        saveButtonText: {
          color: palette.ctaSaveInk,
          fontSize: 14,
          lineHeight: 19,
          fontWeight: "700",
        },
        detailsPressable: {
          flex: 1,
        },
        detailsGradient: {
          minHeight: 44,
          borderRadius: 14,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 10,
        },
        detailsText: {
          color: palette.ctaDetailsInk,
          fontSize: 14,
          lineHeight: 19,
          fontWeight: "700",
        },
      }),
    [isTier2, palette, plateColors],
  );

  return (
    <Animated.View style={[styles.card, animatedCardStyle]} testID={`partner-card-${campaign.slug}`}>
      <View style={styles.headerRow}>
        <View style={styles.brandGroup}>
          <View style={styles.brandPlate}>
            <Image
              source={{ uri: campaign.logo_url }}
              recyclingKey={campaign.id}
              contentFit="contain"
              style={styles.brandLogo}
            />
            <Text style={styles.brandMonogram} numberOfLines={1}>
              {campaign.brand_monogram}
            </Text>
          </View>
          <View style={styles.brandMeta}>
            <Text style={styles.brandName} numberOfLines={1}>
              {campaign.brand_name}
            </Text>
            <View style={styles.platformRow}>
              <PlatformIcon
                platform={campaign.platform}
                color={palette.tokens.text.secondary}
                size={13}
              />
              <Text style={styles.platformText}>
                {formatPlatformDisplayName(campaign.platform, locale)}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.rateColumn}>
          <Text style={styles.rateText} maxFontSizeMultiplier={1.15}>
            {payoutText}
          </Text>
        </View>
      </View>

      {isTier3 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setTier3Expanded((prev) => !prev)}
          style={styles.tier3ToggleRow}
          testID={`tier3-toggle-${campaign.slug}`}
        >
          <Text style={styles.tier3ToggleText}>
            {campaign.is_micro_perk
              ? copy.card.microPerkBadge
              : tier3Expanded
                ? copy.card.hideDetails
                : copy.card.expandDetails}
          </Text>
          <ChevronDownIcon color={palette.tokens.text.secondary} size={15} rotated={tier3Expanded} />
        </Pressable>
      ) : null}

      {!isTier3 || tier3Expanded ? (
        <View style={styles.cerinteWell} testID={`cerinte-well-${campaign.slug}`}>
          <View style={styles.cerinteTopRow}>
            <Text style={styles.cerinteLabel}>{copy.card.cerinteLabel}</Text>
            <View style={styles.disclosureBadge}>
              <Text style={styles.disclosureBadgeText}>{copy.card.disclosureTag}</Text>
            </View>
          </View>

          <View style={styles.cerinteRow}>
            <TargetIcon color={palette.tokens.text.secondary} size={14} />
            <Text style={styles.cerinteText}>
              {copy.card.targetAge(campaign.target_age_range)}
            </Text>
          </View>

          {campaign.min_followers > 0 ? (
            <View style={styles.cerinteRow}>
              <UsersIcon color={palette.tokens.text.secondary} size={14} />
              <Text style={styles.cerinteText}>
                {copy.card.minFollowers(formatCompactFollowers(campaign.min_followers))}
              </Text>
            </View>
          ) : null}

          <View style={styles.cerinteRow}>
            <VideoCamIcon color={palette.tokens.text.secondary} size={14} />
            <Text style={styles.cerinteText}>{campaign.cerinte_summary_i18n[locale]}</Text>
          </View>

          {campaign.alcohol_warning_i18n ? (
            <View style={styles.alcoholBanner} testID={`alcohol-warning-${campaign.slug}`}>
              <LockBadgeIcon color={palette.badge18PlusInk} size={14} />
              <Text style={styles.alcoholBannerText}>
                {campaign.alcohol_warning_i18n[locale]}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {isTier2 ? (
        <View style={styles.stretchGroup}>
          <View style={styles.stretchPill} testID={`stretch-delta-${campaign.slug}`}>
            <Text style={styles.stretchPillText}>
              {copy.card.stretchBadge(Math.max(1, followerDelta))}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={onRecheckStats}
            style={styles.recheckButton}
            testID={`recheck-stats-${campaign.slug}`}
          >
            <Text style={styles.recheckButtonText}>{copy.card.recheckStatsCta}</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.actionRow}>
        <Pressable
          accessibilityRole="button"
          onPress={handleToggleSave}
          onPressIn={handlePressInCard}
          onPressOut={handlePressOutCard}
          style={styles.saveButton}
          testID={`save-btn-${campaign.slug}`}
        >
          <BookmarkIcon color={palette.ctaSaveInk} size={15} filled={campaign.saved} />
          <Text style={styles.saveButtonText} maxFontSizeMultiplier={1.15}>
            {campaign.saved ? copy.card.savedCta : copy.card.saveCta}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={handleOpenDetails}
          onPressIn={handlePressInCard}
          onPressOut={handlePressOutCard}
          style={styles.detailsPressable}
          testID={`details-btn-${campaign.slug}`}
        >
          <LinearGradient
            colors={[...palette.ctaDetailsGradient]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.detailsGradient}
          >
            <Text style={styles.detailsText} maxFontSizeMultiplier={1.15}>
              {copy.card.detailsCta}
            </Text>
          </LinearGradient>
        </Pressable>
      </View>
    </Animated.View>
  );
}
