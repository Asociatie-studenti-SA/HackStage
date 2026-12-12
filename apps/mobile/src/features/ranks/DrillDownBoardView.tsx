import React, { useMemo, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { triggerImpactLightHaptic, triggerSelectionHaptic } from "../../components/ui/haptics";
import {
  formatCompactMetric,
  formatExactRankTag,
  formatRankNumber,
  formatResetCountdown,
  isMapBoard,
  RANKS_COPY,
} from "./i18n";
import {
  ChevronLeftIcon,
  CompassIcon,
  DeltaArrowIcon,
  EyeMetricIcon,
  HeartMetricIcon,
  InfoCircleIcon,
  PlatformGlyphIcon,
  PlaySmallIcon,
  ShieldCheckIcon,
} from "./RanksIcons";
import { getPublicitateBadgeText, parseBoardId, resolveVideoBoardId } from "./scoring";
import {
  getRanksBottomClearance,
  getRanksSemanticPalette,
  getStickyFooterBottomOffset,
  RANKS_GEOMETRY,
  type ThemeMode,
} from "./themeAdapter";
import {
  TIME_WINDOWS,
  VIDEO_BOARD_METRICS,
  VIDEO_BOARD_PLATFORMS,
  type BoardSnapshotResponse,
  type CreatorSyncRequest,
  type CreatorSyncResponse,
  type DrillDownListItem,
  type LeaderboardBoardId,
  type LeaderboardEntry,
  type Locale,
  type TimeWindow,
  type VideoBoardMetric,
  type VideoBoardPlatform,
} from "./types";

export interface DrillDownBoardViewProps {
  readonly snapshot: BoardSnapshotResponse;
  readonly listItems: readonly DrillDownListItem[];
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly enabledTiers: readonly number[];
  readonly bottomInset: number;
  readonly isLoading: boolean;
  readonly onBackOverview: () => void;
  readonly onSelectBoard: (boardId: LeaderboardBoardId) => void;
  readonly onSelectWindow: (window: TimeWindow) => void;
  readonly onPressEntry: (entry: LeaderboardEntry) => void;
  readonly onPressFilmCta: () => void;
  readonly onSyncCreatorAccount: (request: CreatorSyncRequest) => Promise<CreatorSyncResponse>;
}

export function DrillDownBoardView({
  snapshot,
  listItems,
  locale,
  themeMode,
  enabledTiers,
  bottomInset,
  isLoading,
  onBackOverview,
  onSelectBoard,
  onSelectWindow,
  onPressEntry,
  onPressFilmCta,
  onSyncCreatorAccount,
}: DrillDownBoardViewProps): React.ReactElement {
  const copy = RANKS_COPY[locale];
  const palette = useMemo(() => getRanksSemanticPalette(themeMode), [themeMode]);
  const parsed = useMemo(() => parseBoardId(snapshot.board_id), [snapshot.board_id]);
  const isMap = isMapBoard(snapshot.board_id);

  const [guideVisible, setGuideVisible] = useState(false);
  const [handleDraft, setHandleDraft] = useState("");
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const bottomClearance = getRanksBottomClearance(enabledTiers, bottomInset, true);
  const stickyBottomOffset = getStickyFooterBottomOffset(enabledTiers, bottomInset);
  const showCreatorProBanner =
    parsed.group === "top_clips" &&
    (parsed.videoPlatform === "ig_pro" || parsed.videoPlatform === "fb_pro");

  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: {
          flex: 1,
          backgroundColor: palette.tokens.bg.canvas,
        },
        headerContainer: {
          minHeight: RANKS_GEOMETRY.drillDownHeaderMinHeight,
          paddingHorizontal: RANKS_GEOMETRY.headerPaddingHorizontal,
          paddingTop: 8,
          paddingBottom: 10,
          backgroundColor: palette.tokens.bg.surface,
          borderBottomWidth: palette.borderWidth,
          borderBottomColor: palette.tokens.border.hairline,
          gap: 8,
        },
        topRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        },
        backGroup: {
          flexDirection: "row",
          alignItems: "center",
          flex: 1,
          gap: 8,
        },
        backButton: {
          width: 40,
          height: 40,
          borderRadius: 12,
          backgroundColor: palette.tokens.bg.sunken,
          alignItems: "center",
          justifyContent: "center",
        },
        headerTitle: {
          fontSize: 17,
          lineHeight: 23,
          fontWeight: "700",
          color: palette.tokens.text.primary,
          flexShrink: 1,
          includeFontPadding: false,
        },
        resetPill: {
          paddingHorizontal: 10,
          paddingVertical: 5,
          borderRadius: 999,
          backgroundColor: palette.tokens.bg.sunken,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
        },
        resetText: {
          fontSize: 11,
          lineHeight: 15,
          fontWeight: "600",
          color: palette.tokens.text.secondary,
          fontVariant: ["tabular-nums"],
          includeFontPadding: false,
        },
        groupSwitcherRow: {
          flexDirection: "row",
          backgroundColor: palette.tokens.bg.sunken,
          borderRadius: 12,
          padding: 3,
          gap: 4,
        },
        groupTab: {
          flex: 1,
          height: 34,
          borderRadius: 10,
          alignItems: "center",
          justifyContent: "center",
        },
        groupTabActive: {
          backgroundColor: palette.tokens.bg.surface,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
        },
        groupTabText: {
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "600",
          color: palette.tokens.text.secondary,
          includeFontPadding: false,
        },
        groupTabTextActive: {
          color: palette.tokens.text.primary,
          fontWeight: "700",
        },
        platformStripWrap: {
          height: 36,
        },
        platformPill: {
          height: 32,
          paddingHorizontal: 12,
          borderRadius: 999,
          backgroundColor: palette.tokens.bg.sunken,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          marginRight: 8,
        },
        platformPillActive: {
          backgroundColor: palette.tokens.brand.orchidStart,
        },
        platformPillText: {
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "600",
          color: palette.tokens.text.primary,
          includeFontPadding: false,
        },
        platformPillTextActive: {
          color: palette.onBrandCta,
          fontWeight: "700",
        },
        subControlsRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        },
        metricToggle: {
          flexDirection: "row",
          backgroundColor: palette.tokens.bg.sunken,
          borderRadius: 10,
          padding: 2,
          gap: 2,
        },
        metricPill: {
          paddingHorizontal: 10,
          paddingVertical: 5,
          borderRadius: 8,
        },
        metricPillActive: {
          backgroundColor: palette.tokens.bg.surface,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
        },
        metricPillText: {
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "600",
          color: palette.tokens.text.secondary,
          includeFontPadding: false,
        },
        metricPillTextActive: {
          color: palette.tokens.brand.orchidText,
          fontWeight: "700",
        },
        windowMiniTrack: {
          flexDirection: "row",
          backgroundColor: palette.tokens.bg.sunken,
          borderRadius: 10,
          padding: 2,
          gap: 2,
        },
        windowMiniBtn: {
          paddingHorizontal: 8,
          paddingVertical: 5,
          borderRadius: 8,
        },
        windowMiniBtnActive: {
          backgroundColor: palette.tokens.brand.plum,
        },
        windowMiniText: {
          fontSize: 11,
          lineHeight: 15,
          fontWeight: "600",
          color: palette.tokens.text.secondary,
          includeFontPadding: false,
        },
        windowMiniTextActive: {
          color: palette.onPlumPrimary,
          fontWeight: "700",
        },
        proBanner: {
          marginHorizontal: 18,
          marginTop: 10,
          paddingHorizontal: 12,
          paddingVertical: 9,
          borderRadius: 14,
          backgroundColor: palette.tokens.brand.orchidSoft,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.brand.orchidStart,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        },
        proBannerLeft: {
          flexDirection: "row",
          alignItems: "center",
          flex: 1,
          gap: 8,
        },
        proBannerText: {
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "600",
          color: palette.tokens.brand.orchidText,
          flexShrink: 1,
          includeFontPadding: false,
        },
        proGuideBtn: {
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 999,
          backgroundColor: palette.tokens.brand.orchidStart,
        },
        proGuideBtnText: {
          fontSize: 11,
          lineHeight: 15,
          fontWeight: "700",
          color: palette.onBrandCta,
          includeFontPadding: false,
        },
        statusStrip: {
          marginHorizontal: 18,
          marginTop: 8,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        },
        statusPill: {
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: 999,
          backgroundColor: palette.tokens.bg.sunken,
        },
        statusPillText: {
          fontSize: 11,
          lineHeight: 15,
          fontWeight: "600",
          color: palette.tokens.text.secondary,
          includeFontPadding: false,
        },
        podiumWrap: {
          flexDirection: "row",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 8,
          paddingTop: 10,
          paddingBottom: 14,
        },
        podiumSlot: {
          flex: 1,
          borderRadius: 18,
          backgroundColor: palette.tokens.bg.surface,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
          overflow: "hidden",
          paddingBottom: 10,
          alignItems: "center",
        },
        podiumFirstSlot: {
          paddingBottom: 14,
          borderColor: palette.medalGoldBg,
        },
        podiumTopBar: {
          width: "100%",
          height: 3,
          marginBottom: 10,
        },
        podiumMedal: {
          width: RANKS_GEOMETRY.medalSize,
          height: RANKS_GEOMETRY.medalSize,
          borderRadius: 9999,
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 8,
        },
        podiumMedalText: {
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "800",
          color: palette.medalInk,
          fontVariant: ["tabular-nums"],
          includeFontPadding: false,
        },
        podiumThumb: {
          width: RANKS_GEOMETRY.thumbWidth,
          height: RANKS_GEOMETRY.thumbHeight,
          borderRadius: RANKS_GEOMETRY.thumbRadius,
          backgroundColor: palette.tokens.brand.plum,
          marginBottom: 6,
        },
        podiumHandle: {
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "700",
          color: palette.tokens.text.primary,
          paddingHorizontal: 6,
          includeFontPadding: false,
        },
        podiumMetric: {
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
          color: palette.tokens.brand.orchidText,
          fontVariant: ["tabular-nums"],
          marginTop: 2,
          includeFontPadding: false,
        },
        cutoffRow: {
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          marginVertical: 10,
        },
        cutoffLine: {
          flex: 1,
          height: 1,
          backgroundColor: palette.tokens.border.hairline,
        },
        cutoffPill: {
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 10,
          paddingVertical: 5,
          borderRadius: 999,
          backgroundColor: palette.first100Bg,
        },
        cutoffText: {
          fontSize: 11,
          lineHeight: 15,
          fontWeight: "700",
          color: palette.first100Ink,
          fontVariant: ["tabular-nums"],
          includeFontPadding: false,
        },
        entryRow: {
          minHeight: RANKS_GEOMETRY.rowMinHeight,
          borderRadius: 16,
          backgroundColor: palette.tokens.bg.surface,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
          paddingHorizontal: 12,
          paddingVertical: 8,
          marginBottom: 8,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
        },
        entryRowPressed: {
          opacity: 0.9,
          transform: [{ scale: 0.99 }],
        },
        rankCol: {
          width: 40,
          alignItems: "center",
        },
        rankNumText: {
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
          color: palette.tokens.text.primary,
          fontVariant: ["tabular-nums"],
          includeFontPadding: false,
        },
        deltaRow: {
          flexDirection: "row",
          alignItems: "center",
          gap: 2,
          marginTop: 2,
        },
        deltaText: {
          fontSize: 10,
          lineHeight: 14,
          fontWeight: "700",
          fontVariant: ["tabular-nums"],
          includeFontPadding: false,
        },
        rowThumbnail: {
          width: RANKS_GEOMETRY.thumbWidth,
          height: RANKS_GEOMETRY.thumbHeight,
          borderRadius: RANKS_GEOMETRY.thumbRadius,
          backgroundColor: palette.tokens.brand.plum,
        },
        rowInfoCol: {
          flex: 1,
          gap: 3,
        },
        rowHandle: {
          fontSize: 14,
          lineHeight: 19,
          fontWeight: "700",
          color: palette.tokens.text.primary,
          includeFontPadding: false,
        },
        rowSub: {
          fontSize: 12,
          lineHeight: 16,
          color: palette.tokens.text.secondary,
          includeFontPadding: false,
        },
        badgesRow: {
          flexDirection: "row",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 6,
          marginTop: 2,
        },
        pubBadge: {
          paddingHorizontal: 6,
          paddingVertical: 2,
          borderRadius: 999,
          backgroundColor: palette.publicitateBg,
          borderWidth: 1,
          borderColor: palette.publicitateBorder,
        },
        pubBadgeText: {
          fontSize: 10,
          lineHeight: 14,
          fontWeight: "700",
          color: palette.publicitateInk,
          includeFontPadding: false,
        },
        adultBadge: {
          paddingHorizontal: 6,
          paddingVertical: 2,
          borderRadius: 999,
          backgroundColor: palette.adultBadgeBg,
        },
        adultBadgeText: {
          fontSize: 10,
          lineHeight: 14,
          fontWeight: "700",
          color: palette.adultBadgeInk,
          includeFontPadding: false,
        },
        first100Badge: {
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          paddingHorizontal: 6,
          paddingVertical: 2,
          borderRadius: 999,
          backgroundColor: palette.first100Bg,
        },
        first100BadgeText: {
          fontSize: 10,
          lineHeight: 14,
          fontWeight: "700",
          color: palette.first100Ink,
          includeFontPadding: false,
        },
        quarantineBadge: {
          paddingHorizontal: 7,
          paddingVertical: 2,
          borderRadius: 999,
          backgroundColor: palette.quarantineBg,
        },
        quarantineText: {
          fontSize: 10,
          lineHeight: 14,
          fontWeight: "600",
          color: palette.quarantineInk,
          includeFontPadding: false,
        },
        rowMetricCol: {
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
        },
        rowMetricText: {
          fontSize: 14,
          lineHeight: 19,
          fontWeight: "700",
          color: palette.tokens.text.primary,
          fontVariant: ["tabular-nums"],
          includeFontPadding: false,
        },
        stickyFooter: {
          position: "absolute",
          left: 14,
          right: 14,
          bottom: stickyBottomOffset,
          minHeight: RANKS_GEOMETRY.stickyFooterHeight,
          borderRadius: 18,
          backgroundColor: palette.stickyFooterBg,
          borderWidth: palette.borderWidth,
          borderColor: palette.stickyFooterBorder,
          paddingHorizontal: 14,
          paddingVertical: 8,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        },
        stickyLeftCol: {
          flex: 1,
          gap: 2,
        },
        stickyTopLine: {
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          flexWrap: "wrap",
        },
        stickyRankText: {
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
          color: palette.onPlumPrimary,
          fontVariant: ["tabular-nums"],
          includeFontPadding: false,
        },
        topPctPill: {
          paddingHorizontal: 8,
          paddingVertical: 2,
          borderRadius: 999,
          backgroundColor: palette.onPlumWell,
        },
        topPctText: {
          fontSize: 11,
          lineHeight: 15,
          fontWeight: "700",
          color: palette.onPlumPrimary,
          fontVariant: ["tabular-nums"],
          includeFontPadding: false,
        },
        stickyMetricLine: {
          fontSize: 12,
          lineHeight: 16,
          color: palette.onPlumSecondary,
          fontVariant: ["tabular-nums"],
          includeFontPadding: false,
        },
        filmCtaGrad: {
          height: 38,
          paddingHorizontal: 14,
          borderRadius: 12,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
        },
        filmCtaText: {
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
          color: palette.onBrandCta,
          includeFontPadding: false,
        },
        modalBackdrop: {
          flex: 1,
          backgroundColor: palette.modalBackdrop,
          justifyContent: "flex-end",
        },
        modalSheet: {
          backgroundColor: palette.tokens.bg.surface,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          paddingHorizontal: 20,
          paddingTop: 16,
          paddingBottom: Math.max(bottomInset, 24),
          gap: 10,
        },
        modalTitle: {
          fontSize: 20,
          lineHeight: 27,
          fontWeight: "700",
          color: palette.tokens.text.primary,
        },
        modalSubtitle: {
          fontSize: 14,
          lineHeight: 20,
          color: palette.tokens.text.secondary,
        },
        modalStep: {
          fontSize: 13,
          lineHeight: 19,
          color: palette.tokens.text.primary,
        },
        modalInput: {
          height: 44,
          borderRadius: 12,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.input,
          backgroundColor: palette.tokens.bg.sunken,
          paddingHorizontal: 12,
          fontSize: 14,
          color: palette.tokens.text.primary,
        },
        modalSyncStatus: {
          fontSize: 12,
          lineHeight: 17,
          fontWeight: "600",
          color: palette.tokens.status.positive,
        },
        modalButtonsRow: {
          flexDirection: "row",
          gap: 10,
          marginTop: 4,
        },
        modalSecondaryBtn: {
          flex: 1,
          height: 44,
          borderRadius: 12,
          backgroundColor: palette.tokens.brand.orchidSoft,
          alignItems: "center",
          justifyContent: "center",
        },
        modalSecondaryText: {
          fontSize: 14,
          lineHeight: 19,
          fontWeight: "700",
          color: palette.tokens.brand.orchidText,
        },
        modalPrimaryBtnWrap: {
          flex: 1.4,
        },
        modalPrimaryGrad: {
          height: 44,
          borderRadius: 12,
          alignItems: "center",
          justifyContent: "center",
        },
        modalPrimaryText: {
          fontSize: 14,
          lineHeight: 19,
          fontWeight: "700",
          color: palette.onBrandCta,
        },
        skeletonListWrap: {
          paddingHorizontal: 18,
          paddingTop: 12,
        },
        skeletonRow: {
          height: RANKS_GEOMETRY.rowMinHeight,
          borderRadius: 16,
          backgroundColor: palette.tokens.bg.sunken,
          marginBottom: 8,
        },
        drillDownListContent: {
          paddingHorizontal: 18,
          paddingTop: 10,
          paddingBottom: bottomClearance,
        },
        medalGold: {
          backgroundColor: palette.medalGoldBg,
        },
        medalSilver: {
          backgroundColor: palette.medalSilverBg,
        },
        medalBronze: {
          backgroundColor: palette.medalBronzeBg,
        },
        deltaPositiveText: {
          color: palette.deltaPositiveInk,
        },
        deltaNegativeText: {
          color: palette.tokens.text.muted,
        },
      }),
    [bottomClearance, bottomInset, palette, stickyBottomOffset],
  );

  const handleGroupSwitch = (group: "top_clips" | "map_explorer") => {
    triggerSelectionHaptic();
    if (group === "map_explorer") {
      onSelectBoard("map_exploration");
    } else {
      onSelectBoard(resolveVideoBoardId(parsed.videoPlatform, parsed.videoMetric));
    }
  };

  const handlePlatformSelect = (plat: VideoBoardPlatform) => {
    triggerSelectionHaptic();
    onSelectBoard(resolveVideoBoardId(plat, parsed.videoMetric));
  };

  const handleMetricSelect = (metric: VideoBoardMetric) => {
    triggerSelectionHaptic();
    onSelectBoard(resolveVideoBoardId(parsed.videoPlatform, metric));
  };

  const handleSyncPress = async () => {
    setIsSyncing(true);
    try {
      const targetPlat: VideoBoardPlatform =
        parsed.videoPlatform === "fb_pro" ? "fb_pro" : "ig_pro";
      const res = await onSyncCreatorAccount({
        platform: targetPlat,
        external_handle: handleDraft.trim() || "@creator.fest",
        account_kind: "creator_pro",
      });
      if (res.ok) {
        setSyncMessage(copy.creatorProModal.syncSuccess);
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const viewer = snapshot.viewer_summary;
  const sourceBannerText =
    snapshot.source_mode === "offline_snapshot"
      ? copy.offlineSavedBadge
      : snapshot.source_mode === "demo_snapshot"
        ? copy.demoSnapshotBadge
        : copy.liveBadge;

  const renderMetricIcon = () => {
    if (isMap) {
      return <CompassIcon color={palette.tokens.brand.orchidText} size={15} />;
    }
    if (parsed.videoMetric === "likes") {
      return <HeartMetricIcon color={palette.tokens.accent.coral} size={15} />;
    }
    return <EyeMetricIcon color={palette.tokens.brand.orchidText} size={15} />;
  };

  return (
    <View style={styles.container} testID="ranks-drilldown-view">
      <View style={styles.headerContainer}>
        <View style={styles.topRow}>
          <View style={styles.backGroup}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.backLabel}
              hitSlop={8}
              onPress={() => {
                triggerSelectionHaptic();
                onBackOverview();
              }}
              style={styles.backButton}
              testID="drilldown-back-button"
            >
              <ChevronLeftIcon color={palette.tokens.text.primary} size={20} />
            </Pressable>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {`${copy.title} · ${copy.boardLabels[snapshot.board_id]}`}
            </Text>
          </View>

          <View style={styles.resetPill}>
            <Text style={styles.resetText}>
              {`${copy.resetPrefix} ${formatResetCountdown(snapshot.reset_countdown_sec)}`}
            </Text>
          </View>
        </View>

        <View style={styles.groupSwitcherRow}>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: parsed.group === "top_clips" }}
            onPress={() => handleGroupSwitch("top_clips")}
            style={[
              styles.groupTab,
              parsed.group === "top_clips" ? styles.groupTabActive : null,
            ]}
          >
            <Text
              style={[
                styles.groupTabText,
                parsed.group === "top_clips" ? styles.groupTabTextActive : null,
              ]}
            >
              {copy.groups.topClips}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: parsed.group === "map_explorer" }}
            onPress={() => handleGroupSwitch("map_explorer")}
            style={[
              styles.groupTab,
              parsed.group === "map_explorer" ? styles.groupTabActive : null,
            ]}
          >
            <Text
              style={[
                styles.groupTabText,
                parsed.group === "map_explorer" ? styles.groupTabTextActive : null,
              ]}
            >
              {copy.groups.mapExplorer}
            </Text>
          </Pressable>
        </View>

        {parsed.group === "top_clips" ? (
          <View style={styles.platformStripWrap}>
            <FlashList
              horizontal
              data={VIDEO_BOARD_PLATFORMS}
              keyExtractor={(plat) => plat}
              getItemType={() => "platform-pill"}
              showsHorizontalScrollIndicator={false}
              renderItem={({ item: plat }) => {
                const selected = parsed.videoPlatform === plat;
                return (
                  <Pressable
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    onPress={() => handlePlatformSelect(plat)}
                    style={[styles.platformPill, selected ? styles.platformPillActive : null]}
                  >
                    <PlatformGlyphIcon
                      platform={plat}
                      color={selected ? palette.onBrandCta : palette.tokens.text.primary}
                      size={14}
                    />
                    <Text
                      style={[
                        styles.platformPillText,
                        selected ? styles.platformPillTextActive : null,
                      ]}
                    >
                      {copy.platforms[plat]}
                    </Text>
                  </Pressable>
                );
              }}
            />
          </View>
        ) : null}

        <View style={styles.subControlsRow}>
          {parsed.group === "top_clips" ? (
            <View style={styles.metricToggle}>
              {VIDEO_BOARD_METRICS.map((metric) => {
                const selected = parsed.videoMetric === metric;
                return (
                  <Pressable
                    key={metric}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    onPress={() => handleMetricSelect(metric)}
                    style={[styles.metricPill, selected ? styles.metricPillActive : null]}
                  >
                    <Text
                      style={[
                        styles.metricPillText,
                        selected ? styles.metricPillTextActive : null,
                      ]}
                    >
                      {copy.metrics[metric]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <View style={styles.metricToggle}>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: snapshot.board_id === "map_exploration" }}
                onPress={() => {
                  triggerSelectionHaptic();
                  onSelectBoard("map_exploration");
                }}
                style={[
                  styles.metricPill,
                  snapshot.board_id === "map_exploration" ? styles.metricPillActive : null,
                ]}
              >
                <Text
                  style={[
                    styles.metricPillText,
                    snapshot.board_id === "map_exploration" ? styles.metricPillTextActive : null,
                  ]}
                >
                  {copy.mapMetrics.explorationPct}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: snapshot.board_id === "map_first_100" }}
                onPress={() => {
                  triggerSelectionHaptic();
                  onSelectBoard("map_first_100");
                }}
                style={[
                  styles.metricPill,
                  snapshot.board_id === "map_first_100" ? styles.metricPillActive : null,
                ]}
              >
                <Text
                  style={[
                    styles.metricPillText,
                    snapshot.board_id === "map_first_100" ? styles.metricPillTextActive : null,
                  ]}
                >
                  {copy.mapMetrics.first100}
                </Text>
              </Pressable>
            </View>
          )}

          <View style={styles.windowMiniTrack}>
            {TIME_WINDOWS.map((win) => {
              const selected = snapshot.window === win;
              return (
                <Pressable
                  key={win}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    triggerSelectionHaptic();
                    onSelectWindow(win);
                  }}
                  style={[styles.windowMiniBtn, selected ? styles.windowMiniBtnActive : null]}
                >
                  <Text
                    style={[
                      styles.windowMiniText,
                      selected ? styles.windowMiniTextActive : null,
                    ]}
                  >
                    {copy.windows[win]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      {showCreatorProBanner ? (
        <View style={styles.proBanner}>
          <View style={styles.proBannerLeft}>
            <InfoCircleIcon color={palette.tokens.brand.orchidText} size={16} />
            <Text style={styles.proBannerText} numberOfLines={2}>
              {copy.badges.creatorProNeeded}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              triggerImpactLightHaptic();
              setGuideVisible(true);
            }}
            style={styles.proGuideBtn}
          >
            <Text style={styles.proGuideBtnText}>{copy.badges.creatorProGuideCta}</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.statusStrip}>
        <View style={styles.statusPill}>
          <Text style={styles.statusPillText}>{sourceBannerText}</Text>
        </View>
      </View>

      {isLoading ? (
        <View style={styles.skeletonListWrap}>
          <View style={styles.skeletonRow} />
          <View style={styles.skeletonRow} />
          <View style={styles.skeletonRow} />
        </View>
      ) : (
        <FlashList
          data={listItems}
          keyExtractor={(item) => item.id}
          getItemType={(item) => item.kind}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.drillDownListContent}
          renderItem={({ item }) => {
            if (item.kind === "podium") {
              const first = item.entries[0];
              const second = item.entries[1];
              const third = item.entries[2];
              const podiumOrder = [second, first, third].filter(
                (entry): entry is LeaderboardEntry => Boolean(entry),
              );
              return (
                <View style={styles.podiumWrap}>
                  {podiumOrder.map((entry) => {
                    const isFirst = entry.rank === 1;
                    const medalStyle =
                      entry.rank === 1
                        ? styles.medalGold
                        : entry.rank === 2
                          ? styles.medalSilver
                          : styles.medalBronze;
                    return (
                      <Pressable
                        key={entry.id}
                        accessibilityRole="button"
                        accessibilityLabel={`${copy.a11y.watchClipPrefix} ${entry.handle}`}
                        onPress={() => {
                          triggerImpactLightHaptic();
                          onPressEntry(entry);
                        }}
                        style={[styles.podiumSlot, isFirst ? styles.podiumFirstSlot : null]}
                      >
                        <View style={[styles.podiumTopBar, medalStyle]} />
                        <View style={[styles.podiumMedal, medalStyle]}>
                          <Text style={styles.podiumMedalText}>{entry.rank}</Text>
                        </View>
                        <Image
                          source={{ uri: entry.thumbnail_url }}
                          recyclingKey={`podium-thumb-${entry.id}`}
                          contentFit="cover"
                          style={styles.podiumThumb}
                        />
                        <Text style={styles.podiumHandle} numberOfLines={1}>
                          {entry.handle}
                        </Text>
                        <Text style={styles.podiumMetric}>
                          {formatCompactMetric(entry.metric_value, locale, isMap)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              );
            }

            if (item.kind === "cutoff_divider") {
              return (
                <View style={styles.cutoffRow} testID="first-100-cutoff-divider">
                  <View style={styles.cutoffLine} />
                  <View style={styles.cutoffPill}>
                    <ShieldCheckIcon color={palette.first100Ink} size={14} />
                    <Text style={styles.cutoffText}>
                      {`${copy.badges.first100Divider} — ${formatExactRankTag(item.cutoff_rank)}`}
                    </Text>
                  </View>
                  <View style={styles.cutoffLine} />
                </View>
              );
            }

            const entry = item.entry;
            const delta = entry.previous_rank - entry.rank;
            const pubBadge = getPublicitateBadgeText(entry);
            const showFirst100 = isMap && entry.first_100_rank !== null && entry.first_100_rank <= 100;

            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${copy.a11y.watchClipPrefix} ${entry.handle}`}
                onPress={() => {
                  triggerImpactLightHaptic();
                  onPressEntry(entry);
                }}
                style={({ pressed }) => [styles.entryRow, pressed ? styles.entryRowPressed : null]}
                testID={`rank-row-${entry.rank}`}
              >
                <View style={styles.rankCol}>
                  <Text style={styles.rankNumText}>{formatRankNumber(entry.rank)}</Text>
                  {delta !== 0 ? (
                    <View style={styles.deltaRow}>
                      <DeltaArrowIcon
                        direction={delta > 0 ? "up" : "down"}
                        color={delta > 0 ? palette.deltaPositiveInk : palette.tokens.text.muted}
                        size={10}
                      />
                      <Text
                        style={[
                          styles.deltaText,
                          delta > 0 ? styles.deltaPositiveText : styles.deltaNegativeText,
                        ]}
                      >
                        {Math.abs(delta)}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <Image
                  source={{ uri: entry.thumbnail_url }}
                  recyclingKey={`lb-thumb-${entry.id}`}
                  contentFit="cover"
                  style={styles.rowThumbnail}
                />

                <View style={styles.rowInfoCol}>
                  <Text style={styles.rowHandle} numberOfLines={1}>
                    {entry.handle}
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {entry.stage_or_zone}
                  </Text>
                  {pubBadge || entry.is_alcohol_18_plus || showFirst100 || entry.moderation_status === "QUARANTINED_REVIEW" ? (
                    <View style={styles.badgesRow}>
                      {pubBadge ? (
                        <View style={styles.pubBadge}>
                          <Text style={styles.pubBadgeText}>{pubBadge}</Text>
                        </View>
                      ) : null}
                      {entry.is_alcohol_18_plus ? (
                        <View style={styles.adultBadge}>
                          <Text style={styles.adultBadgeText}>{copy.badges.adult18}</Text>
                        </View>
                      ) : null}
                      {showFirst100 ? (
                        <View style={styles.first100Badge}>
                          <ShieldCheckIcon color={palette.first100Ink} size={12} />
                          <Text style={styles.first100BadgeText}>{copy.badges.first100Short}</Text>
                        </View>
                      ) : null}
                      {entry.moderation_status === "QUARANTINED_REVIEW" ? (
                        <View style={styles.quarantineBadge}>
                          <Text style={styles.quarantineText}>{copy.badges.quarantined}</Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>

                <View style={styles.rowMetricCol}>
                  <Text style={styles.rowMetricText}>
                    {formatCompactMetric(entry.metric_value, locale, isMap)}
                  </Text>
                  {renderMetricIcon()}
                </View>
              </Pressable>
            );
          }}
        />
      )}

      {viewer ? (
        <View style={styles.stickyFooter} testID="ranks-sticky-footer">
          <View style={styles.stickyLeftCol}>
            <View style={styles.stickyTopLine}>
              <Text style={styles.stickyRankText}>
                {viewer.rank !== null
                  ? `${copy.stickyFooter.yourRankPrefix} · ${formatExactRankTag(viewer.rank)}`
                  : copy.stickyFooter.unrankedLabel}
              </Text>
              <View style={styles.topPctPill}>
                <Text style={styles.topPctText}>
                  {`${copy.stickyFooter.topPercentPrefix} ${viewer.top_percent}%`}
                </Text>
              </View>
            </View>
            <Text style={styles.stickyMetricLine}>
              {viewer.moderation_status === "QUARANTINED_REVIEW"
                ? copy.badges.quarantined
                : `${viewer.handle} · ${formatCompactMetric(viewer.metric_value, locale, isMap)}`}
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              triggerImpactLightHaptic();
              onPressFilmCta();
            }}
          >
            <LinearGradient
              colors={[palette.tokens.brand.orchidStart, palette.tokens.brand.orchidEnd]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.filmCtaGrad}
            >
              <PlaySmallIcon color={palette.onBrandCta} size={12} />
              <Text style={styles.filmCtaText}>
                {isMap && enabledTiers.includes(2)
                  ? copy.stickyFooter.exploreCta
                  : copy.stickyFooter.filmCta}
              </Text>
            </LinearGradient>
          </Pressable>
        </View>
      ) : null}

      <Modal
        visible={guideVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setGuideVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>{copy.creatorProModal.title}</Text>
            <Text style={styles.modalSubtitle}>{copy.creatorProModal.subtitle}</Text>
            {copy.creatorProModal.steps.map((step) => (
              <Text key={step} style={styles.modalStep}>
                {step}
              </Text>
            ))}
            <TextInput
              value={handleDraft}
              onChangeText={setHandleDraft}
              placeholder={copy.creatorProModal.syncHandlePlaceholder}
              placeholderTextColor={palette.tokens.text.muted}
              autoCapitalize="none"
              style={styles.modalInput}
            />
            {syncMessage ? <Text style={styles.modalSyncStatus}>{syncMessage}</Text> : null}
            <View style={styles.modalButtonsRow}>
              <Pressable
                onPress={() => setGuideVisible(false)}
                style={styles.modalSecondaryBtn}
              >
                <Text style={styles.modalSecondaryText}>{copy.creatorProModal.closeButton}</Text>
              </Pressable>
              <Pressable
                disabled={isSyncing}
                onPress={() => {
                  void handleSyncPress();
                }}
                style={styles.modalPrimaryBtnWrap}
              >
                <LinearGradient
                  colors={[palette.tokens.brand.orchidStart, palette.tokens.brand.orchidEnd]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.modalPrimaryGrad}
                >
                  <Text style={styles.modalPrimaryText}>{copy.creatorProModal.syncButton}</Text>
                </LinearGradient>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
