export type AudioTier = "TIER_A_GLOBAL" | "TIER_A_BRAND_AD" | "TIER_B_ORGANIC";
export type VideoStatus =
  | "PROCESSING"
  | "READY"
  | "RETAKE_REQUIRED"
  | "BLOCKED_SAFETY"
  | "ARCHIVED";

export interface SandboxFeedVideo {
  readonly id: string;
  readonly user_id: string;
  readonly author_handle: string;
  readonly author_initials: string;
  readonly author_avatar_color: string;
  readonly template_id: string | null;
  readonly trend_id: string;
  readonly r2_mp4_url: string;
  readonly caption: string;
  readonly hashtags: readonly string[];
  readonly audio_label: string;
  readonly audio_tier: AudioTier;
  readonly likes_count: number;
  readonly comments_count: number;
  readonly saves_count: number;
  readonly shares_count: number;
  readonly views_count: number;
  readonly viewer_liked: boolean;
  readonly viewer_saved: boolean;
  readonly viewer_following: boolean;
  readonly is_public: boolean;
  readonly artist_pool_opt_in: boolean;
  readonly usability_score: number;
  readonly pr_safety_flag: boolean;
  readonly swipe_status: "PENDING" | "APPROVED_ARTIST_QUEUE" | "RECUT_REQUESTED" | "ARCHIVED";
  readonly created_at: string;
}

export interface SandboxVideoTemplate {
  readonly id: string;
  readonly trend_id: string;
  readonly trend_rank: number;
  readonly category: "prietenie" | "dans" | "mancare" | "noapte" | "general";
  readonly title_i18n: { readonly ro: string; readonly en: string };
  readonly target_age_range: string;
  readonly theme_i18n: { readonly ro: string; readonly en: string };
  readonly duration_sec: number;
  readonly preview_video_url: string;
  readonly preview_poster_url: string;
  readonly preview_card_theme: "plum" | "navy";
  readonly usage_count: number;
  readonly recipe_yaml: Record<string, unknown>;
  readonly is_active: boolean;
  readonly updated_at: string;
}

export interface SandboxComment {
  readonly id: string;
  readonly video_id: string;
  readonly user_id: string;
  readonly author_handle: string;
  readonly author_initials: string;
  readonly body: string;
  readonly created_at: string;
}

export interface SandboxEditResponse {
  readonly job_id: string;
  readonly status: VideoStatus;
  readonly r2_mp4_url: string;
  readonly preview_3s_window: { readonly start_sec: number; readonly end_sec: number };
  readonly usability_score: number;
  readonly pr_safety_flag: boolean;
  readonly audio_tier: AudioTier;
  readonly sidecar_json: {
    readonly caption: string;
    readonly hashtags: readonly string[];
    readonly burn_into_video: false;
    readonly disclosure_locked: boolean;
  };
  readonly render_plan: {
    readonly real_footage_ratio: number;
    readonly broll_ratio: number;
    readonly safe_box: "823x960";
    readonly lufs_target: number;
    readonly cuts: readonly {
      readonly start_sec: number;
      readonly end_sec: number;
      readonly source: "user" | "broll";
      readonly beat_offset_ms: number;
    }[];
  };
  readonly latency_ms: number;
}

export interface SandboxUploadResult {
  readonly uploaded: boolean;
  readonly queued_as_draft: boolean;
  readonly raw_storage_path: string;
  readonly chunk_size_bytes: number;
  readonly chunks_sent: number;
}

export interface SandboxRuntimeConfig {
  readonly supabaseFunctionsBaseUrl?: string;
  readonly aiWorkerBaseUrl?: string;
  readonly authBearerToken?: string;
}

const TUS_CHUNK_SIZE_BYTES = 6 * 1024 * 1024;
const HASH_CHAR = String.fromCharCode(35);

function avatarTokenColor(code: string): string {
  return `${HASH_CHAR}${code}`;
}

export function createSeedTemplates(): readonly SandboxVideoTemplate[] {
  return [
    {
      id: "tpl-squad-festival",
      trend_id: "trend-squad-01",
      trend_rank: 1,
      category: "prietenie",
      title_i18n: { ro: "Squad la festival", en: "Festival Squad" },
      target_age_range: "20–34 ani",
      theme_i18n: {
        ro: "Prietenie, distracție în festival",
        en: "Friendship and festival energy"
      },
      duration_sec: 15,
      preview_video_url: "https://cdn.stagebuddy.ro/templates/trend-squad-01-preview.mp4",
      preview_poster_url: "https://cdn.stagebuddy.ro/templates/trend-squad-01-poster.webp",
      preview_card_theme: "plum",
      usage_count: 12400,
      recipe_yaml: {
        trend_id: "trend-squad-01",
        bpm_range: "124-130",
        broll_ratio: 0.25,
        burn_into_video: false
      },
      is_active: true,
      updated_at: "2026-12-12T10:00:00Z"
    },
    {
      id: "tpl-dans-refren",
      trend_id: "trend-dans-02",
      trend_rank: 2,
      category: "dans",
      title_i18n: { ro: "Dans pe refren", en: "Chorus Drop Dance" },
      target_age_range: "16–25 ani",
      theme_i18n: {
        ro: "Dans, muzică live, bună dispoziție",
        en: "Dance, live music, upbeat mood"
      },
      duration_sec: 20,
      preview_video_url: "https://cdn.stagebuddy.ro/templates/trend-dans-02-preview.mp4",
      preview_poster_url: "https://cdn.stagebuddy.ro/templates/trend-dans-02-poster.webp",
      preview_card_theme: "navy",
      usage_count: 8900,
      recipe_yaml: {
        trend_id: "trend-dans-02",
        bpm_range: "132-140",
        broll_ratio: 0.28,
        burn_into_video: false
      },
      is_active: true,
      updated_at: "2026-12-12T10:00:00Z"
    },
    {
      id: "tpl-gustari-apus",
      trend_id: "trend-mancare-03",
      trend_rank: 3,
      category: "mancare",
      title_i18n: { ro: "Gustări la apus", en: "Sunset Street Food" },
      target_age_range: "18–30 ani",
      theme_i18n: {
        ro: "Mâncare, vibe de seară la Costinești",
        en: "Street food and coastal sunset"
      },
      duration_sec: 12,
      preview_video_url: "https://cdn.stagebuddy.ro/templates/trend-mancare-03-preview.mp4",
      preview_poster_url: "https://cdn.stagebuddy.ro/templates/trend-mancare-03-poster.webp",
      preview_card_theme: "plum",
      usage_count: 5400,
      recipe_yaml: {
        trend_id: "trend-mancare-03",
        bpm_range: "110-118",
        broll_ratio: 0.2,
        burn_into_video: false
      },
      is_active: true,
      updated_at: "2026-12-12T10:00:00Z"
    },
    {
      id: "tpl-mainstage-noapte",
      trend_id: "trend-noapte-04",
      trend_rank: 4,
      category: "noapte",
      title_i18n: { ro: "Noaptea la Main Stage", en: "Main Stage Night" },
      target_age_range: "18–35 ani",
      theme_i18n: {
        ro: "Noapte, lasere, drop pe beat",
        en: "Night lasers and crowd drop"
      },
      duration_sec: 18,
      preview_video_url: "https://cdn.stagebuddy.ro/templates/trend-noapte-04-preview.mp4",
      preview_poster_url: "https://cdn.stagebuddy.ro/templates/trend-noapte-04-poster.webp",
      preview_card_theme: "navy",
      usage_count: 6700,
      recipe_yaml: {
        trend_id: "trend-noapte-04",
        bpm_range: "138-145",
        broll_ratio: 0.28,
        burn_into_video: false
      },
      is_active: true,
      updated_at: "2026-12-12T10:00:00Z"
    }
  ];
}

export function createSeedFeedVideos(): readonly SandboxFeedVideo[] {
  return [
    {
      id: "vid-ioana-01",
      user_id: "usr-ioana",
      author_handle: "@ioana.dance",
      author_initials: "IO",
      author_avatar_color: avatarTokenColor("C22DA6"),
      template_id: "tpl-squad-festival",
      trend_id: "trend-squad-01",
      r2_mp4_url: "https://cdn.stagebuddy.ro/edited/demo-ioana-squad.mp4",
      caption: "Squad-ul complet la festival! Cine vine data viitoare?",
      hashtags: ["#festival", "#squad"],
      audio_label: "Sunet original · Albert NBN",
      audio_tier: "TIER_A_GLOBAL",
      likes_count: 12400,
      comments_count: 342,
      saves_count: 1200,
      shares_count: 418,
      views_count: 45200,
      viewer_liked: false,
      viewer_saved: false,
      viewer_following: false,
      is_public: true,
      artist_pool_opt_in: true,
      usability_score: 91,
      pr_safety_flag: false,
      swipe_status: "PENDING",
      created_at: "2026-12-12T10:30:00Z"
    },
    {
      id: "vid-vlad-02",
      user_id: "usr-vlad",
      author_handle: "@vlad.vlogs",
      author_initials: "VL",
      author_avatar_color: avatarTokenColor("9428AA"),
      template_id: "tpl-dans-refren",
      trend_id: "trend-dans-02",
      r2_mp4_url: "https://cdn.stagebuddy.ro/edited/demo-vlad-dans.mp4",
      caption: "Drop-ul de la Main Stage a rupt Costineștiul!",
      hashtags: ["#dans", "#stagebuddy", "#costinesti"],
      audio_label: "Sunet original · Alex Velea",
      audio_tier: "TIER_A_GLOBAL",
      likes_count: 9800,
      comments_count: 215,
      saves_count: 890,
      shares_count: 304,
      views_count: 28900,
      viewer_liked: false,
      viewer_saved: false,
      viewer_following: false,
      is_public: true,
      artist_pool_opt_in: true,
      usability_score: 86,
      pr_safety_flag: false,
      swipe_status: "PENDING",
      created_at: "2026-12-12T10:45:00Z"
    },
    {
      id: "vid-ana-03",
      user_id: "usr-ana",
      author_handle: "@ana.vibes",
      author_initials: "AN",
      author_avatar_color: avatarTokenColor("4A2552"),
      template_id: "tpl-mainstage-noapte",
      trend_id: "trend-noapte-04",
      r2_mp4_url: "https://cdn.stagebuddy.ro/edited/demo-ana-noapte.mp4",
      caption: "Lumini, bas și energie până dimineața!",
      hashtags: ["#noapte", "#beachplease"],
      audio_label: "Mic Live · Stage 2",
      audio_tier: "TIER_B_ORGANIC",
      likes_count: 6150,
      comments_count: 118,
      saves_count: 540,
      shares_count: 162,
      views_count: 14100,
      viewer_liked: false,
      viewer_saved: false,
      viewer_following: false,
      is_public: true,
      artist_pool_opt_in: false,
      usability_score: 82,
      pr_safety_flag: false,
      swipe_status: "PENDING",
      created_at: "2026-12-12T11:00:00Z"
    }
  ];
}

export class VideoSandboxStore {
  private feedVideos: SandboxFeedVideo[] = [...createSeedFeedVideos()];
  private readonly templates: readonly SandboxVideoTemplate[] = createSeedTemplates();
  private readonly commentsByVideo = new Map<string, SandboxComment[]>([
    [
      "vid-ioana-01",
      [
        {
          id: "cmt-1",
          video_id: "vid-ioana-01",
          user_id: "usr-vlad",
          author_handle: "@vlad.vlogs",
          author_initials: "VL",
          body: "Trecerea pe beat la 0:03 a ieșit genial!",
          created_at: "2026-12-12T10:35:00Z"
        },
        {
          id: "cmt-2",
          video_id: "vid-ioana-01",
          user_id: "usr-ana",
          author_handle: "@ana.vibes",
          author_initials: "AN",
          body: "Folosesc și eu template-ul diseară la Main Stage.",
          created_at: "2026-12-12T10:38:00Z"
        }
      ]
    ]
  ]);
  private jobCounter = 100;
  private readonly config: SandboxRuntimeConfig;

  constructor(config: SandboxRuntimeConfig = {}) {
    this.config = config;
  }

  async fetchFeed(
    cursor: string | null = null,
    limit = 10
  ): Promise<{ readonly items: readonly SandboxFeedVideo[]; readonly next_cursor: string | null }> {
    if (this.config.supabaseFunctionsBaseUrl) {
      const qs = new URLSearchParams({ limit: String(limit) });
      if (cursor) {
        qs.set("cursor", cursor);
      }
      try {
        const res = await fetch(`${this.config.supabaseFunctionsBaseUrl}/feed?${qs.toString()}`, {
          headers: this.authHeaders()
        });
        if (res.ok) {
          return (await res.json()) as {
            items: SandboxFeedVideo[];
            next_cursor: string | null;
          };
        }
      } catch {
        // Fallback to cached sandbox items when network is degraded
      }
    }
    const startIdx = cursor ? Number.parseInt(cursor, 10) || 0 : 0;
    const slice = this.feedVideos.slice(startIdx, startIdx + limit);
    const nextCursor = startIdx + limit < this.feedVideos.length ? String(startIdx + limit) : null;
    return { items: slice, next_cursor: nextCursor };
  }

  async fetchTemplates(
    category: "toate" | "prietenie" | "dans" | "mancare" | "noapte" = "toate"
  ): Promise<{ readonly items: readonly SandboxVideoTemplate[]; readonly playbook_version: string }> {
    if (this.config.supabaseFunctionsBaseUrl) {
      try {
        const res = await fetch(
          `${this.config.supabaseFunctionsBaseUrl}/templates?category=${encodeURIComponent(category)}`,
          { headers: this.authHeaders() }
        );
        if (res.ok) {
          return (await res.json()) as {
            items: SandboxVideoTemplate[];
            playbook_version: string;
          };
        }
      } catch {
        // Offline cache fallback
      }
    }
    const items =
      category === "toate"
        ? this.templates
        : this.templates.filter((t) => t.category === category);
    return { items, playbook_version: "trends_playbook_v20261212" };
  }

  getComments(videoId: string): readonly SandboxComment[] {
    return this.commentsByVideo.get(videoId) ?? [];
  }

  async engageVideo(
    videoId: string,
    payload: {
      readonly action: "like" | "unlike" | "save" | "unsave" | "share" | "comment";
      readonly comment_text?: string;
    },
    actorHandle = "@festival.fan"
  ): Promise<{
    readonly video_id: string;
    readonly likes_count: number;
    readonly comments_count: number;
    readonly saves_count: number;
    readonly shares_count: number;
    readonly viewer_liked: boolean;
    readonly viewer_saved: boolean;
  }> {
    if (this.config.supabaseFunctionsBaseUrl) {
      try {
        const res = await fetch(
          `${this.config.supabaseFunctionsBaseUrl}/videos/${encodeURIComponent(videoId)}/engage`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", ...this.authHeaders() },
            body: JSON.stringify(payload)
          }
        );
        if (res.ok) {
          return (await res.json()) as {
            video_id: string;
            likes_count: number;
            comments_count: number;
            saves_count: number;
            shares_count: number;
            viewer_liked: boolean;
            viewer_saved: boolean;
          };
        }
      } catch {
        // Fallback to local optimistic store
      }
    }

    const idx = this.feedVideos.findIndex((v) => v.id === videoId);
    if (idx < 0) {
      throw new Error(`VIDEO_NOT_FOUND:${videoId}`);
    }
    const current = this.feedVideos[idx];
    let next = current;

    if (payload.action === "like" && !current.viewer_liked) {
      next = { ...current, viewer_liked: true, likes_count: current.likes_count + 1 };
    } else if (payload.action === "unlike" && current.viewer_liked) {
      next = {
        ...current,
        viewer_liked: false,
        likes_count: Math.max(0, current.likes_count - 1)
      };
    } else if (payload.action === "save" && !current.viewer_saved) {
      next = { ...current, viewer_saved: true, saves_count: current.saves_count + 1 };
    } else if (payload.action === "unsave" && current.viewer_saved) {
      next = {
        ...current,
        viewer_saved: false,
        saves_count: Math.max(0, current.saves_count - 1)
      };
    } else if (payload.action === "share") {
      next = { ...current, shares_count: current.shares_count + 1 };
    } else if (payload.action === "comment" && payload.comment_text?.trim()) {
      const existing = this.commentsByVideo.get(videoId) ?? [];
      const initials = actorHandle.replace(/^@/, "").slice(0, 2).toUpperCase() || "SB";
      const newComment: SandboxComment = {
        id: `cmt-${Date.now()}-${existing.length + 1}`,
        video_id: videoId,
        user_id: "usr-local-viewer",
        author_handle: actorHandle,
        author_initials: initials,
        body: payload.comment_text.trim(),
        created_at: new Date().toISOString()
      };
      this.commentsByVideo.set(videoId, [newComment, ...existing]);
      next = { ...current, comments_count: current.comments_count + 1 };
    }

    this.feedVideos[idx] = next;
    return {
      video_id: next.id,
      likes_count: next.likes_count,
      comments_count: next.comments_count,
      saves_count: next.saves_count,
      shares_count: next.shares_count,
      viewer_liked: next.viewer_liked,
      viewer_saved: next.viewer_saved
    };
  }

  async toggleFollowUser(
    targetUserId: string,
    action: "follow" | "unfollow"
  ): Promise<{ readonly target_user_id: string; readonly following: boolean }> {
    if (this.config.supabaseFunctionsBaseUrl) {
      try {
        const res = await fetch(
          `${this.config.supabaseFunctionsBaseUrl}/users/${encodeURIComponent(targetUserId)}/follow`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", ...this.authHeaders() },
            body: JSON.stringify({ action })
          }
        );
        if (res.ok) {
          return (await res.json()) as { target_user_id: string; following: boolean };
        }
      } catch {
        // Fallback offline
      }
    }
    const following = action === "follow";
    this.feedVideos = this.feedVideos.map((video) =>
      video.user_id === targetUserId ? { ...video, viewer_following: following } : video
    );
    return { target_user_id: targetUserId, following };
  }

  async uploadRawVideoTus(params: {
    readonly localUri: string;
    readonly fileSizeBytes: number;
    readonly uplinkMbps: number;
    readonly onProgress?: (pct: number) => void;
  }): Promise<SandboxUploadResult> {
    const fileId = `clip-${++this.jobCounter}`;
    const rawPath = `raw/demo/${fileId}.mp4`;
    const totalChunks = Math.max(1, Math.ceil(params.fileSizeBytes / TUS_CHUNK_SIZE_BYTES));

    if (params.uplinkMbps < 2.5) {
      return {
        uploaded: false,
        queued_as_draft: true,
        raw_storage_path: rawPath,
        chunk_size_bytes: TUS_CHUNK_SIZE_BYTES,
        chunks_sent: 0
      };
    }

    for (let c = 1; c <= totalChunks; c += 1) {
      params.onProgress?.(Math.round((c / totalChunks) * 100));
    }

    return {
      uploaded: true,
      queued_as_draft: false,
      raw_storage_path: rawPath,
      chunk_size_bytes: TUS_CHUNK_SIZE_BYTES,
      chunks_sent: totalChunks
    };
  }

  async requestEditVideo(req: {
    readonly raw_storage_path: string;
    readonly template_id: string | null;
    readonly trend_id: string;
    readonly campaign_id: string | null;
    readonly audio_tier: AudioTier;
    readonly luma_samples: readonly number[];
    readonly sharpness_var: number;
    readonly mic_clip_ratio: number;
    readonly mock_safety_flag: boolean;
  }): Promise<SandboxEditResponse> {
    if (this.config.aiWorkerBaseUrl) {
      try {
        const res = await fetch(`${this.config.aiWorkerBaseUrl}/v1/edit-video`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(req)
        });
        if (res.ok) {
          return (await res.json()) as SandboxEditResponse;
        }
      } catch {
        // Deterministic offline AI sandbox response
      }
    }

    const jobId = `job_${++this.jobCounter}`;
    const meanLuma =
      req.luma_samples.length > 0
        ? req.luma_samples.reduce((acc, v) => acc + v, 0) / req.luma_samples.length
        : 0;
    const darkRatio =
      req.luma_samples.length > 0
        ? req.luma_samples.filter((v) => v < 18).length / req.luma_samples.length
        : 1;

    if (req.mock_safety_flag) {
      return this.buildWorkerResponse({
        jobId,
        status: "BLOCKED_SAFETY",
        usabilityScore: 0,
        prSafetyFlag: true,
        trendId: req.trend_id,
        campaignId: req.campaign_id,
        audioTier: req.audio_tier,
        latencyMs: 1900
      });
    }

    if (meanLuma < 15 || darkRatio > 0.7 || req.sharpness_var < 50) {
      return this.buildWorkerResponse({
        jobId,
        status: "RETAKE_REQUIRED",
        usabilityScore: 28,
        prSafetyFlag: false,
        trendId: req.trend_id,
        campaignId: req.campaign_id,
        audioTier: req.audio_tier,
        latencyMs: 1450
      });
    }

    return this.buildWorkerResponse({
      jobId,
      status: "READY",
      usabilityScore: 86,
      prSafetyFlag: false,
      trendId: req.trend_id,
      campaignId: req.campaign_id,
      audioTier: req.audio_tier,
      latencyMs: 9200
    });
  }

  async requestRecutVibe(req: {
    readonly raw_storage_path: string;
    readonly target_trend_id: string;
    readonly campaign_id?: string | null;
  }): Promise<SandboxEditResponse> {
    if (this.config.aiWorkerBaseUrl) {
      try {
        const res = await fetch(`${this.config.aiWorkerBaseUrl}/v1/recut-vibe`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(req)
        });
        if (res.ok) {
          return (await res.json()) as SandboxEditResponse;
        }
      } catch {
        // Offline deterministic re-cut response
      }
    }

    const jobId = `job_recut_${++this.jobCounter}`;
    const campaignId = req.campaign_id ?? null;
    const audioTier: AudioTier = campaignId ? "TIER_A_BRAND_AD" : "TIER_A_GLOBAL";
    return this.buildWorkerResponse({
      jobId,
      status: "READY",
      usabilityScore: 89,
      prSafetyFlag: false,
      trendId: req.target_trend_id,
      campaignId,
      audioTier,
      latencyMs: 6800
    });
  }

  async publishEditedClipToFeed(params: {
    readonly job_id: string;
    readonly template_id: string | null;
    readonly trend_id: string;
    readonly campaign_id: string | null;
    readonly r2_mp4_url: string;
    readonly caption: string;
    readonly hashtags: readonly string[];
    readonly audio_tier: AudioTier;
    readonly is_public: boolean;
    readonly artist_pool_opt_in: boolean;
    readonly author_handle?: string;
  }): Promise<{ readonly video_id: string; readonly item: SandboxFeedVideo }> {
    const handle = params.author_handle ?? "@ioana.dance";
    const initials = handle.replace(/^@/, "").slice(0, 2).toUpperCase() || "SB";
    const newItem: SandboxFeedVideo = {
      id: `vid-${params.job_id}`,
      user_id: "usr-local-viewer",
      author_handle: handle,
      author_initials: initials,
      author_avatar_color: avatarTokenColor("9428AA"),
      template_id: params.template_id,
      trend_id: params.trend_id,
      r2_mp4_url: params.r2_mp4_url,
      caption: params.caption,
      hashtags: params.hashtags,
      audio_label:
        params.audio_tier === "TIER_B_ORGANIC"
          ? "Sunet original · Live Mic"
          : "Sunet original · StageBuddy Mix",
      audio_tier: params.audio_tier,
      likes_count: 1,
      comments_count: 0,
      saves_count: 0,
      shares_count: 0,
      views_count: 1,
      viewer_liked: true,
      viewer_saved: false,
      viewer_following: false,
      is_public: params.is_public,
      artist_pool_opt_in: params.artist_pool_opt_in,
      usability_score: 86,
      pr_safety_flag: false,
      swipe_status: "PENDING",
      created_at: new Date().toISOString()
    };
    this.feedVideos = [newItem, ...this.feedVideos];
    return { video_id: newItem.id, item: newItem };
  }

  private buildWorkerResponse(params: {
    readonly jobId: string;
    readonly status: VideoStatus;
    readonly usabilityScore: number;
    readonly prSafetyFlag: boolean;
    readonly trendId: string;
    readonly campaignId: string | null;
    readonly audioTier: AudioTier;
    readonly latencyMs: number;
  }): SandboxEditResponse {
    const matchedTemplate =
      this.templates.find((t) => t.trend_id === params.trendId) ?? this.templates[0];
    const isCommercial = params.campaignId !== null;
    const baseTags =
      matchedTemplate.category === "dans"
        ? ["#dans", "#stagebuddy"]
        : matchedTemplate.category === "mancare"
          ? ["#festival", "#costinesti"]
          : matchedTemplate.category === "noapte"
            ? ["#noapte", "#stagebuddy"]
            : ["#festival", "#stagebuddy"];

    const hashtags = isCommercial
      ? ["#publicitate", "#ad", ...baseTags].slice(0, 5)
      : baseTags;
    const captionBase =
      matchedTemplate.category === "dans"
        ? "Drop-ul pe refren cu toată gașca! @albertnbn"
        : matchedTemplate.category === "noapte"
          ? "Noapte memorabilă la Main Stage! @albertnbn"
          : "Squad-ul complet la festival! @albertnbn";

    return {
      job_id: params.jobId,
      status: params.status,
      r2_mp4_url: `https://cdn.stagebuddy.ro/edited/${params.jobId}.mp4`,
      preview_3s_window: { start_sec: 0.0, end_sec: 3.0 },
      usability_score: params.usabilityScore,
      pr_safety_flag: params.prSafetyFlag,
      audio_tier: isCommercial && params.audioTier === "TIER_A_GLOBAL" ? "TIER_A_BRAND_AD" : params.audioTier,
      sidecar_json: {
        caption: `${captionBase} ${hashtags.join(" ")}`,
        hashtags,
        burn_into_video: false,
        disclosure_locked: isCommercial
      },
      render_plan: {
        real_footage_ratio: 0.72,
        broll_ratio: 0.28,
        safe_box: "823x960",
        lufs_target: -14,
        cuts: [
          { start_sec: 0.0, end_sec: 1.5, source: "user", beat_offset_ms: -45 },
          { start_sec: 1.5, end_sec: 2.3, source: "broll", beat_offset_ms: -38 },
          { start_sec: 2.3, end_sec: 5.5, source: "user", beat_offset_ms: -50 }
        ]
      },
      latency_ms: params.latencyMs
    };
  }

  private authHeaders(): Record<string, string> {
    if (!this.config.authBearerToken) {
      return {};
    }
    return { Authorization: `Bearer ${this.config.authBearerToken}` };
  }
}

export function buildViewMilestoneNotification(video: {
  readonly id: string;
  readonly views_count: number;
}): {
  readonly triggered: boolean;
  readonly notification?: {
    readonly category: "video";
    readonly title_i18n: { readonly ro: string; readonly en: string };
    readonly body_i18n: { readonly ro: string; readonly en: string };
    readonly icon_type: "video";
    readonly accent_token: "brand.orchidText";
    readonly deep_link_path: "/";
    readonly required_tier: 1;
  };
} {
  if (video.views_count <= 10_000) {
    return { triggered: false };
  }
  return {
    triggered: true,
    notification: {
      category: "video",
      title_i18n: {
        ro: "Clipul tău a trecut de 10K vizualizări",
        en: "Your clip passed 10K views"
      },
      body_i18n: {
        ro: "Felicitări! Continuă tot așa",
        en: "Congrats! Keep it going"
      },
      icon_type: "video",
      accent_token: "brand.orchidText",
      deep_link_path: "/",
      required_tier: 1
    }
  };
}
