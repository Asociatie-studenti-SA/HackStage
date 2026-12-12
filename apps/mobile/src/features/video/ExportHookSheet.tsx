import React, { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useVideoPlayer, VideoView } from "expo-video";
import type { Locale, ThemeMode, TicketJwtClaims } from "./contracts";
import {
  copyTextToDeviceClipboard,
  ensureLocalMp4File,
  shareLocalVideoSequentially,
  triggerImpactHaptic,
  triggerNotificationHaptic,
  triggerSelectionHaptic
} from "./expoAdapters";
import { VIDEO_COPY } from "./i18n";
import { VIDEO_UI_GEOMETRY } from "./motion";
import type { SandboxVideoTemplate } from "./sandboxApi";
import {
  resolveBorderWidth,
  resolveSemanticInks,
  resolveThemeTokens
} from "./themeAdapter";
import {
  CheckIcon,
  CloseXIcon,
  SparkleWandIcon,
  VolumeIcon
} from "./VideoIcons";
import {
  buildSequentialExportSteps,
  clampCaptionAndHashtags,
  type ExportSheetDraft,
  formatSidecarClipboardText,
  MAX_EXPORT_HASHTAGS,
  runSequentialExportStepper,
  type SequentialExportStep,
  type TikTokPrivacyLevel,
  validateExportBeforePublish
} from "./videoPipeline";

const PRIVACY_LEVELS: readonly TikTokPrivacyLevel[] = [
  "PUBLIC_TO_EVERYONE",
  "MUTUAL_FOLLOW_FRIENDS",
  "FOLLOWER_OF_CREATOR",
  "SELF_ONLY"
];

export interface ExportHookSheetProps {
  readonly visible: boolean;
  readonly draft: ExportSheetDraft | null;
  readonly templates: readonly SandboxVideoTemplate[];
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly enabledTiers: readonly number[];
  readonly isPublicAccount: boolean;
  readonly ticketClaims: TicketJwtClaims | null;
  readonly isRecutting: boolean;
  readonly onUpdateDraft: (next: ExportSheetDraft) => void;
  readonly onRecutVibe: (targetTrendId: string) => Promise<void>;
  readonly onPublishStageBuddy: (payload: {
    readonly job_id: string;
    readonly template_id: string | null;
    readonly trend_id: string;
    readonly campaign_id: string | null;
    readonly r2_mp4_url: string;
    readonly caption: string;
    readonly hashtags: readonly string[];
    readonly audio_tier: ExportSheetDraft["audio_tier"];
    readonly is_public: boolean;
    readonly artist_pool_opt_in: boolean;
    readonly burn_into_video: false;
  }) => Promise<{ readonly video_id: string }>;
  readonly onRequireTicketLink: () => void;
  readonly onPublishedComplete: () => void;
  readonly onClose: () => void;
}

export function ExportHookSheet({
  visible,
  draft,
  templates,
  locale,
  themeMode,
  enabledTiers,
  isPublicAccount,
  ticketClaims,
  isRecutting,
  onUpdateDraft,
  onRecutVibe,
  onPublishStageBuddy,
  onRequireTicketLink,
  onPublishedComplete,
  onClose
}: ExportHookSheetProps) {
  const copy = VIDEO_COPY[locale].exportSheet;
  const tokens = resolveThemeTokens(themeMode);
  const inks = resolveSemanticInks(themeMode, tokens);
  const borderWidth = resolveBorderWidth(themeMode);

  const [showVibePicker, setShowVibePicker] = useState(false);
  const [showPrivacyDropdown, setShowPrivacyDropdown] = useState(false);
  const [activeStep, setActiveStep] = useState<SequentialExportStep | null>(null);
  const [loopProgressPct, setLoopProgressPct] = useState(0);
  const [isPublishing, setIsPublishing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const player = useVideoPlayer(draft?.r2_mp4_url ?? "", (instance) => {
    instance.loop = true;
    instance.muted = draft?.is_muted ?? false;
    instance.timeUpdateEventInterval = 0.2;
  });

  useEffect(() => {
    if (!draft) {
      return;
    }
    player.muted = draft.is_muted;
    if (visible) {
      if (!draft.play_full_clip) {
        player.currentTime = draft.preview_3s_window.start_sec;
      }
      player.play();
    } else {
      player.pause();
    }
  }, [draft, player, visible]);

  useEffect(() => {
    if (!draft || !visible) {
      return;
    }
    const windowStart = draft.preview_3s_window.start_sec;
    const windowEnd = Math.max(windowStart + 0.5, draft.preview_3s_window.end_sec);
    const windowDuration = windowEnd - windowStart;

    const subscription = player.addListener("timeUpdate", ({ currentTime }) => {
      if (!draft.play_full_clip) {
        if (currentTime >= windowEnd || currentTime < windowStart) {
          player.currentTime = windowStart;
          setLoopProgressPct(0);
          return;
        }
        const pct = Math.min(
          100,
          Math.max(0, Math.round(((currentTime - windowStart) / windowDuration) * 100))
        );
        setLoopProgressPct(pct);
      } else {
        const total = Math.max(1, player.duration || 15);
        setLoopProgressPct(
          Math.min(100, Math.max(0, Math.round((currentTime / total) * 100)))
        );
      }
    });

    return () => {
      subscription.remove();
    };
  }, [draft, player, visible]);

  if (!draft) {
    return null;
  }

  const steps = buildSequentialExportSteps(draft.targets);
  const primaryStepRatio =
    activeStep?.ratioLabel ?? (steps.length > 0 ? steps[0].ratioLabel : "1/1");

  const handleCaptionChange = (nextText: string) => {
    const clamped = clampCaptionAndHashtags(
      nextText,
      draft.campaign_id,
      enabledTiers
    );
    onUpdateDraft({
      ...draft,
      caption: clamped.caption,
      hashtags: clamped.hashtags,
      burn_into_video: false,
      disclosure_locked: clamped.disclosure_locked
    });
  };

  const handlePublish = async () => {
    setValidationError(null);
    const check = validateExportBeforePublish(draft, ticketClaims);
    if (check.requiresTicketLink) {
      void triggerNotificationHaptic("warning");
      onRequireTicketLink();
      return;
    }
    if (!check.valid) {
      void triggerNotificationHaptic("error");
      const firstErr = check.errors[0];
      if (firstErr === "TIKTOK_PRIVACY_REQUIRED") {
        setValidationError(copy.errors.privacyRequired);
      } else if (firstErr === "TIKTOK_MUSIC_CONFIRMATION_REQUIRED") {
        setValidationError(copy.errors.musicConfirmRequired);
      } else if (firstErr === "TIKTOK_SELF_ONLY_COMMERCIAL_CONFLICT") {
        setValidationError(copy.errors.selfOnlyCommercialConflict);
      } else if (firstErr === "MAX_HASHTAGS_EXCEEDED") {
        setValidationError(copy.errors.maxHashtagsExceeded);
      } else {
        setValidationError(copy.errors.noDestinationSelected);
      }
      return;
    }

    setIsPublishing(true);
    try {
      await runSequentialExportStepper({
        state: draft,
        userSettings: { is_public_account: isPublicAccount },
        ticketClaims,
        enabledTiers,
        adapters: {
          publishToStageBuddy: onPublishStageBuddy,
          ensureLocalMediaFile: ensureLocalMp4File,
          copyCaptionToClipboard: copyTextToDeviceClipboard,
          openSystemShareSheet: async (localUri, meta) => {
            await shareLocalVideoSequentially(localUri, meta.dialogTitle);
          },
          onStepProgress: (step, phase) => {
            if (phase === "started") {
              setActiveStep(step);
            }
          },
          onToast: (messageKey) => {
            if (messageKey === "clipboardCopied") {
              setToastMessage(copy.clipboardCopiedToast);
            }
          }
        }
      });
      void triggerNotificationHaptic("success");
      setToastMessage(copy.publishDone);
      onPublishedComplete();
    } catch (err) {
      void triggerNotificationHaptic("error");
      const message =
        err instanceof Error ? err.message : copy.errors.noDestinationSelected;
      setValidationError(message);
    } finally {
      setIsPublishing(false);
      setActiveStep(null);
    }
  };

  const handleSharePublicTikTok = async () => {
    setValidationError(null);
    if (!draft.music_usage_confirmed) {
      void triggerNotificationHaptic("error");
      setValidationError(copy.errors.musicConfirmRequired);
      return;
    }
    const localUri = await ensureLocalMp4File(draft.r2_mp4_url, draft.job_id);
    await copyTextToDeviceClipboard(formatSidecarClipboardText(draft));
    setToastMessage(copy.clipboardCopiedToast);
    await shareLocalVideoSequentially(localUri, "TikTok");
  };

  const renderCheckRow = (
    label: string,
    checked: boolean,
    onToggle: () => void
  ) => (
    <Pressable
      onPress={() => {
        void triggerSelectionHaptic();
        onToggle();
      }}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      style={styles.checkRow}
    >
      <View
        style={[
          styles.checkboxBox,
          {
            backgroundColor: checked
              ? tokens.brand.orchidStart
              : tokens.bg.surface,
            borderColor: checked
              ? tokens.brand.orchidStart
              : tokens.border.input
          }
        ]}
      >
        {checked ? <CheckIcon color={inks.onBrandCta} size={13} /> : null}
      </View>
      <Text style={[styles.checkLabel, { color: tokens.text.primary }]}>
        {label}
      </Text>
    </Pressable>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={[styles.backdrop, { backgroundColor: inks.modalBackdrop }]}>
        <View
          style={[
            styles.sheetContainer,
            {
              backgroundColor: tokens.bg.surface,
              borderColor: tokens.border.hairline,
              borderWidth
            }
          ]}
        >
          <View
            style={[styles.grabHandle, { backgroundColor: tokens.border.input }]}
          />

          <View style={styles.headerRow}>
            <Text style={[styles.sheetTitle, { color: tokens.text.primary }]}>
              {copy.title}
            </Text>
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: tokens.bg.sunken }]}
            >
              <CloseXIcon color={tokens.text.primary} size={18} />
            </Pressable>
          </View>

          {toastMessage ? (
            <View
              style={[
                styles.toastBanner,
                { backgroundColor: tokens.status.positive }
              ]}
            >
              <Text style={[styles.toastText, { color: inks.onDarkSurface }]}>
                {toastMessage}
              </Text>
            </View>
          ) : null}

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollBody}
          >
            {/* ZONE 1: 132x234pt 3s Looping Hook Preview */}
            <View style={styles.zone1Wrap}>
              <Pressable
                onPress={() =>
                  onUpdateDraft({
                    ...draft,
                    play_full_clip: !draft.play_full_clip
                  })
                }
                style={[
                  styles.previewFrame,
                  { backgroundColor: tokens.brand.plum }
                ]}
              >
                <VideoView
                  player={player}
                  contentFit="cover"
                  nativeControls={false}
                  style={StyleSheet.absoluteFill}
                />

                <View
                  style={[
                    styles.loopBadge,
                    { backgroundColor: inks.darkWell }
                  ]}
                >
                  <Text style={[styles.loopBadgeText, { color: inks.onDarkSurface }]}>
                    {draft.play_full_clip ? copy.fullClipBadge : copy.hookLoopBadge}
                  </Text>
                </View>

                <Pressable
                  onPress={() =>
                    onUpdateDraft({ ...draft, is_muted: !draft.is_muted })
                  }
                  style={[styles.muteButton, { backgroundColor: inks.darkWell }]}
                >
                  <VolumeIcon
                    color={inks.onDarkSurface}
                    size={16}
                    muted={draft.is_muted}
                  />
                </Pressable>

                <View
                  style={[
                    styles.coralProgressTrack,
                    { backgroundColor: tokens.border.input }
                  ]}
                >
                  <View
                    style={[
                      styles.coralProgressFill,
                      {
                        backgroundColor: tokens.accent.coral,
                        width: `${loopProgressPct > 0 ? loopProgressPct : draft.play_full_clip ? 100 : 35}%`
                      }
                    ]}
                  />
                </View>
              </Pressable>

              <Pressable
                onPress={() =>
                  onUpdateDraft({
                    ...draft,
                    play_full_clip: !draft.play_full_clip
                  })
                }
              >
                <Text
                  style={[
                    styles.watchToggleText,
                    { color: tokens.brand.orchidText }
                  ]}
                >
                  {draft.play_full_clip ? copy.watchLoop : copy.watchFull}
                </Text>
              </Pressable>

              <Text style={[styles.aiDisclosure, { color: tokens.text.muted }]}>
                {copy.aiDisclosure}
              </Text>
            </View>

            {/* ZONE 2: Schimba Vibe / Re-Cut + Audio Tier Badge */}
            <View style={styles.zone2Row}>
              <Pressable
                onPress={() => {
                  void triggerImpactHaptic("light");
                  setShowVibePicker((v) => !v);
                }}
                disabled={isRecutting}
                style={[
                  styles.vibeButton,
                  { backgroundColor: tokens.brand.orchidSoft }
                ]}
              >
                <SparkleWandIcon color={tokens.brand.orchidText} size={16} />
                <Text
                  style={[
                    styles.vibeButtonText,
                    { color: tokens.brand.orchidText }
                  ]}
                >
                  {isRecutting ? copy.recutting : copy.changeVibe}
                </Text>
              </Pressable>

              <View
                style={[
                  styles.audioTierPill,
                  {
                    backgroundColor: tokens.bg.sunken,
                    borderColor: tokens.border.hairline,
                    borderWidth
                  }
                ]}
              >
                <Text
                  style={[styles.audioTierText, { color: tokens.text.primary }]}
                >
                  {copy.audioTierLabels[draft.audio_tier]}
                </Text>
              </View>
            </View>

            {isRecutting ? (
              <View style={styles.recutProgressRow}>
                {VIDEO_COPY[locale].templates.analyzingSteps.map((stepName, idx) => (
                  <View
                    key={stepName}
                    style={[
                      styles.recutStepChip,
                      { backgroundColor: tokens.brand.orchidSoft }
                    ]}
                  >
                    <Text
                      style={[
                        styles.recutStepText,
                        { color: tokens.brand.orchidText }
                      ]}
                    >
                      {`${idx + 1}/3 ${stepName}`}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            {showVibePicker ? (
              <View style={styles.vibePickerRow}>
                {templates.map((tpl) => {
                  const isCurrent = tpl.trend_id === draft.trend_id;
                  return (
                    <Pressable
                      key={tpl.id}
                      onPress={() => {
                        setShowVibePicker(false);
                        void onRecutVibe(tpl.trend_id);
                      }}
                      style={[
                        styles.vibeOptionPill,
                        {
                          backgroundColor: isCurrent
                            ? tokens.brand.orchidStart
                            : tokens.bg.sunken
                        }
                      ]}
                    >
                      <Text
                        style={[
                          styles.vibeOptionText,
                          {
                            color: isCurrent
                              ? inks.onBrandCta
                              : tokens.text.primary
                          }
                        ]}
                      >
                        {tpl.title_i18n[locale]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            {/* ZONE 3: Editable Sidecar Caption & Max-5 Hashtag Box */}
            <View
              style={[
                styles.sectionBox,
                {
                  backgroundColor: tokens.bg.sunken,
                  borderColor: tokens.border.hairline,
                  borderWidth
                }
              ]}
            >
              <View style={styles.captionHeaderRow}>
                <Text
                  style={[styles.sectionTitle, { color: tokens.text.primary }]}
                >
                  {copy.captionLabel}
                </Text>
                <Text
                  style={[
                    styles.hashtagCounter,
                    {
                      color:
                        draft.hashtags.length >= MAX_EXPORT_HASHTAGS
                          ? tokens.accent.coral
                          : tokens.text.secondary
                    }
                  ]}
                >
                  {`${draft.hashtags.length}/${MAX_EXPORT_HASHTAGS} ${copy.hashtagsCounter}`}
                </Text>
              </View>

              <TextInput
                value={draft.caption}
                onChangeText={handleCaptionChange}
                multiline
                style={[
                  styles.captionInput,
                  {
                    backgroundColor: tokens.bg.surface,
                    borderColor: tokens.border.input,
                    color: tokens.text.primary
                  }
                ]}
              />

              <Text style={[styles.helperMuted, { color: tokens.text.muted }]}>
                {copy.burnDisabledHint}
              </Text>

              {draft.disclosure_locked ? (
                <Text
                  style={[
                    styles.disclosureNotice,
                    { color: tokens.accent.coral }
                  ]}
                >
                  {copy.disclosureLockedNotice}
                </Text>
              ) : null}
            </View>

            {/* ZONE 4: Destinations + Unchecked WBT Artist Pool Opt-In */}
            <View
              style={[
                styles.sectionBox,
                {
                  backgroundColor: tokens.bg.surface,
                  borderColor: tokens.border.hairline,
                  borderWidth
                }
              ]}
            >
              <Text style={[styles.sectionTitle, { color: tokens.text.primary }]}>
                {copy.publishDestinations}
              </Text>

              {renderCheckRow(
                copy.feedStageBuddy,
                draft.targets.stagebuddy,
                () =>
                  onUpdateDraft({
                    ...draft,
                    targets: {
                      ...draft.targets,
                      stagebuddy: !draft.targets.stagebuddy
                    }
                  })
              )}

              {renderCheckRow(
                copy.artistPoolOptIn,
                draft.artist_pool_opt_in,
                () =>
                  onUpdateDraft({
                    ...draft,
                    artist_pool_opt_in: !draft.artist_pool_opt_in
                  })
              )}

              <View style={styles.platformChipsRow}>
                {renderCheckRow(copy.tiktokLabel, draft.targets.tiktok, () =>
                  onUpdateDraft({
                    ...draft,
                    targets: { ...draft.targets, tiktok: !draft.targets.tiktok }
                  })
                )}
                {renderCheckRow(copy.igLabel, draft.targets.instagram, () =>
                  onUpdateDraft({
                    ...draft,
                    targets: {
                      ...draft.targets,
                      instagram: !draft.targets.instagram
                    }
                  })
                )}
                {renderCheckRow(copy.fbLabel, draft.targets.facebook, () =>
                  onUpdateDraft({
                    ...draft,
                    targets: {
                      ...draft.targets,
                      facebook: !draft.targets.facebook
                    }
                  })
                )}
              </View>
            </View>

            {/* ZONE 5: Mandatory TikTok Privacy (NO default) + Unchecked Toggles + Music Confirm */}
            {draft.targets.tiktok ? (
              <View
                style={[
                  styles.sectionBox,
                  {
                    backgroundColor: tokens.bg.sunken,
                    borderColor: tokens.border.hairline,
                    borderWidth
                  }
                ]}
              >
                <View style={styles.captionHeaderRow}>
                  <Text
                    style={[styles.sectionTitle, { color: tokens.text.primary }]}
                  >
                    {copy.tiktokComplianceHeading}
                  </Text>
                  <Text
                    style={[
                      styles.creatorHandleTag,
                      { color: tokens.text.secondary }
                    ]}
                  >
                    {`${copy.tiktokCreatorPrefix} ${draft.creator_handle}`}
                  </Text>
                </View>

                <Text
                  style={[styles.fieldLabel, { color: tokens.text.secondary }]}
                >
                  {copy.privacyLabel}
                </Text>

                <Pressable
                  onPress={() => setShowPrivacyDropdown((open) => !open)}
                  style={[
                    styles.dropdownTrigger,
                    {
                      backgroundColor: tokens.bg.surface,
                      borderColor:
                        draft.privacy_level === null
                          ? tokens.accent.coral
                          : tokens.border.input
                    }
                  ]}
                >
                  <Text
                    style={[
                      styles.dropdownText,
                      {
                        color:
                          draft.privacy_level === null
                            ? tokens.text.muted
                            : tokens.text.primary
                      }
                    ]}
                  >
                    {draft.privacy_level === null
                      ? copy.privacyPlaceholder
                      : copy.privacyOptions[draft.privacy_level]}
                  </Text>
                </Pressable>

                {showPrivacyDropdown ? (
                  <View
                    style={[
                      styles.dropdownList,
                      {
                        backgroundColor: tokens.bg.surface,
                        borderColor: tokens.border.hairline,
                        borderWidth
                      }
                    ]}
                  >
                    {PRIVACY_LEVELS.map((level) => (
                      <Pressable
                        key={level}
                        onPress={() => {
                          setShowPrivacyDropdown(false);
                          onUpdateDraft({ ...draft, privacy_level: level });
                        }}
                        style={styles.dropdownItem}
                      >
                        <Text
                          style={[
                            styles.dropdownItemText,
                            { color: tokens.text.primary }
                          ]}
                        >
                          {copy.privacyOptions[level]}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}

                <View style={styles.toggleRow}>
                  <Text style={[styles.toggleLabel, { color: tokens.text.primary }]}>
                    {copy.allowComment}
                  </Text>
                  <Switch
                    value={draft.allow_comment}
                    onValueChange={(v) =>
                      onUpdateDraft({ ...draft, allow_comment: v })
                    }
                  />
                </View>

                <View style={styles.toggleRow}>
                  <Text style={[styles.toggleLabel, { color: tokens.text.primary }]}>
                    {copy.allowDuet}
                  </Text>
                  <Switch
                    value={draft.allow_duet}
                    onValueChange={(v) =>
                      onUpdateDraft({ ...draft, allow_duet: v })
                    }
                  />
                </View>

                <View style={styles.toggleRow}>
                  <Text style={[styles.toggleLabel, { color: tokens.text.primary }]}>
                    {copy.allowStitch}
                  </Text>
                  <Switch
                    value={draft.allow_stitch}
                    onValueChange={(v) =>
                      onUpdateDraft({ ...draft, allow_stitch: v })
                    }
                  />
                </View>

                <View style={styles.toggleRow}>
                  <Text style={[styles.toggleLabel, { color: tokens.text.primary }]}>
                    {copy.brandContentToggle}
                  </Text>
                  <Switch
                    value={draft.brand_content_toggle}
                    onValueChange={(v) =>
                      onUpdateDraft({ ...draft, brand_content_toggle: v })
                    }
                  />
                </View>

                <View style={styles.toggleRow}>
                  <Text style={[styles.toggleLabel, { color: tokens.text.primary }]}>
                    {copy.yourBrandToggle}
                  </Text>
                  <Switch
                    value={draft.your_brand_toggle}
                    onValueChange={(v) =>
                      onUpdateDraft({ ...draft, your_brand_toggle: v })
                    }
                  />
                </View>

                {renderCheckRow(
                  copy.musicUsageConfirmation,
                  draft.music_usage_confirmed,
                  () =>
                    onUpdateDraft({
                      ...draft,
                      music_usage_confirmed: !draft.music_usage_confirmed
                    })
                )}

                <Pressable
                  onPress={() => {
                    void handleSharePublicTikTok();
                  }}
                  style={[
                    styles.shareKitBtn,
                    { backgroundColor: tokens.brand.orchidSoft }
                  ]}
                >
                  <Text
                    style={[
                      styles.shareKitBtnText,
                      { color: tokens.brand.orchidText }
                    ]}
                  >
                    {copy.sharePubliclyTikTok}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {validationError ? (
              <Text
                style={[
                  styles.validationErrorText,
                  { color: tokens.status.negative }
                ]}
              >
                {validationError}
              </Text>
            ) : null}

            {/* ZONE 6: Sequential Stepper Indicator & 52pt Gradient CTA */}
            {steps.length > 0 ? (
              <View style={styles.stepperSummaryRow}>
                {steps.map((step) => (
                  <View
                    key={step.target}
                    style={[
                      styles.stepperBadge,
                      {
                        backgroundColor:
                          activeStep?.target === step.target
                            ? tokens.brand.orchidStart
                            : tokens.bg.sunken
                      }
                    ]}
                  >
                    <Text
                      style={[
                        styles.stepperBadgeText,
                        {
                          color:
                            activeStep?.target === step.target
                              ? inks.onBrandCta
                              : tokens.text.secondary
                        }
                      ]}
                    >
                      {`${step.ratioLabel} ${copy.stepLabels[step.target]}`}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            <Pressable
              onPress={() => {
                void handlePublish();
              }}
              disabled={isPublishing}
              accessibilityRole="button"
              style={styles.publishBtnWrap}
            >
              <LinearGradient
                colors={[tokens.brand.orchidStart, tokens.brand.orchidEnd]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.publishCta}
              >
                <Text style={[styles.publishCtaText, { color: inks.onBrandCta }]}>
                  {`${copy.publishStepPrefix} ${primaryStepRatio}`}
                </Text>
              </LinearGradient>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end"
  },
  sheetContainer: {
    height: "88%",
    borderTopLeftRadius: VIDEO_UI_GEOMETRY.exportSheetTopRadius,
    borderTopRightRadius: VIDEO_UI_GEOMETRY.exportSheetTopRadius,
    paddingTop: 10
  },
  grabHandle: {
    alignSelf: "center",
    width: 46,
    height: 4,
    borderRadius: 999,
    marginBottom: 10
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 10
  },
  sheetTitle: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: "700"
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center"
  },
  toastBanner: {
    marginHorizontal: 20,
    marginBottom: 8,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 12
  },
  toastText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
    textAlign: "center"
  },
  scrollBody: {
    paddingHorizontal: 20,
    paddingBottom: 32,
    gap: 14
  },
  zone1Wrap: {
    alignItems: "center",
    gap: 8
  },
  previewFrame: {
    width: VIDEO_UI_GEOMETRY.exportPreviewWidth,
    height: VIDEO_UI_GEOMETRY.exportPreviewHeight,
    borderRadius: 18,
    overflow: "hidden",
    position: "relative"
  },
  loopBadge: {
    position: "absolute",
    top: 8,
    left: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999
  },
  loopBadgeText: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "700",
    fontVariant: ["tabular-nums"]
  },
  muteButton: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center"
  },
  coralProgressTrack: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 2
  },
  coralProgressFill: {
    height: 2
  },
  watchToggleText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700"
  },
  aiDisclosure: {
    fontSize: 12,
    lineHeight: 16,
    textAlign: "center"
  },
  zone2Row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10
  },
  vibeButton: {
    flex: 1,
    height: 42,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8
  },
  vibeButtonText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700"
  },
  audioTierPill: {
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center"
  },
  audioTierText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700"
  },
  vibePickerRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  recutProgressRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6
  },
  recutStepChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999
  },
  recutStepText: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "700",
    fontVariant: ["tabular-nums"]
  },
  vibeOptionPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999
  },
  vibeOptionText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600"
  },
  sectionBox: {
    borderRadius: 18,
    padding: 14,
    gap: 10
  },
  captionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  sectionTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700"
  },
  hashtagCounter: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
    fontVariant: ["tabular-nums"]
  },
  captionInput: {
    minHeight: 72,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    fontSize: 14,
    lineHeight: 20,
    textAlignVertical: "top"
  },
  helperMuted: {
    fontSize: 12,
    lineHeight: 16
  },
  disclosureNotice: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700"
  },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 32
  },
  checkboxBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center"
  },
  checkLabel: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "500"
  },
  platformChipsRow: {
    gap: 4
  },
  creatorHandleTag: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600"
  },
  fieldLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600"
  },
  dropdownTrigger: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    justifyContent: "center"
  },
  dropdownText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "500"
  },
  dropdownList: {
    borderRadius: 12,
    overflow: "hidden"
  },
  dropdownItem: {
    paddingHorizontal: 14,
    paddingVertical: 11
  },
  dropdownItemText: {
    fontSize: 14,
    lineHeight: 20
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 36
  },
  toggleLabel: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18
  },
  shareKitBtn: {
    height: 42,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center"
  },
  shareKitBtnText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700"
  },
  validationErrorText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700"
  },
  stepperSummaryRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6
  },
  stepperBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999
  },
  stepperBadgeText: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "700",
    fontVariant: ["tabular-nums"]
  },
  publishBtnWrap: {
    marginTop: 2
  },
  publishCta: {
    height: VIDEO_UI_GEOMETRY.exportCtaHeight,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center"
  },
  publishCtaText: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "700",
    fontVariant: ["tabular-nums"]
  }
});
