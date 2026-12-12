/**
 * Environment-aware backend adapter for Studio (/studio) and Demo (/demo).
 * Uses live Supabase PostgREST + Modal AI Worker when env vars are set, and
 * falls back cleanly to the deterministic in-memory sandbox store when unset.
 */

import {
  DEMO_APK_META,
  TIER1_DEMO_FLOW_STEPS,
  executeSandboxRecutVibe,
  executeSandboxRequeueRecut,
  executeSandboxSwipe,
  executeSandboxUndo,
  getSandboxDemoMirrorSnapshot,
  getSandboxStore,
  getSandboxStudioSnapshot,
  resetSandboxStore,
  type SandboxStudioState,
} from "./sandboxStore.ts";
import {
  applySwipeAction,
  buildRecutVibeRequest,
  buildSandboxRecutResponse,
  canAccessStudio,
  getArchivedClips,
  getApprovedArtistQueue,
  getExcludedClipDiagnostics,
  getPendingSwipeDeck,
  getRecutRequestedClips,
  isClipEligible,
} from "./swipeEngine.ts";
import {
  ENABLED_TIERS,
  type AppRole,
  type EditVideoResponse,
  type RecutVibeRequest,
  type StudioTemplateOption,
  type StudioVideoClip,
  type SwipeDirection,
  type WorkerMode,
} from "./types.ts";

export interface RuntimeEnvConfig {
  readonly supabaseUrl: string | null;
  readonly supabaseServiceKey: string | null;
  readonly modalWorkerUrl: string | null;
  readonly hasSupabase: boolean;
  readonly hasModal: boolean;
  readonly mode: WorkerMode;
}

export function resolveRuntimeEnvConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): RuntimeEnvConfig {
  const supabaseUrl = env.SUPABASE_URL?.trim() || env.NEXT_PUBLIC_SUPABASE_URL?.trim() || null;
  const supabaseServiceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null;
  const modalWorkerUrl =
    env.MODAL_AI_WORKER_URL?.trim() || env.AI_WORKER_URL?.trim() || null;

  const hasSupabase = Boolean(supabaseUrl && supabaseServiceKey);
  const hasModal = Boolean(modalWorkerUrl);

  return {
    supabaseUrl,
    supabaseServiceKey,
    modalWorkerUrl,
    hasSupabase,
    hasModal,
    mode: hasSupabase ? "live" : "sandbox",
  };
}

export interface StudioQueueSnapshot {
  readonly mode: WorkerMode;
  readonly enabledTiers: readonly number[];
  readonly pendingDeck: readonly StudioVideoClip[];
  readonly approvedQueue: readonly StudioVideoClip[];
  readonly recutQueue: readonly StudioVideoClip[];
  readonly archivedQueue: readonly StudioVideoClip[];
  readonly excludedDiagnostics: ReturnType<typeof getExcludedClipDiagnostics>;
  readonly templates: readonly StudioTemplateOption[];
  readonly historyCount: number;
  readonly lastAction: SandboxStudioState["history"][number] | null;
}

interface SupabaseVideoRow {
  readonly id: string;
  readonly user_id: string;
  readonly template_id: string | null;
  readonly artist_id: string | null;
  readonly trend_id: string;
  readonly raw_storage_path: string;
  readonly r2_mp4_url: string;
  readonly caption: string;
  readonly hashtags: string[] | null;
  readonly audio_tier: StudioVideoClip["audio_tier"];
  readonly audio_label: string;
  readonly likes_count: number;
  readonly comments_count: number;
  readonly saves_count: number;
  readonly shares_count: number;
  readonly views_count: number;
  readonly is_public: boolean;
  readonly status: StudioVideoClip["status"];
  readonly usability_score: number;
  readonly pr_safety_flag: boolean;
  readonly artist_pool_opt_in: boolean;
  readonly swipe_status: StudioVideoClip["swipe_status"];
  readonly campaign_id: string | null;
  readonly created_at: string;
  readonly profiles?: {
    readonly display_name?: string;
    readonly handle?: string;
    readonly initials?: string;
    readonly avatar_color?: string;
  } | null;
}

function mapSupabaseRowToClip(row: SupabaseVideoRow): StudioVideoClip {
  const handle = row.profiles?.handle || "fan.stagebuddy";
  return {
    id: row.id,
    user_id: row.user_id,
    author_display_name: row.profiles?.display_name || handle,
    author_handle: handle,
    author_initials: row.profiles?.initials || handle.slice(0, 2).toUpperCase(),
    author_avatar_color: row.profiles?.avatar_color || "brand.orchidStart",
    artist_id: row.artist_id,
    artist_name: row.audio_label.split("·")[0]?.trim() || "Festival Artist",
    template_id: row.template_id,
    trend_id: row.trend_id,
    raw_storage_path: row.raw_storage_path,
    r2_mp4_url: row.r2_mp4_url,
    caption: row.caption,
    hashtags: Array.isArray(row.hashtags) ? row.hashtags : [],
    audio_tier: row.audio_tier,
    audio_label: row.audio_label,
    likes_count: row.likes_count,
    comments_count: row.comments_count,
    saves_count: row.saves_count,
    shares_count: row.shares_count,
    views_count: row.views_count,
    is_public: row.is_public,
    status: row.status,
    usability_score: row.usability_score,
    pr_safety_flag: row.pr_safety_flag,
    artist_pool_opt_in: row.artist_pool_opt_in,
    swipe_status: row.swipe_status,
    campaign_id: row.campaign_id,
    created_at: row.created_at,
    fan_credit_handle:
      row.swipe_status === "APPROVED_ARTIST_QUEUE" ? `@${handle.replace(/^@+/, "")}` : null,
  };
}

async function fetchLiveSupabaseVideos(
  config: RuntimeEnvConfig,
  fetchImpl: typeof fetch,
): Promise<StudioVideoClip[] | null> {
  if (!config.supabaseUrl || !config.supabaseServiceKey) return null;
  try {
    const endpoint = `${config.supabaseUrl.replace(/\/+$/, "")}/rest/v1/videos?select=*,profiles(display_name,handle,initials,avatar_color)&order=created_at.desc&limit=50`;
    const res = await fetchImpl(endpoint, {
      headers: {
        apikey: config.supabaseServiceKey,
        Authorization: `Bearer ${config.supabaseServiceKey}`,
      },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as SupabaseVideoRow[];
    if (!Array.isArray(rows)) return null;
    return rows.map(mapSupabaseRowToClip);
  } catch {
    return null;
  }
}

export async function invokeRecutVibe(
  request: RecutVibeRequest,
  options: {
    readonly env?: Readonly<Record<string, string | undefined>>;
    readonly fetchImpl?: typeof fetch;
    readonly store?: SandboxStudioState;
  } = {},
): Promise<{ readonly mode: WorkerMode; readonly result: EditVideoResponse }> {
  const config = resolveRuntimeEnvConfig(options.env);
  const fetchImpl = options.fetchImpl ?? fetch;

  if (config.modalWorkerUrl) {
    try {
      const endpoint = `${config.modalWorkerUrl.replace(/\/+$/, "")}/v1/recut-vibe`;
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      if (response.ok) {
        const parsed = (await response.json()) as EditVideoResponse;
        if (parsed && typeof parsed.job_id === "string" && parsed.preview_3s_window) {
          return { mode: "live", result: parsed };
        }
      }
    } catch {
      // Fall through cleanly to offline sandbox response when Modal worker is unreachable.
    }
  }

  return {
    mode: "sandbox",
    result: executeSandboxRecutVibe(request, options.store ?? getSandboxStore()),
  };
}

export async function loadStudioQueue(options: {
  readonly actorRole: AppRole | string | null | undefined;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fetchImpl?: typeof fetch;
  readonly store?: SandboxStudioState;
}): Promise<
  | { readonly ok: true; readonly data: StudioQueueSnapshot }
  | { readonly ok: false; readonly status: 403; readonly errorCode: "FORBIDDEN_ROLE"; readonly message: string }
> {
  if (!canAccessStudio(options.actorRole)) {
    return {
      ok: false,
      status: 403,
      errorCode: "FORBIDDEN_ROLE",
      message: "Access restricted to artist_manager, wbt_ops, or admin roles.",
    };
  }

  const store = options.store ?? getSandboxStore();
  const config = resolveRuntimeEnvConfig(options.env);
  const fetchImpl = options.fetchImpl ?? fetch;

  if (config.hasSupabase) {
    const liveClips = await fetchLiveSupabaseVideos(config, fetchImpl);
    if (liveClips) {
      return {
        ok: true,
        data: {
          mode: "live",
          enabledTiers: [...ENABLED_TIERS],
          pendingDeck: getPendingSwipeDeck(liveClips),
          approvedQueue: getApprovedArtistQueue(liveClips),
          recutQueue: getRecutRequestedClips(liveClips),
          archivedQueue: getArchivedClips(liveClips),
          excludedDiagnostics: getExcludedClipDiagnostics(liveClips),
          templates: store.templates,
          historyCount: 0,
          lastAction: null,
        },
      };
    }
  }

  return {
    ok: true,
    data: getSandboxStudioSnapshot(store),
  };
}

export async function submitStudioSwipe(options: {
  readonly clipId: string;
  readonly direction: SwipeDirection;
  readonly actorRole: AppRole | string | null | undefined;
  readonly targetTrendId?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fetchImpl?: typeof fetch;
  readonly store?: SandboxStudioState;
}) {
  if (!canAccessStudio(options.actorRole)) {
    return {
      ok: false as const,
      status: 403 as const,
      errorCode: "FORBIDDEN_ROLE" as const,
      message: "Role must be artist_manager, wbt_ops, or admin.",
    };
  }

  const store = options.store ?? getSandboxStore();
  const config = resolveRuntimeEnvConfig(options.env);
  const fetchImpl = options.fetchImpl ?? fetch;

  let recutResult: EditVideoResponse | null = null;
  if (options.direction === "up") {
    const liveList = config.hasSupabase
      ? await fetchLiveSupabaseVideos(config, fetchImpl)
      : null;
    const sourceClips = liveList ?? store.clips;
    const targetClip = sourceClips.find((c) => c.id === options.clipId);
    if (targetClip && isClipEligible(targetClip) && targetClip.swipe_status === "PENDING") {
      const req = buildRecutVibeRequest(targetClip, options.targetTrendId, ENABLED_TIERS);
      const recut = await invokeRecutVibe(req, { env: options.env, fetchImpl, store });
      recutResult = recut.result;
    }
  }

  if (config.hasSupabase && config.supabaseUrl && config.supabaseServiceKey) {
    const liveClips = await fetchLiveSupabaseVideos(config, fetchImpl);
    if (liveClips) {
      const transition = applySwipeAction(liveClips, {
        clipId: options.clipId,
        direction: options.direction,
        actorRole: options.actorRole,
        targetTrendId: options.targetTrendId,
        recutResult,
        enabledTiers: ENABLED_TIERS,
      });

      if (!transition.ok) {
        return transition;
      }

      try {
        const patchUrl = `${config.supabaseUrl.replace(/\/+$/, "")}/rest/v1/videos?id=eq.${encodeURIComponent(options.clipId)}`;
        const patchBody: Record<string, unknown> = {
          swipe_status: transition.nextStatus,
        };
        if (transition.clip.last_edit_response) {
          patchBody.r2_mp4_url = transition.clip.last_edit_response.r2_mp4_url;
          patchBody.trend_id = transition.recutRequest?.target_trend_id ?? transition.clip.trend_id;
        }
        const patchRes = await fetchImpl(patchUrl, {
          method: "PATCH",
          headers: {
            apikey: config.supabaseServiceKey,
            Authorization: `Bearer ${config.supabaseServiceKey}`,
            "Content-Type": "application/json",
            Prefer: "return=minimal",
          },
          body: JSON.stringify(patchBody),
        });
        if (patchRes.ok) {
          const updatedClips = transition.clips;
          return {
            ...transition,
            snapshot: {
              mode: "live" as const,
              enabledTiers: [...ENABLED_TIERS],
              pendingDeck: getPendingSwipeDeck(updatedClips),
              approvedQueue: getApprovedArtistQueue(updatedClips),
              recutQueue: getRecutRequestedClips(updatedClips),
              archivedQueue: getArchivedClips(updatedClips),
              excludedDiagnostics: getExcludedClipDiagnostics(updatedClips),
              templates: store.templates,
              historyCount: 0,
              lastAction: transition.historyEntry,
            },
          };
        }
      } catch {
        // Fall through cleanly to sandbox execution if live update fails offline.
      }
    }
  }

  return executeSandboxSwipe(
    {
      clipId: options.clipId,
      direction: options.direction,
      actorRole: options.actorRole,
      targetTrendId: options.targetTrendId,
      recutResult: recutResult ?? (options.direction === "up" ? undefined : null),
    },
    store,
  );
}

export function submitSandboxUndo(
  actorRole: AppRole | string | null | undefined,
  store: SandboxStudioState = getSandboxStore(),
) {
  return executeSandboxUndo(actorRole, store);
}

export function submitSandboxRequeueRecut(
  clipId: string,
  actorRole: AppRole | string | null | undefined,
  store: SandboxStudioState = getSandboxStore(),
) {
  return executeSandboxRequeueRecut(clipId, actorRole, store);
}

export function resetSandboxState(store?: SandboxStudioState) {
  if (store) {
    const fresh = resetSandboxStore();
    store.clips = fresh.clips;
    store.history = fresh.history;
    return getSandboxStudioSnapshot(store);
  }
  return getSandboxStudioSnapshot(resetSandboxStore());
}

export async function loadDemoMirrorData(options: {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fetchImpl?: typeof fetch;
  readonly store?: SandboxStudioState;
} = {}) {
  const store = options.store ?? getSandboxStore();
  const config = resolveRuntimeEnvConfig(options.env);
  const fetchImpl = options.fetchImpl ?? fetch;

  if (config.hasSupabase) {
    const liveClips = await fetchLiveSupabaseVideos(config, fetchImpl);
    if (liveClips) {
      const feedItems = liveClips.filter(
        (clip) => clip.status === "READY" && !clip.pr_safety_flag,
      );
      return {
        mode: "live" as const,
        enabledTiers: [...ENABLED_TIERS],
        apk: DEMO_APK_META,
        flowSteps: TIER1_DEMO_FLOW_STEPS,
        feedItems,
        templates: store.templates,
        stats: {
          totalReadyClips: feedItems.length,
          approvedArtistClips: liveClips.filter(
            (c) => c.swipe_status === "APPROVED_ARTIST_QUEUE",
          ).length,
          pendingWbtReview: getPendingSwipeDeck(liveClips).length,
        },
      };
    }
  }

  return getSandboxDemoMirrorSnapshot(store);
}

export { buildSandboxRecutResponse };
