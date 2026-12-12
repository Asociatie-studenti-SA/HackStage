import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Dimensions,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { FlashList } from "@shopify/flash-list";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useVideoPlayer, VideoView } from "expo-video";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring
} from "react-native-reanimated";
import type { Locale, ThemeMode } from "./contracts";
import { triggerImpactHaptic } from "./expoAdapters";
import { formatCompactCount, VIDEO_COPY } from "./i18n";
import {
  getBottomDockClearance,
  SPRING_PRESETS,
  VIDEO_UI_GEOMETRY
} from "./motion";
import type { SandboxComment, SandboxFeedVideo } from "./sandboxApi";
import {
  resolveBorderWidth,
  resolveSemanticInks,
  resolveThemeTokens
} from "./themeAdapter";
import {
  BookmarkIcon,
  CheckIcon,
  CloseXIcon,
  CommentIcon,
  HeartIcon,
  MusicNoteIcon,
  PlayTriangleIcon,
  PlusIcon,
  ShareNodesIcon,
  SparkleWandIcon
} from "./VideoIcons";

const { height: WINDOW_HEIGHT } = Dimensions.get("window");

export interface FeedScreenProps {
  readonly videos: readonly SandboxFeedVideo[];
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly enabledTiers: readonly number[];
  readonly bottomInset: number;
  readonly topHeaderOffset: number;
  readonly isActiveSegment: boolean;
  readonly getCommentsForVideo: (videoId: string) => readonly SandboxComment[];
  readonly onToggleLike: (video: SandboxFeedVideo) => void;
  readonly onToggleSave: (video: SandboxFeedVideo) => void;
  readonly onToggleFollow: (video: SandboxFeedVideo) => void;
  readonly onSubmitComment: (video: SandboxFeedVideo, text: string) => void;
  readonly onShareVideo: (video: SandboxFeedVideo) => void;
  readonly onUseTemplate: (video: SandboxFeedVideo) => void;
  readonly onRetryLoad: () => void;
}

interface FeedVideoCardProps {
  readonly item: SandboxFeedVideo;
  readonly cardHeight: number;
  readonly bottomClearance: number;
  readonly topHeaderOffset: number;
  readonly isActive: boolean;
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly onToggleLike: (video: SandboxFeedVideo) => void;
  readonly onToggleSave: (video: SandboxFeedVideo) => void;
  readonly onToggleFollow: (video: SandboxFeedVideo) => void;
  readonly onOpenComments: (video: SandboxFeedVideo) => void;
  readonly onShareVideo: (video: SandboxFeedVideo) => void;
  readonly onUseTemplate: (video: SandboxFeedVideo) => void;
}

function FeedVideoCard({
  item,
  cardHeight,
  bottomClearance,
  topHeaderOffset,
  isActive,
  locale,
  themeMode,
  onToggleLike,
  onToggleSave,
  onToggleFollow,
  onOpenComments,
  onShareVideo,
  onUseTemplate
}: FeedVideoCardProps) {
  const copy = VIDEO_COPY[locale].feed;
  const tokens = resolveThemeTokens(themeMode);
  const inks = resolveSemanticInks(themeMode, tokens);
  const [isPaused, setIsPaused] = useState(false);

  const likeScale = useSharedValue(1);
  const saveScale = useSharedValue(1);

  const player = useVideoPlayer(item.r2_mp4_url, (instance) => {
    instance.loop = true;
    instance.muted = false;
  });

  useEffect(() => {
    if (isActive && !isPaused) {
      player.play();
    } else {
      player.pause();
    }
  }, [isActive, isPaused, player]);

  const likeAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: likeScale.value }]
  }));

  const saveAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: saveScale.value }]
  }));

  const handleTogglePlay = () => {
    setIsPaused((prev) => !prev);
  };

  const handleLikePress = () => {
    void triggerImpactHaptic("light");
    likeScale.value = 0.88;
    likeScale.value = withSpring(1, {
      ...SPRING_PRESETS.cardPress,
      reduceMotion: ReduceMotion.System
    });
    onToggleLike(item);
  };

  const handleSavePress = () => {
    void triggerImpactHaptic("light");
    saveScale.value = 0.88;
    saveScale.value = withSpring(1, {
      ...SPRING_PRESETS.cardPress,
      reduceMotion: ReduceMotion.System
    });
    onToggleSave(item);
  };

  const ctaDarkInk = resolveThemeTokens("light_plum").text.primary;
  const avatarBgColor =
    inks.avatarPalette[
      item.id.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0) %
        inks.avatarPalette.length
    ];

  return (
    <View style={[styles.cardContainer, { height: cardHeight }]}>
      <LinearGradient
        colors={[tokens.bg.feedCanvasStart, tokens.bg.feedCanvasEnd]}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <Image
        source={{ uri: item.r2_mp4_url }}
        recyclingKey={`feed-poster-${item.id}`}
        contentFit="cover"
        style={styles.posterLayer}
      />

      <VideoView
        player={player}
        contentFit="cover"
        nativeControls={false}
        style={StyleSheet.absoluteFill}
      />

      <Pressable
        onPress={handleTogglePlay}
        accessibilityRole="button"
        accessibilityLabel={isPaused ? copy.playA11y : copy.pauseA11y}
        style={styles.centerTapZone}
      >
        {isPaused ? (
          <View
            style={[
              styles.centerPlayCircle,
              { backgroundColor: inks.darkWell }
            ]}
          >
            <PlayTriangleIcon color={inks.onDarkSurface} size={28} />
          </View>
        ) : null}
      </Pressable>

      <LinearGradient
        pointerEvents="none"
        colors={[inks.feedScrimTransparent, inks.feedScrimMid, inks.feedScrimDeep]}
        locations={[0, 0.45, 1]}
        style={[
          styles.bottomScrim,
          { height: VIDEO_UI_GEOMETRY.feedScrimHeight + bottomClearance }
        ]}
      />

      <View
        style={[
          styles.overlayFooter,
          {
            paddingTop: topHeaderOffset,
            paddingBottom: bottomClearance + 18
          }
        ]}
        pointerEvents="box-none"
      >
        <View style={styles.bottomRow} pointerEvents="box-none">
          <View style={styles.metaColumn}>
            <Text style={[styles.authorHandle, { color: inks.onDarkSurface }]}>
              {item.author_handle}
            </Text>
            <Text
              numberOfLines={3}
              style={[styles.captionText, { color: inks.onDarkSurface }]}
            >
              {`${item.caption} ${item.hashtags.join(" ")}`.trim()}
            </Text>
            <View style={styles.audioRow}>
              <MusicNoteIcon color={inks.onDarkSurface} size={14} />
              <Text
                numberOfLines={1}
                style={[styles.audioLabel, { color: inks.onDarkSurface }]}
              >
                {item.audio_label}
              </Text>
            </View>

            {item.template_id ? (
              <Pressable
                onPress={() => {
                  void triggerImpactHaptic("medium");
                  onUseTemplate(item);
                }}
                accessibilityRole="button"
                style={[
                  styles.useTemplatePill,
                  { backgroundColor: inks.onDarkSurface }
                ]}
              >
                <SparkleWandIcon color={tokens.brand.orchidText} size={18} />
                <Text style={[styles.useTemplateText, { color: ctaDarkInk }]}>
                  {copy.useTemplate}
                </Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.rightRail}>
            <Pressable
              onPress={() => {
                void triggerImpactHaptic("light");
                onToggleFollow(item);
              }}
              accessibilityRole="button"
              accessibilityLabel={
                item.viewer_following ? copy.following : copy.follow
              }
              style={styles.avatarContainer}
            >
              <View
                style={[
                  styles.avatarCircle,
                  { backgroundColor: avatarBgColor }
                ]}
              >
                <Text
                  style={[styles.avatarInitials, { color: inks.onDarkSurface }]}
                >
                  {item.author_initials}
                </Text>
              </View>
              <View
                style={[
                  styles.followBadge,
                  {
                    backgroundColor: item.viewer_following
                      ? tokens.status.positive
                      : tokens.accent.coral
                  }
                ]}
              >
                {item.viewer_following ? (
                  <CheckIcon color={inks.onCoralBadge} size={12} />
                ) : (
                  <PlusIcon color={inks.onCoralBadge} size={12} />
                )}
              </View>
            </Pressable>

            <Pressable
              onPress={handleLikePress}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              style={styles.railButton}
            >
              <Animated.View style={likeAnimStyle}>
                <HeartIcon
                  color={
                    item.viewer_liked ? tokens.accent.coral : inks.onDarkSurface
                  }
                  size={28}
                  filled={item.viewer_liked}
                />
              </Animated.View>
              <Text style={[styles.railCount, { color: inks.onDarkSurface }]}>
                {formatCompactCount(item.likes_count, locale)}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                void triggerImpactHaptic("light");
                onOpenComments(item);
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              style={styles.railButton}
            >
              <CommentIcon color={inks.onDarkSurface} size={27} />
              <Text style={[styles.railCount, { color: inks.onDarkSurface }]}>
                {formatCompactCount(item.comments_count, locale)}
              </Text>
            </Pressable>

            <Pressable
              onPress={handleSavePress}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              style={styles.railButton}
            >
              <Animated.View style={saveAnimStyle}>
                <BookmarkIcon
                  color={
                    item.viewer_saved ? tokens.accent.gold : inks.onDarkSurface
                  }
                  size={26}
                  filled={item.viewer_saved}
                />
              </Animated.View>
              <Text style={[styles.railCount, { color: inks.onDarkSurface }]}>
                {formatCompactCount(item.saves_count, locale)}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                void triggerImpactHaptic("light");
                onShareVideo(item);
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              style={styles.railButton}
            >
              <ShareNodesIcon color={inks.onDarkSurface} size={25} />
              <Text style={[styles.railCount, { color: inks.onDarkSurface }]}>
                {copy.share}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

export function FeedScreen({
  videos,
  locale,
  themeMode,
  enabledTiers,
  bottomInset,
  topHeaderOffset,
  isActiveSegment,
  getCommentsForVideo,
  onToggleLike,
  onToggleSave,
  onToggleFollow,
  onSubmitComment,
  onShareVideo,
  onUseTemplate,
  onRetryLoad
}: FeedScreenProps) {
  const copy = VIDEO_COPY[locale].feed;
  const tokens = resolveThemeTokens(themeMode);
  const inks = resolveSemanticInks(themeMode, tokens);
  const borderWidth = resolveBorderWidth(themeMode);

  const [viewportHeight, setViewportHeight] = useState(WINDOW_HEIGHT);
  const [activeIndex, setActiveIndex] = useState(0);
  const [commentTarget, setCommentTarget] = useState<SandboxFeedVideo | null>(
    null
  );
  const [commentDraft, setCommentDraft] = useState("");

  const bottomClearance = getBottomDockClearance(enabledTiers, bottomInset);

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 70 }).current;
  const onViewableItemsChanged = useCallback(
    (info: { readonly viewableItems: readonly { readonly index: number | null }[] }) => {
      const first = info.viewableItems[0];
      if (first && typeof first.index === "number") {
        setActiveIndex(first.index);
      }
    },
    []
  );

  const handleSendComment = () => {
    if (!commentTarget || !commentDraft.trim()) {
      return;
    }
    onSubmitComment(commentTarget, commentDraft.trim());
    setCommentDraft("");
  };

  const activeComments = commentTarget
    ? getCommentsForVideo(commentTarget.id)
    : [];

  return (
    <View
      style={styles.container}
      onLayout={(evt) => {
        const nextH = evt.nativeEvent.layout.height;
        if (nextH > 200) {
          setViewportHeight(nextH);
        }
      }}
    >
      {videos.length === 0 ? (
        <LinearGradient
          colors={[tokens.bg.feedCanvasStart, tokens.bg.feedCanvasEnd]}
          style={styles.emptyState}
        >
          <Text style={[styles.emptyText, { color: inks.onDarkSurface }]}>
            {copy.emptyTitle}
          </Text>
          <Pressable
            onPress={onRetryLoad}
            style={[
              styles.retryPill,
              { backgroundColor: tokens.brand.orchidStart }
            ]}
          >
            <Text style={[styles.retryText, { color: inks.onBrandCta }]}>
              {copy.retry}
            </Text>
          </Pressable>
        </LinearGradient>
      ) : (
        <FlashList
          data={videos}
          keyExtractor={(item) => item.id}
          getItemType={(item) => item.audio_tier}
          pagingEnabled
          decelerationRate="fast"
          showsVerticalScrollIndicator={false}
          viewabilityConfig={viewabilityConfig}
          onViewableItemsChanged={onViewableItemsChanged}
          renderItem={({ item, index }) => (
            <FeedVideoCard
              item={item}
              cardHeight={viewportHeight}
              bottomClearance={bottomClearance}
              topHeaderOffset={topHeaderOffset}
              isActive={isActiveSegment && index === activeIndex && !commentTarget}
              locale={locale}
              themeMode={themeMode}
              onToggleLike={onToggleLike}
              onToggleSave={onToggleSave}
              onToggleFollow={onToggleFollow}
              onOpenComments={setCommentTarget}
              onShareVideo={onShareVideo}
              onUseTemplate={onUseTemplate}
            />
          )}
        />
      )}

      <Modal
        visible={commentTarget !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setCommentTarget(null)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: inks.modalBackdrop }]}>
          <View
            style={[
              styles.commentsSheet,
              {
                backgroundColor: tokens.bg.surface,
                borderColor: tokens.border.hairline,
                borderWidth
              }
            ]}
          >
            <View style={styles.commentsHeader}>
              <Text style={[styles.commentsTitle, { color: tokens.text.primary }]}>
                {copy.commentsTitle}
              </Text>
              <Pressable
                onPress={() => setCommentTarget(null)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={[
                  styles.closeCommentBtn,
                  { backgroundColor: tokens.bg.sunken }
                ]}
              >
                <CloseXIcon color={tokens.text.primary} size={18} />
              </Pressable>
            </View>

            <View style={styles.commentsListArea}>
              {activeComments.length === 0 ? (
                <Text
                  style={[styles.emptyCommentsText, { color: tokens.text.muted }]}
                >
                  {copy.emptyComments}
                </Text>
              ) : (
                <FlashList
                  data={activeComments}
                  keyExtractor={(item) => item.id}
                  getItemType={() => "comment-row"}
                  renderItem={({ item }) => (
                    <View
                      style={[
                        styles.commentRow,
                        { borderBottomColor: tokens.border.hairline }
                      ]}
                    >
                      <View
                        style={[
                          styles.commentAvatar,
                          { backgroundColor: tokens.brand.orchidSoft }
                        ]}
                      >
                        <Text
                          style={[
                            styles.commentAvatarText,
                            { color: tokens.brand.orchidText }
                          ]}
                        >
                          {item.author_initials}
                        </Text>
                      </View>
                      <View style={styles.commentBodyWrap}>
                        <Text
                          style={[
                            styles.commentAuthor,
                            { color: tokens.text.secondary }
                          ]}
                        >
                          {item.author_handle}
                        </Text>
                        <Text
                          style={[
                            styles.commentBody,
                            { color: tokens.text.primary }
                          ]}
                        >
                          {item.body}
                        </Text>
                      </View>
                    </View>
                  )}
                />
              )}
            </View>

            <View
              style={[
                styles.commentComposer,
                {
                  borderTopColor: tokens.border.hairline,
                  paddingBottom: Math.max(bottomInset, 16)
                }
              ]}
            >
              <TextInput
                value={commentDraft}
                onChangeText={setCommentDraft}
                placeholder={copy.commentPlaceholder}
                placeholderTextColor={tokens.text.muted}
                style={[
                  styles.commentInput,
                  {
                    backgroundColor: tokens.bg.sunken,
                    borderColor: tokens.border.input,
                    color: tokens.text.primary
                  }
                ]}
              />
              <Pressable
                onPress={handleSendComment}
                style={[
                  styles.sendCommentBtn,
                  { backgroundColor: tokens.brand.orchidStart }
                ]}
              >
                <Text style={[styles.sendCommentText, { color: inks.onBrandCta }]}>
                  {copy.commentSend}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  cardContainer: {
    width: "100%",
    position: "relative",
    overflow: "hidden"
  },
  posterLayer: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.28
  },
  centerTapZone: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center"
  },
  centerPlayCircle: {
    width: 72,
    height: 72,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center"
  },
  bottomScrim: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0
  },
  overlayFooter: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "flex-end",
    paddingHorizontal: 18
  },
  bottomRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 12
  },
  metaColumn: {
    flex: 1,
    paddingBottom: 6
  },
  authorHandle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "700",
    marginBottom: 6
  },
  captionText: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 8
  },
  audioRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 16
  },
  audioLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500"
  },
  useTemplatePill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 44,
    paddingHorizontal: 18,
    borderRadius: 999
  },
  useTemplateText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700"
  },
  rightRail: {
    alignItems: "center",
    gap: 16,
    paddingBottom: 4
  },
  avatarContainer: {
    width: VIDEO_UI_GEOMETRY.minHitTargetSize,
    height: 58,
    alignItems: "center",
    justifyContent: "flex-start"
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center"
  },
  avatarInitials: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700"
  },
  followBadge: {
    width: 22,
    height: 22,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -11
  },
  railButton: {
    minWidth: VIDEO_UI_GEOMETRY.minHitTargetSize,
    minHeight: VIDEO_UI_GEOMETRY.minHitTargetSize,
    alignItems: "center",
    justifyContent: "center",
    gap: 4
  },
  railCount: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    fontVariant: ["tabular-nums"]
  },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    gap: 16
  },
  emptyText: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
    fontWeight: "600"
  },
  retryPill: {
    paddingHorizontal: 20,
    height: 44,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center"
  },
  retryText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700"
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: "flex-end"
  },
  commentsSheet: {
    height: "65%",
    borderTopLeftRadius: VIDEO_UI_GEOMETRY.exportSheetTopRadius,
    borderTopRightRadius: VIDEO_UI_GEOMETRY.exportSheetTopRadius,
    paddingTop: 16
  },
  commentsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    marginBottom: 12
  },
  commentsTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "700"
  },
  closeCommentBtn: {
    width: 36,
    height: 36,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center"
  },
  commentsListArea: {
    flex: 1,
    paddingHorizontal: 20
  },
  emptyCommentsText: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 24
  },
  commentRow: {
    flexDirection: "row",
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: 1
  },
  commentAvatar: {
    width: 34,
    height: 34,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center"
  },
  commentAvatarText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700"
  },
  commentBodyWrap: {
    flex: 1
  },
  commentAuthor: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
    marginBottom: 2
  },
  commentBody: {
    fontSize: 14,
    lineHeight: 20
  },
  commentComposer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1
  },
  commentInput: {
    flex: 1,
    height: 44,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 16,
    fontSize: 14,
    lineHeight: 20
  },
  sendCommentBtn: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center"
  },
  sendCommentText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700"
  }
});
