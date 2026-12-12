import React, { useEffect } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useVideoPlayer, VideoView } from "expo-video";
import type {
  CaptureDraft,
  Locale,
  TemplateCategoryFilter,
  ThemeMode
} from "./contracts";
import { triggerImpactHaptic, triggerSelectionHaptic } from "./expoAdapters";
import {
  formatCompactCount,
  formatDurationClock,
  VIDEO_COPY
} from "./i18n";
import { getBottomDockClearance, VIDEO_UI_GEOMETRY } from "./motion";
import type { SandboxVideoTemplate } from "./sandboxApi";
import {
  resolveBorderWidth,
  resolveSemanticInks,
  resolveThemeTokens
} from "./themeAdapter";
import {
  ClockIcon,
  PlayTriangleIcon,
  SparkleWandIcon,
  TagIcon,
  TargetIcon,
  UploadTrayIcon,
  UsersIcon
} from "./VideoIcons";

const CATEGORY_ORDER: readonly TemplateCategoryFilter[] = [
  "toate",
  "prietenie",
  "dans",
  "mancare",
  "noapte"
];

export interface TemplatesScreenProps {
  readonly templates: readonly SandboxVideoTemplate[];
  readonly activeCategory: TemplateCategoryFilter;
  readonly lockedTemplateId: string | null;
  readonly drafts: readonly CaptureDraft[];
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly enabledTiers: readonly number[];
  readonly bottomInset: number;
  readonly isActiveSegment: boolean;
  readonly processingStepIndex: number | null;
  readonly errorModal: {
    readonly visible: boolean;
    readonly kind: "BLACK_POCKET" | "BLURRY" | "BLOCKED_SAFETY" | null;
  };
  readonly onSelectCategory: (category: TemplateCategoryFilter) => void;
  readonly onClearLockedTemplate: () => void;
  readonly onPressGenerateClip: (template: SandboxVideoTemplate) => void;
  readonly onPressUploadClip: (template: SandboxVideoTemplate) => void;
  readonly onRetryDraft: (draft: CaptureDraft) => void;
  readonly onCloseErrorModal: () => void;
  readonly onRetakeAfterError: () => void;
}

interface TemplateCardProps {
  readonly item: SandboxVideoTemplate;
  readonly isLocked: boolean;
  readonly isActiveSegment: boolean;
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly onGenerate: (template: SandboxVideoTemplate) => void;
  readonly onUpload: (template: SandboxVideoTemplate) => void;
}

function TemplatePreviewCard({
  item,
  isLocked,
  isActiveSegment,
  locale,
  themeMode,
  onGenerate,
  onUpload
}: TemplateCardProps) {
  const copy = VIDEO_COPY[locale].templates;
  const tokens = resolveThemeTokens(themeMode);
  const inks = resolveSemanticInks(themeMode, tokens);
  const borderWidth = resolveBorderWidth(themeMode);

  const previewSurfaceColor =
    item.preview_card_theme === "navy"
      ? tokens.brand.navy
      : tokens.brand.plum;

  const player = useVideoPlayer(item.preview_video_url, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });

  useEffect(() => {
    if (isActiveSegment) {
      player.play();
    } else {
      player.pause();
    }
  }, [isActiveSegment, player]);

  return (
    <View
      style={[
        styles.templateCard,
        {
          backgroundColor: tokens.bg.surface,
          borderColor: isLocked ? tokens.brand.orchidStart : tokens.border.hairline,
          borderWidth: isLocked ? 2 : borderWidth
        }
      ]}
    >
      <View
        style={[
          styles.previewBox,
          { backgroundColor: previewSurfaceColor }
        ]}
      >
        <Image
          source={{ uri: item.preview_poster_url }}
          recyclingKey={`tpl-poster-${item.id}`}
          contentFit="cover"
          style={styles.previewMedia}
        />

        <VideoView
          player={player}
          contentFit="cover"
          nativeControls={false}
          style={styles.previewMedia}
        />

        <View
          style={[
            styles.trendPill,
            { backgroundColor: tokens.accent.coral }
          ]}
        >
          <Text style={[styles.trendPillText, { color: inks.onCoralBadge }]}>
            {`#${item.trend_rank} ${copy.trendBadgeSuffix}`}
          </Text>
        </View>

        <View
          style={[
            styles.previewPlayCircle,
            { backgroundColor: inks.onDarkSurface }
          ]}
        >
          <PlayTriangleIcon color={previewSurfaceColor} size={18} />
        </View>

        <View
          style={[
            styles.durationPill,
            { backgroundColor: inks.darkWell }
          ]}
        >
          <Text style={[styles.durationText, { color: inks.onDarkSurface }]}>
            {formatDurationClock(item.duration_sec)}
          </Text>
        </View>
      </View>

      <View style={styles.detailsCol}>
        <Text
          numberOfLines={2}
          style={[styles.templateTitle, { color: tokens.text.primary }]}
        >
          {item.title_i18n[locale]}
        </Text>

        <View style={styles.usageRow}>
          <UsersIcon color={tokens.brand.orchidText} size={14} />
          <Text style={[styles.usageText, { color: tokens.text.secondary }]}>
            {`${copy.usedPrefix} ${formatCompactCount(item.usage_count, locale)} ${copy.usedSuffix}`}
          </Text>
        </View>

        <View
          style={[
            styles.detailsWell,
            { backgroundColor: tokens.bg.sunken }
          ]}
        >
          <Text style={[styles.detailsHeading, { color: tokens.text.muted }]}>
            {copy.detailsHeading}
          </Text>

          <View style={styles.detailLine}>
            <TargetIcon color={tokens.brand.orchidText} size={13} />
            <Text style={[styles.detailText, { color: tokens.text.secondary }]}>
              {`${copy.targetLabel}: ${item.target_age_range}`}
            </Text>
          </View>

          <View style={styles.detailLine}>
            <TagIcon color={tokens.brand.orchidText} size={13} />
            <Text
              numberOfLines={2}
              style={[styles.detailText, { color: tokens.text.secondary }]}
            >
              {`${copy.themeLabel}: ${item.theme_i18n[locale]}`}
            </Text>
          </View>

          <View style={styles.detailLine}>
            <ClockIcon color={tokens.brand.orchidText} size={13} />
            <Text style={[styles.detailText, { color: tokens.text.secondary }]}>
              {`${copy.durationLabel}: ${item.duration_sec} ${copy.durationUnit}`}
            </Text>
          </View>
        </View>

        <Pressable
          onPress={() => {
            void triggerImpactHaptic("medium");
            onGenerate(item);
          }}
          accessibilityRole="button"
        >
          <LinearGradient
            colors={[tokens.brand.orchidStart, tokens.brand.orchidEnd]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.primaryCta}
          >
            <SparkleWandIcon color={inks.onBrandCta} size={16} />
            <Text style={[styles.primaryCtaText, { color: inks.onBrandCta }]}>
              {copy.generateClip}
            </Text>
          </LinearGradient>
        </Pressable>

        <Pressable
          onPress={() => {
            void triggerImpactHaptic("light");
            onUpload(item);
          }}
          accessibilityRole="button"
          style={[
            styles.secondaryCta,
            { backgroundColor: tokens.brand.orchidSoft }
          ]}
        >
          <UploadTrayIcon color={tokens.brand.orchidText} size={16} />
          <Text
            style={[styles.secondaryCtaText, { color: tokens.brand.orchidText }]}
          >
            {copy.uploadClip}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

export function TemplatesScreen({
  templates,
  activeCategory,
  lockedTemplateId,
  drafts,
  locale,
  themeMode,
  enabledTiers,
  bottomInset,
  isActiveSegment,
  processingStepIndex,
  errorModal,
  onSelectCategory,
  onClearLockedTemplate,
  onPressGenerateClip,
  onPressUploadClip,
  onRetryDraft,
  onCloseErrorModal,
  onRetakeAfterError
}: TemplatesScreenProps) {
  const copy = VIDEO_COPY[locale];
  const tokens = resolveThemeTokens(themeMode);
  const inks = resolveSemanticInks(themeMode, tokens);
  const borderWidth = resolveBorderWidth(themeMode);
  const bottomClearance = getBottomDockClearance(enabledTiers, bottomInset);

  const orderedTemplates = lockedTemplateId
    ? [
        ...templates.filter((t) => t.id === lockedTemplateId),
        ...templates.filter((t) => t.id !== lockedTemplateId)
      ]
    : templates;

  const errorMessage =
    errorModal.kind === "BLACK_POCKET"
      ? copy.templates.retakeBlackPocket
      : errorModal.kind === "BLURRY"
        ? copy.templates.retakeBlurry
        : copy.templates.safetyBlockedBody;

  const isSafetyBlock = errorModal.kind === "BLOCKED_SAFETY";

  return (
    <View style={[styles.container, { backgroundColor: tokens.bg.canvas }]}>
      <FlashList
        data={orderedTemplates}
        keyExtractor={(item) => item.id}
        getItemType={(item) => item.preview_card_theme}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 18,
          paddingBottom: bottomClearance + 24
        }}
        ListHeaderComponent={
          <View style={styles.listHeader}>
            <Text style={[styles.pageTitle, { color: tokens.text.primary }]}>
              {copy.templates.title}
            </Text>
            <Text
              style={[styles.pageSubtitle, { color: tokens.text.secondary }]}
            >
              {copy.templates.subtitle}
            </Text>

            {lockedTemplateId ? (
              <View
                style={[
                  styles.lockedBanner,
                  {
                    backgroundColor: tokens.brand.orchidSoft,
                    borderColor: tokens.brand.orchidStart,
                    borderWidth
                  }
                ]}
              >
                <Text
                  style={[
                    styles.lockedBannerText,
                    { color: tokens.brand.orchidText }
                  ]}
                >
                  {copy.feed.templateLockedBanner}
                </Text>
                <Pressable onPress={onClearLockedTemplate}>
                  <Text
                    style={[
                      styles.lockedClearText,
                      { color: tokens.text.primary }
                    ]}
                  >
                    {copy.feed.clearTemplateLock}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {drafts.length > 0 ? (
              <View
                style={[
                  styles.draftBanner,
                  {
                    backgroundColor: tokens.bg.sunken,
                    borderColor: tokens.accent.coral,
                    borderWidth
                  }
                ]}
              >
                <View style={styles.draftTextCol}>
                  <Text
                    style={[styles.draftTitle, { color: tokens.accent.coral }]}
                  >
                    {`${copy.templates.draftsHeading} (${drafts.length})`}
                  </Text>
                  <Text
                    style={[
                      styles.draftSubtitle,
                      { color: tokens.text.secondary }
                    ]}
                  >
                    {copy.templates.weakSignalDraft}
                  </Text>
                </View>
                <Pressable
                  onPress={() => onRetryDraft(drafts[0])}
                  style={[
                    styles.draftRetryBtn,
                    { backgroundColor: tokens.brand.orchidStart }
                  ]}
                >
                  <Text
                    style={[styles.draftRetryText, { color: inks.onBrandCta }]}
                  >
                    {copy.templates.retryDraft}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            <View style={styles.categoriesWrap}>
              <FlashList
                horizontal
                data={CATEGORY_ORDER}
                keyExtractor={(cat) => cat}
                getItemType={() => "category-chip"}
                showsHorizontalScrollIndicator={false}
                renderItem={({ item: category }) => {
                  const selected = activeCategory === category;
                  return (
                    <Pressable
                      onPress={() => {
                        void triggerSelectionHaptic();
                        onSelectCategory(category);
                      }}
                      style={[
                        styles.categoryPill,
                        {
                          backgroundColor: selected
                            ? tokens.brand.orchidStart
                            : tokens.bg.sunken
                        }
                      ]}
                    >
                      <Text
                        style={[
                          styles.categoryLabel,
                          {
                            color: selected
                              ? inks.onBrandCta
                              : tokens.text.primary
                          }
                        ]}
                      >
                        {copy.templates.categories[category]}
                      </Text>
                    </Pressable>
                  );
                }}
              />
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <TemplatePreviewCard
            item={item}
            isLocked={lockedTemplateId === item.id}
            isActiveSegment={isActiveSegment}
            locale={locale}
            themeMode={themeMode}
            onGenerate={onPressGenerateClip}
            onUpload={onPressUploadClip}
          />
        )}
      />

      <Modal
        visible={processingStepIndex !== null}
        transparent
        animationType="fade"
      >
        <View style={[styles.modalBackdrop, { backgroundColor: inks.modalBackdrop }]}>
          <View
            style={[
              styles.progressCard,
              {
                backgroundColor: tokens.bg.surface,
                borderColor: tokens.border.hairline,
                borderWidth
              }
            ]}
          >
            <Text style={[styles.progressTitle, { color: tokens.text.primary }]}>
              {copy.templates.syncingTitle}
            </Text>
            <View style={styles.stepsList}>
              {copy.templates.analyzingSteps.map((label, idx) => {
                const active = (processingStepIndex ?? 0) >= idx;
                return (
                  <View
                    key={label}
                    style={[
                      styles.stepChip,
                      {
                        backgroundColor: active
                          ? tokens.brand.orchidSoft
                          : tokens.bg.sunken
                      }
                    ]}
                  >
                    <Text
                      style={[
                        styles.stepChipText,
                        {
                          color: active
                            ? tokens.brand.orchidText
                            : tokens.text.muted
                        }
                      ]}
                    >
                      {`${idx + 1}/3 · ${label}`}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={errorModal.visible}
        transparent
        animationType="fade"
        onRequestClose={onCloseErrorModal}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: inks.modalBackdrop }]}>
          <View
            style={[
              styles.progressCard,
              {
                backgroundColor: tokens.bg.surface,
                borderColor: tokens.border.hairline,
                borderWidth
              }
            ]}
          >
            <Text
              style={[
                styles.progressTitle,
                {
                  color: isSafetyBlock
                    ? tokens.status.negative
                    : tokens.text.primary
                }
              ]}
            >
              {isSafetyBlock
                ? copy.templates.safetyBlockedTitle
                : copy.templates.retakeTitle}
            </Text>
            <Text style={[styles.errorBody, { color: tokens.text.secondary }]}>
              {errorMessage}
            </Text>
            <View style={styles.errorActions}>
              <Pressable
                onPress={onCloseErrorModal}
                style={[
                  styles.errorSecondaryBtn,
                  { backgroundColor: tokens.bg.sunken }
                ]}
              >
                <Text style={[styles.errorSecondaryText, { color: tokens.text.primary }]}>
                  {copy.templates.close}
                </Text>
              </Pressable>
              {!isSafetyBlock ? (
                <Pressable
                  onPress={onRetakeAfterError}
                  style={[
                    styles.errorPrimaryBtn,
                    { backgroundColor: tokens.brand.orchidStart }
                  ]}
                >
                  <Text style={[styles.errorPrimaryText, { color: inks.onBrandCta }]}>
                    {copy.templates.retakeAction}
                  </Text>
                </Pressable>
              ) : null}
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
  listHeader: {
    paddingTop: 6,
    paddingBottom: 14
  },
  pageTitle: {
    fontSize: 31,
    lineHeight: 40,
    fontWeight: "700",
    marginBottom: 4
  },
  pageSubtitle: {
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 14
  },
  lockedBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 12
  },
  lockedBannerText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700"
  },
  lockedClearText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700"
  },
  draftBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 12,
    gap: 10
  },
  draftTextCol: {
    flex: 1
  },
  draftTitle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700"
  },
  draftSubtitle: {
    fontSize: 12,
    lineHeight: 16
  },
  draftRetryBtn: {
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center"
  },
  draftRetryText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700"
  },
  categoriesWrap: {
    height: 44
  },
  categoryPill: {
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8
  },
  categoryLabel: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600"
  },
  templateCard: {
    flexDirection: "row",
    borderRadius: VIDEO_UI_GEOMETRY.templateCardRadius,
    padding: 14,
    marginBottom: 16,
    gap: 14
  },
  previewBox: {
    width: VIDEO_UI_GEOMETRY.templatePreviewWidth,
    height: VIDEO_UI_GEOMETRY.templatePreviewHeight,
    borderRadius: VIDEO_UI_GEOMETRY.templatePreviewRadius,
    overflow: "hidden",
    position: "relative",
    alignItems: "center",
    justifyContent: "center"
  },
  previewMedia: {
    ...StyleSheet.absoluteFillObject
  },
  trendPill: {
    position: "absolute",
    top: 10,
    left: 8,
    right: 8,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 999,
    alignItems: "center"
  },
  trendPillText: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "700",
    fontVariant: ["tabular-nums"]
  },
  previewPlayCircle: {
    width: 44,
    height: 44,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center"
  },
  durationPill: {
    position: "absolute",
    bottom: 10,
    left: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999
  },
  durationText: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "700",
    fontVariant: ["tabular-nums"]
  },
  detailsCol: {
    flex: 1,
    justifyContent: "space-between"
  },
  templateTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "700",
    marginBottom: 4
  },
  usageRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 10
  },
  usageText: {
    fontSize: 12,
    lineHeight: 17,
    fontVariant: ["tabular-nums"]
  },
  detailsWell: {
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 4,
    marginBottom: 10
  },
  detailsHeading: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "700",
    letterSpacing: 0.6
  },
  detailLine: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6
  },
  detailText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16
  },
  primaryCta: {
    height: 40,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginBottom: 8
  },
  primaryCtaText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700"
  },
  secondaryCta: {
    height: 38,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8
  },
  secondaryCtaText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700"
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 24
  },
  progressCard: {
    borderRadius: 22,
    padding: 20,
    gap: 14
  },
  progressTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "700"
  },
  stepsList: {
    gap: 8
  },
  stepChip: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10
  },
  stepChipText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
    fontVariant: ["tabular-nums"]
  },
  errorBody: {
    fontSize: 14,
    lineHeight: 20
  },
  errorActions: {
    flexDirection: "row",
    gap: 10
  },
  errorSecondaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center"
  },
  errorSecondaryText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700"
  },
  errorPrimaryBtn: {
    flex: 1.2,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center"
  },
  errorPrimaryText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700"
  }
});
