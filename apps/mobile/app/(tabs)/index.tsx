import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AcasaHeader } from "../../src/features/video/AcasaHeader";
import {
  CaptureCameraModal,
  type CapturedRecordingPayload
} from "../../src/features/video/CaptureCameraModal";
import type {
  AcasaSegment,
  CaptureDraft,
  TemplateCategoryFilter
} from "../../src/features/video/contracts";
import { ExportHookSheet } from "../../src/features/video/ExportHookSheet";
import {
  copyTextToDeviceClipboard,
  ensureLocalMp4File,
  pickVideoFromLibrary,
  shareLocalVideoSequentially,
  triggerNotificationHaptic
} from "../../src/features/video/expoAdapters";
import { FeedScreen } from "../../src/features/video/FeedScreen";
import { VIDEO_COPY } from "../../src/features/video/i18n";
import {
  buildViewMilestoneNotification,
  type SandboxFeedVideo,
  type SandboxVideoTemplate,
  VideoSandboxStore
} from "../../src/features/video/sandboxApi";
import {
  JitTicketSheetModal,
  useAcasaAppState
} from "../../src/features/video/S7Bridge";
import { TemplatesScreen } from "../../src/features/video/TemplatesScreen";
import { resolveThemeTokens } from "../../src/features/video/themeAdapter";
import {
  createInitialExportState,
  evaluatePreFlightFrames,
  type ExportSheetDraft,
  filterTemplatesByCategory,
  resolveEffectiveCampaignId
} from "../../src/features/video/videoPipeline";

export default function AcasaScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{
    segment?: string;
    mode?: string;
    template_id?: string;
    campaign_id?: string;
  }>();

  const appState = useAcasaAppState();
  const tokens = resolveThemeTokens(appState.themeMode);
  const storeRef = useRef(new VideoSandboxStore());

  const [activeSegment, setActiveSegment] = useState<AcasaSegment>(
    params.segment === "create" || params.mode === "create" || params.template_id
      ? "create"
      : "feed"
  );
  const [feedVideos, setFeedVideos] = useState<readonly SandboxFeedVideo[]>([]);
  const [allTemplates, setAllTemplates] = useState<readonly SandboxVideoTemplate[]>([]);
  const [activeCategory, setActiveCategory] =
    useState<TemplateCategoryFilter>("toate");
  const [lockedTemplateId, setLockedTemplateId] = useState<string | null>(
    typeof params.template_id === "string" ? params.template_id : null
  );
  const [drafts, setDrafts] = useState<readonly CaptureDraft[]>([]);
  const [captureTemplate, setCaptureTemplate] =
    useState<SandboxVideoTemplate | null>(null);
  const [processingStepIndex, setProcessingStepIndex] = useState<number | null>(
    null
  );
  const [errorModal, setErrorModal] = useState<{
    readonly visible: boolean;
    readonly kind: "BLACK_POCKET" | "BLURRY" | "BLOCKED_SAFETY" | null;
    readonly retryTemplate: SandboxVideoTemplate | null;
  }>({ visible: false, kind: null, retryTemplate: null });

  const [exportDraft, setExportDraft] = useState<ExportSheetDraft | null>(null);
  const [isExportVisible, setIsExportVisible] = useState(false);
  const [isRecutting, setIsRecutting] = useState(false);
  const [isJitTicketVisible, setIsJitTicketVisible] = useState(false);

  const effectiveCampaignId = useMemo(
    () => resolveEffectiveCampaignId(params.campaign_id, appState.enabledTiers),
    [params.campaign_id, appState.enabledTiers]
  );

  const loadInitialData = useCallback(async () => {
    const [feedRes, tplRes] = await Promise.all([
      storeRef.current.fetchFeed(null, 15),
      storeRef.current.fetchTemplates("toate")
    ]);
    setFeedVideos(feedRes.items);
    setAllTemplates(tplRes.items);
  }, []);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    if (typeof params.template_id === "string" && params.template_id.length > 0) {
      setLockedTemplateId(params.template_id);
      setActiveSegment("create");
    } else if (params.segment === "create" || params.mode === "create") {
      setActiveSegment("create");
    }
  }, [params.mode, params.segment, params.template_id]);

  const filteredTemplates = useMemo(
    () => filterTemplatesByCategory(allTemplates, activeCategory),
    [allTemplates, activeCategory]
  );

  const handleToggleLike = useCallback(async (video: SandboxFeedVideo) => {
    const action = video.viewer_liked ? "unlike" : "like";
    const updated = await storeRef.current.engageVideo(
      video.id,
      { action },
      appState.creatorHandle
    );
    setFeedVideos((prev) =>
      prev.map((item) =>
        item.id === video.id
          ? {
              ...item,
              likes_count: updated.likes_count,
              viewer_liked: updated.viewer_liked
            }
          : item
      )
    );
  }, [appState.creatorHandle]);

  const handleToggleSave = useCallback(async (video: SandboxFeedVideo) => {
    const action = video.viewer_saved ? "unsave" : "save";
    const updated = await storeRef.current.engageVideo(
      video.id,
      { action },
      appState.creatorHandle
    );
    setFeedVideos((prev) =>
      prev.map((item) =>
        item.id === video.id
          ? {
              ...item,
              saves_count: updated.saves_count,
              viewer_saved: updated.viewer_saved
            }
          : item
      )
    );
  }, [appState.creatorHandle]);

  const handleToggleFollow = useCallback(async (video: SandboxFeedVideo) => {
    const action = video.viewer_following ? "unfollow" : "follow";
    const res = await storeRef.current.toggleFollowUser(video.user_id, action);
    setFeedVideos((prev) =>
      prev.map((item) =>
        item.user_id === video.user_id
          ? { ...item, viewer_following: res.following }
          : item
      )
    );
  }, []);

  const handleSubmitComment = useCallback(
    async (video: SandboxFeedVideo, text: string) => {
      const updated = await storeRef.current.engageVideo(
        video.id,
        { action: "comment", comment_text: text },
        appState.creatorHandle
      );
      setFeedVideos((prev) =>
        prev.map((item) =>
          item.id === video.id
            ? { ...item, comments_count: updated.comments_count }
            : item
        )
      );
    },
    [appState.creatorHandle]
  );

  const handleShareVideo = useCallback(
    async (video: SandboxFeedVideo) => {
      const updated = await storeRef.current.engageVideo(
        video.id,
        { action: "share" },
        appState.creatorHandle
      );
      setFeedVideos((prev) =>
        prev.map((item) =>
          item.id === video.id
            ? { ...item, shares_count: updated.shares_count }
            : item
        )
      );

      const milestone = buildViewMilestoneNotification(video, appState.userId);
      if (milestone.triggered && milestone.notification) {
        appState.addNotification(milestone.notification);
      }

      const localUri = await ensureLocalMp4File(video.r2_mp4_url, video.id);
      await copyTextToDeviceClipboard(
        `${video.caption} ${video.hashtags.join(" ")}`.trim()
      );
      await shareLocalVideoSequentially(
        localUri,
        VIDEO_COPY[appState.locale].feed.share
      );
    },
    [appState]
  );

  const handleUseTemplateFromFeed = useCallback((video: SandboxFeedVideo) => {
    if (video.template_id) {
      setLockedTemplateId(video.template_id);
      setActiveCategory("toate");
      setActiveSegment("create");
    }
  }, []);

  const processClipThroughPipeline = useCallback(
    async (paramsInput: {
      readonly localUri: string;
      readonly fileSizeBytes: number;
      readonly lumaSamples: readonly number[];
      readonly sharpnessVar: number;
      readonly template: SandboxVideoTemplate;
      readonly uplinkMbps?: number;
    }) => {
      const preflight = evaluatePreFlightFrames(
        paramsInput.lumaSamples,
        paramsInput.sharpnessVar
      );
      if (!preflight.ok) {
        void triggerNotificationHaptic("error");
        setErrorModal({
          visible: true,
          kind: preflight.reason,
          retryTemplate: paramsInput.template
        });
        return;
      }

      setProcessingStepIndex(0);
      const uploadRes = await storeRef.current.uploadRawVideoTus({
        localUri: paramsInput.localUri,
        fileSizeBytes: paramsInput.fileSizeBytes,
        uplinkMbps: paramsInput.uplinkMbps ?? 12
      });

      if (uploadRes.queued_as_draft) {
        setProcessingStepIndex(null);
        void triggerNotificationHaptic("warning");
        const nextDraft: CaptureDraft = {
          id: `draft-${Date.now()}`,
          local_uri: paramsInput.localUri,
          template_id: paramsInput.template.id,
          trend_id: paramsInput.template.trend_id,
          campaign_id: effectiveCampaignId,
          luma_samples: paramsInput.lumaSamples,
          sharpness_var: paramsInput.sharpnessVar,
          created_at: new Date().toISOString(),
          reason: "WEAK_SIGNAL"
        };
        setDrafts((prev) => [nextDraft, ...prev]);
        return;
      }

      setProcessingStepIndex(1);
      const editRes = await storeRef.current.requestEditVideo({
        raw_storage_path: uploadRes.raw_storage_path,
        template_id: paramsInput.template.id,
        trend_id: paramsInput.template.trend_id,
        campaign_id: effectiveCampaignId,
        audio_tier:
          effectiveCampaignId !== null ? "TIER_A_BRAND_AD" : "TIER_A_GLOBAL",
        luma_samples: paramsInput.lumaSamples,
        sharpness_var: paramsInput.sharpnessVar,
        mic_clip_ratio: 0.12,
        mock_safety_flag: false
      });

      setProcessingStepIndex(2);
      setProcessingStepIndex(null);

      if (editRes.status === "RETAKE_REQUIRED") {
        void triggerNotificationHaptic("error");
        setErrorModal({
          visible: true,
          kind: "BLURRY",
          retryTemplate: paramsInput.template
        });
        return;
      }

      if (editRes.status === "BLOCKED_SAFETY" || editRes.pr_safety_flag) {
        void triggerNotificationHaptic("error");
        setErrorModal({
          visible: true,
          kind: "BLOCKED_SAFETY",
          retryTemplate: null
        });
        return;
      }

      const initialExport = createInitialExportState({
        job_id: editRes.job_id,
        raw_storage_path: uploadRes.raw_storage_path,
        template_id: paramsInput.template.id,
        trend_id: paramsInput.template.trend_id,
        campaign_id: effectiveCampaignId,
        enabledTiers: appState.enabledTiers,
        r2_mp4_url: editRes.r2_mp4_url,
        preview_3s_window: editRes.preview_3s_window,
        audio_tier: editRes.audio_tier,
        creator_handle: appState.creatorHandle,
        initial_caption: editRes.sidecar_json.caption,
        initial_hashtags: editRes.sidecar_json.hashtags
      });

      void triggerNotificationHaptic("success");
      setExportDraft(initialExport);
      setIsExportVisible(true);
    },
    [appState.creatorHandle, appState.enabledTiers, effectiveCampaignId]
  );

  const handleUploadFromLibrary = useCallback(
    async (template: SandboxVideoTemplate) => {
      const picked = await pickVideoFromLibrary();
      if (!picked) {
        return;
      }
      await processClipThroughPipeline({
        localUri: picked.uri,
        fileSizeBytes: picked.fileSizeBytes,
        lumaSamples: [70, 82, 90],
        sharpnessVar: 120,
        template
      });
    },
    [processClipThroughPipeline]
  );

  const handleRecordingComplete = useCallback(
    async (payload: CapturedRecordingPayload) => {
      const targetTemplate = captureTemplate ?? allTemplates[0];
      setCaptureTemplate(null);
      if (!targetTemplate) {
        return;
      }
      await processClipThroughPipeline({
        localUri: payload.uri,
        fileSizeBytes: payload.fileSizeBytes,
        lumaSamples: payload.lumaSamples,
        sharpnessVar: payload.sharpnessVar,
        template: targetTemplate
      });
    },
    [allTemplates, captureTemplate, processClipThroughPipeline]
  );

  const handleRetryDraft = useCallback(
    async (draft: CaptureDraft) => {
      const targetTemplate =
        allTemplates.find((t) => t.id === draft.template_id) ?? allTemplates[0];
      if (!targetTemplate) {
        return;
      }
      setDrafts((prev) => prev.filter((item) => item.id !== draft.id));
      await processClipThroughPipeline({
        localUri: draft.local_uri,
        fileSizeBytes: 8_000_000,
        lumaSamples: draft.luma_samples,
        sharpnessVar: draft.sharpness_var,
        template: targetTemplate,
        uplinkMbps: 14
      });
    },
    [allTemplates, processClipThroughPipeline]
  );

  const handleRecutVibe = useCallback(
    async (targetTrendId: string) => {
      if (!exportDraft) {
        return;
      }
      setIsRecutting(true);
      try {
        const recutRes = await storeRef.current.requestRecutVibe({
          raw_storage_path: exportDraft.raw_storage_path,
          target_trend_id: targetTrendId,
          campaign_id: effectiveCampaignId
        });
        const matchedTpl =
          allTemplates.find((t) => t.trend_id === targetTrendId) ?? null;

        setExportDraft((prev) =>
          prev
            ? {
                ...prev,
                job_id: recutRes.job_id,
                template_id: matchedTpl?.id ?? prev.template_id,
                trend_id: targetTrendId,
                r2_mp4_url: recutRes.r2_mp4_url,
                preview_3s_window: recutRes.preview_3s_window,
                audio_tier: recutRes.audio_tier,
                caption: recutRes.sidecar_json.caption,
                hashtags: recutRes.sidecar_json.hashtags,
                burn_into_video: false,
                disclosure_locked: recutRes.sidecar_json.disclosure_locked
              }
            : null
        );
      } finally {
        setIsRecutting(false);
      }
    },
    [allTemplates, effectiveCampaignId, exportDraft]
  );

  const handlePublishStageBuddy = useCallback(
    async (payload: {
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
    }) => {
      const published = await storeRef.current.publishEditedClipToFeed({
        ...payload,
        author_handle: appState.creatorHandle
      });
      setFeedVideos((prev) => [published.item, ...prev]);
      return { video_id: published.video_id };
    },
    [appState.creatorHandle]
  );

  const topHeaderOffset = insets.top + 60;

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor:
            activeSegment === "feed"
              ? tokens.bg.feedCanvasStart
              : tokens.bg.canvas
        }
      ]}
    >
      {activeSegment === "feed" ? (
        <View style={styles.feedWrap}>
          <FeedScreen
            videos={feedVideos}
            locale={appState.locale}
            themeMode={appState.themeMode}
            enabledTiers={appState.enabledTiers}
            bottomInset={insets.bottom}
            topHeaderOffset={topHeaderOffset}
            isActiveSegment={activeSegment === "feed"}
            getCommentsForVideo={(id) => storeRef.current.getComments(id)}
            onToggleLike={(v) => {
              void handleToggleLike(v);
            }}
            onToggleSave={(v) => {
              void handleToggleSave(v);
            }}
            onToggleFollow={(v) => {
              void handleToggleFollow(v);
            }}
            onSubmitComment={(v, text) => {
              void handleSubmitComment(v, text);
            }}
            onShareVideo={(v) => {
              void handleShareVideo(v);
            }}
            onUseTemplate={handleUseTemplateFromFeed}
            onRetryLoad={() => {
              void loadInitialData();
            }}
          />
          <View style={[styles.floatingFeedHeader, { paddingTop: insets.top }]}>
            <AcasaHeader
              activeSegment={activeSegment}
              locale={appState.locale}
              themeMode={appState.themeMode}
              unreadNotifications={appState.unreadNotifications}
              onSelectSegment={setActiveSegment}
              onPressSettings={() => router.push("/settings")}
              onPressNotifications={() => router.push("/notifications")}
            />
          </View>
        </View>
      ) : (
        <View style={[styles.createWrap, { paddingTop: insets.top }]}>
          <AcasaHeader
            activeSegment={activeSegment}
            locale={appState.locale}
            themeMode={appState.themeMode}
            unreadNotifications={appState.unreadNotifications}
            onSelectSegment={setActiveSegment}
            onPressSettings={() => router.push("/settings")}
            onPressNotifications={() => router.push("/notifications")}
          />
          <TemplatesScreen
            templates={filteredTemplates}
            activeCategory={activeCategory}
            lockedTemplateId={lockedTemplateId}
            drafts={drafts}
            locale={appState.locale}
            themeMode={appState.themeMode}
            enabledTiers={appState.enabledTiers}
            bottomInset={insets.bottom}
            isActiveSegment={activeSegment === "create"}
            processingStepIndex={processingStepIndex}
            errorModal={errorModal}
            onSelectCategory={setActiveCategory}
            onClearLockedTemplate={() => setLockedTemplateId(null)}
            onPressGenerateClip={(tpl) => setCaptureTemplate(tpl)}
            onPressUploadClip={(tpl) => {
              void handleUploadFromLibrary(tpl);
            }}
            onRetryDraft={(draft) => {
              void handleRetryDraft(draft);
            }}
            onCloseErrorModal={() =>
              setErrorModal({ visible: false, kind: null, retryTemplate: null })
            }
            onRetakeAfterError={() => {
              const target = errorModal.retryTemplate;
              setErrorModal({ visible: false, kind: null, retryTemplate: null });
              if (target) {
                setCaptureTemplate(target);
              }
            }}
          />
        </View>
      )}

      <CaptureCameraModal
        visible={captureTemplate !== null}
        template={captureTemplate}
        locale={appState.locale}
        themeMode={appState.themeMode}
        onClose={() => setCaptureTemplate(null)}
        onRecordingComplete={(payload) => {
          void handleRecordingComplete(payload);
        }}
      />

      <ExportHookSheet
        visible={isExportVisible && !appState.isJitSheetVisible}
        draft={exportDraft}
        templates={allTemplates}
        locale={appState.locale}
        themeMode={appState.themeMode}
        enabledTiers={appState.enabledTiers}
        isPublicAccount={appState.isPublicAccount}
        ticketClaims={appState.ticketClaims}
        isRecutting={isRecutting}
        onUpdateDraft={setExportDraft}
        onRecutVibe={handleRecutVibe}
        onPublishStageBuddy={handlePublishStageBuddy}
        onRequireTicketLink={() => {
          if (appState.hasS7Provider) {
            appState.openJitTicketSheet(VIDEO_COPY[appState.locale].exportSheet.title);
          } else {
            setIsJitTicketVisible(true);
          }
        }}
        onPublishedComplete={() => {
          setIsExportVisible(false);
          setActiveSegment("feed");
        }}
        onClose={() => setIsExportVisible(false)}
      />

      {!appState.hasS7Provider ? (
        <JitTicketSheetModal
          visible={isJitTicketVisible}
          locale={appState.locale}
          themeMode={appState.themeMode}
          onClose={() => setIsJitTicketVisible(false)}
          onVerify={appState.linkTicketWithCode}
          onLinkedSuccess={() => {
            setIsJitTicketVisible(false);
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1
  },
  feedWrap: {
    flex: 1,
    position: "relative"
  },
  floatingFeedHeader: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10
  },
  createWrap: {
    flex: 1
  }
});
