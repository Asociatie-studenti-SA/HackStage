import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { FlashList } from "@shopify/flash-list";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HeaderUtilityButtons } from "../../components/ui/HeaderUtilityButtons";
import { triggerSelectionHaptic } from "../../components/ui/haptics";
import { DrillDownBoardView } from "./DrillDownBoardView";
import { RANKS_COPY } from "./i18n";
import { OverviewPlatformCard } from "./OverviewPlatformCard";
import { useRanksAppBridge } from "./S7Bridge";
import { RanksSandboxStore } from "./sandboxApi";
import {
  buildDrillDownFlashListItems,
  buildTopThreeMilestoneNotification,
} from "./scoring";
import {
  getRanksBottomClearance,
  getRanksSemanticPalette,
  RANKS_GEOMETRY,
  type ThemeMode,
} from "./themeAdapter";
import {
  TIME_WINDOWS,
  type BoardSnapshotResponse,
  type CreatorSyncRequest,
  type LeaderboardBoardId,
  type LeaderboardEntry,
  type OverviewSnapshotResponse,
  type PlatformOverviewCardData,
  type TimeWindow,
} from "./types";

function RanksOverviewSkeleton({ themeMode }: { readonly themeMode: ThemeMode }): React.ReactElement {
  const palette = useMemo(() => getRanksSemanticPalette(themeMode), [themeMode]);
  const pulse = useRef(new Animated.Value(0.6)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: RANKS_GEOMETRY.skeletonPulseMs / 2,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.6,
          duration: RANKS_GEOMETRY.skeletonPulseMs / 2,
          useNativeDriver: true,
        }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [pulse]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        wrap: {
          paddingHorizontal: RANKS_GEOMETRY.headerPaddingHorizontal,
          paddingTop: 12,
          gap: 14,
        },
        cardPlaceholder: {
          height: 214,
          borderRadius: RANKS_GEOMETRY.cardRadius,
          backgroundColor: palette.tokens.bg.sunken,
        },
      }),
    [palette],
  );

  return (
    <View style={styles.wrap} testID="ranks-loading-skeleton">
      {[0, 1, 2].map((idx) => (
        <Animated.View
          key={idx}
          style={[styles.cardPlaceholder, { opacity: pulse }]}
        />
      ))}
    </View>
  );
}

export interface RanksContainerProps {
  readonly initialBoardId?: LeaderboardBoardId | null;
}

export function RanksContainer({ initialBoardId = null }: RanksContainerProps): React.ReactElement {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const appState = useRanksAppBridge();
  const storeRef = useRef(new RanksSandboxStore());
  const dispatchedMilestonesRef = useRef(new Set<string>());

  const [activeWindow, setActiveWindow] = useState<TimeWindow>("today");
  const [selectedBoardId, setSelectedBoardId] = useState<LeaderboardBoardId | null>(initialBoardId);
  const [overviewSnapshot, setOverviewSnapshot] = useState<OverviewSnapshotResponse | null>(null);
  const [boardSnapshot, setBoardSnapshot] = useState<BoardSnapshotResponse | null>(null);
  const [isLoadingOverview, setIsLoadingOverview] = useState(true);
  const [isLoadingBoard, setIsLoadingBoard] = useState(false);

  const palette = useMemo(() => getRanksSemanticPalette(appState.themeMode), [appState.themeMode]);
  const copy = RANKS_COPY[appState.locale];
  const overviewBottomClearance = getRanksBottomClearance(
    appState.enabledTiers,
    insets.bottom,
    false,
  );

  const loadOverview = useCallback(async () => {
    setIsLoadingOverview(true);
    try {
      const data = await storeRef.current.fetchOverview(activeWindow, appState.ticketClaims);
      setOverviewSnapshot(data);
    } finally {
      setIsLoadingOverview(false);
    }
  }, [activeWindow, appState.ticketClaims]);

  const loadBoard = useCallback(
    async (boardId: LeaderboardBoardId) => {
      setIsLoadingBoard(true);
      try {
        const data = await storeRef.current.fetchBoard({
          boardId,
          window: activeWindow,
          viewerClaims: appState.ticketClaims,
          viewerUserId: appState.userId,
          viewerHandle: appState.userHandle,
        });
        setBoardSnapshot(data);

        if (data.viewer_summary?.is_top_three && data.viewer_summary.rank !== null) {
          const dedupeKey = `${boardId}:${activeWindow}:${data.viewer_summary.rank}`;
          if (!dispatchedMilestonesRef.current.has(dedupeKey)) {
            const milestone = buildTopThreeMilestoneNotification({
              userId: appState.userId,
              boardId,
              window: activeWindow,
              rank: data.viewer_summary.rank,
              platformLabelRo: RANKS_COPY.ro.boardLabels[boardId],
              platformLabelEn: RANKS_COPY.en.boardLabels[boardId],
            });
            if (milestone.triggered && milestone.notification) {
              dispatchedMilestonesRef.current.add(dedupeKey);
              appState.addNotification(milestone.notification);
            }
          }
        }
      } finally {
        setIsLoadingBoard(false);
      }
    },
    [activeWindow, appState],
  );

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (selectedBoardId) {
      void loadBoard(selectedBoardId);
    }
  }, [loadBoard, selectedBoardId]);

  const drillDownListItems = useMemo(() => {
    if (!boardSnapshot) return [];
    return buildDrillDownFlashListItems(boardSnapshot.entries, boardSnapshot.board_id);
  }, [boardSnapshot]);

  const handleOpenDrillDown = useCallback((card: PlatformOverviewCardData) => {
    setSelectedBoardId(card.default_board_id);
  }, []);

  const handlePressEntry = useCallback(
    (entry: LeaderboardEntry) => {
      if (entry.video_id) {
        router.push({
          pathname: "/",
          params: { segment: "feed", video_id: entry.video_id },
        });
        return;
      }
      if (appState.enabledTiers.includes(2)) {
        router.push("/map");
      } else {
        router.push("/");
      }
    },
    [appState.enabledTiers, router],
  );

  const handlePressFilmCta = useCallback(() => {
    if (selectedBoardId && (selectedBoardId === "map_exploration" || selectedBoardId === "map_first_100") && appState.enabledTiers.includes(2)) {
      router.push("/map");
      return;
    }
    router.push({
      pathname: "/",
      params: { segment: "create" },
    });
  }, [appState.enabledTiers, router, selectedBoardId]);

  const handleSyncCreatorAccount = useCallback(
    (req: CreatorSyncRequest) => storeRef.current.syncCreatorAccount(req),
    [],
  );

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: {
          flex: 1,
          backgroundColor: palette.tokens.bg.canvas,
          paddingTop: insets.top,
        },
        overviewHeader: {
          paddingHorizontal: RANKS_GEOMETRY.headerPaddingHorizontal,
          paddingTop: 10,
          paddingBottom: 12,
          gap: 12,
        },
        titleBar: {
          flexDirection: "row",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 12,
        },
        titleCol: {
          flex: 1,
        },
        pageTitle: {
          fontSize: 30,
          lineHeight: 38,
          fontWeight: "800",
          color: palette.tokens.text.primary,
          includeFontPadding: false,
        },
        pageSubtitle: {
          fontSize: 14,
          lineHeight: 20,
          color: palette.tokens.text.secondary,
          marginTop: 2,
          includeFontPadding: false,
        },
        segmentTrack: {
          height: RANKS_GEOMETRY.segmentTrackHeight,
          borderRadius: RANKS_GEOMETRY.segmentTrackRadius,
          backgroundColor: palette.tokens.bg.sunken,
          padding: 4,
          flexDirection: "row",
          gap: 4,
        },
        segmentPill: {
          flex: 1,
          borderRadius: 10,
          alignItems: "center",
          justifyContent: "center",
        },
        segmentPillActive: {
          backgroundColor: palette.tokens.bg.surface,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
        },
        segmentText: {
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "600",
          color: palette.tokens.text.secondary,
          includeFontPadding: false,
        },
        segmentTextActive: {
          color: palette.tokens.text.primary,
          fontWeight: "700",
        },
        emptyCard: {
          marginHorizontal: RANKS_GEOMETRY.headerPaddingHorizontal,
          marginTop: 20,
          padding: 20,
          borderRadius: 20,
          backgroundColor: palette.tokens.bg.sunken,
          alignItems: "center",
          gap: 10,
        },
        emptyTitle: {
          fontSize: 17,
          lineHeight: 23,
          fontWeight: "700",
          color: palette.tokens.text.primary,
        },
        emptyBody: {
          fontSize: 14,
          lineHeight: 20,
          color: palette.tokens.text.secondary,
          textAlign: "center",
        },
        retryBtn: {
          paddingHorizontal: 16,
          paddingVertical: 10,
          borderRadius: 12,
          backgroundColor: palette.tokens.brand.orchidStart,
        },
        retryText: {
          fontSize: 14,
          lineHeight: 19,
          fontWeight: "700",
          color: palette.onBrandCta,
        },
        overviewListContent: {
          paddingHorizontal: RANKS_GEOMETRY.headerPaddingHorizontal,
          paddingTop: 2,
          paddingBottom: overviewBottomClearance,
        },
      }),
    [insets.top, overviewBottomClearance, palette],
  );

  if (selectedBoardId && boardSnapshot) {
    return (
      <View style={styles.root}>
        <DrillDownBoardView
          snapshot={boardSnapshot}
          listItems={drillDownListItems}
          locale={appState.locale}
          themeMode={appState.themeMode}
          enabledTiers={appState.enabledTiers}
          bottomInset={insets.bottom}
          isLoading={isLoadingBoard}
          onBackOverview={() => setSelectedBoardId(null)}
          onSelectBoard={(nextBoard) => setSelectedBoardId(nextBoard)}
          onSelectWindow={(nextWindow) => setActiveWindow(nextWindow)}
          onPressEntry={handlePressEntry}
          onPressFilmCta={handlePressFilmCta}
          onSyncCreatorAccount={handleSyncCreatorAccount}
        />
      </View>
    );
  }

  return (
    <View style={styles.root} testID="ranks-overview-view">
      <View style={styles.overviewHeader}>
        <View style={styles.titleBar}>
          <View style={styles.titleCol}>
            <Text style={styles.pageTitle} maxFontSizeMultiplier={1.2}>
              {copy.title}
            </Text>
            <Text style={styles.pageSubtitle}>{copy.subtitle}</Text>
          </View>
          <HeaderUtilityButtons />
        </View>

        <View style={styles.segmentTrack} testID="ranks-window-switcher">
          {TIME_WINDOWS.map((win) => {
            const selected = activeWindow === win;
            return (
              <Pressable
                key={win}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => {
                  triggerSelectionHaptic();
                  setActiveWindow(win);
                }}
                style={[styles.segmentPill, selected ? styles.segmentPillActive : null]}
                testID={`ranks-window-${win}`}
              >
                <Text
                  numberOfLines={1}
                  style={[styles.segmentText, selected ? styles.segmentTextActive : null]}
                >
                  {copy.windows[win]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {isLoadingOverview && !overviewSnapshot ? (
        <RanksOverviewSkeleton themeMode={appState.themeMode} />
      ) : !overviewSnapshot || overviewSnapshot.cards.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>{copy.emptyState.title}</Text>
          <Text style={styles.emptyBody}>{copy.emptyState.body}</Text>
          <Pressable
            onPress={() => {
              void loadOverview();
            }}
            style={styles.retryBtn}
          >
            <Text style={styles.retryText}>{copy.emptyState.retry}</Text>
          </Pressable>
        </View>
      ) : (
        <FlashList
          data={overviewSnapshot.cards}
          keyExtractor={(card) => `${card.platform_id}-${card.window}`}
          getItemType={() => "overview-platform-card"}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.overviewListContent}
          renderItem={({ item }) => (
            <OverviewPlatformCard
              card={item}
              locale={appState.locale}
              themeMode={appState.themeMode}
              onPressDrillDown={handleOpenDrillDown}
            />
          )}
        />
      )}
    </View>
  );
}
