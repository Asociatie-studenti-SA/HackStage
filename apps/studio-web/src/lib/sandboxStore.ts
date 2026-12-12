/**
 * Deterministic offline sandbox store for WBT Studio (/studio) and
 * Read-Only Live Judge Mirror (/demo), aligned with supabase/seed.sql.
 */

import {
  applySwipeAction,
  buildSandboxRecutResponse,
  getArchivedClips,
  getApprovedArtistQueue,
  getExcludedClipDiagnostics,
  getPendingSwipeDeck,
  getRecutRequestedClips,
  requeueRecutClip,
  undoSwipeAction,
  type SwipeHistoryEntry,
} from "./swipeEngine.ts";
import {
  ENABLED_TIERS,
  type ApkReleaseMeta,
  type AppRole,
  type DemoFlowStep,
  type EditVideoResponse,
  type RecutVibeRequest,
  type StudioTemplateOption,
  type StudioVideoClip,
  type SwipeDirection,
} from "./types.ts";

export const SANDBOX_TEMPLATES: readonly StudioTemplateOption[] = Object.freeze([
  {
    id: "c1000000-0000-4000-8000-000000000001",
    trend_id: "trend-squad-01",
    trend_rank: 1,
    category: "prietenie",
    title_i18n: { ro: "Squad-ul complet la festival", en: "The full squad at the festival" },
    theme_i18n: { ro: "Prieteni, plajă și primul drop", en: "Friends, beach and the first drop" },
    target_age_range: "16-24",
    duration_sec: 15,
    preview_card_theme: "plum",
    usage_count: 1284,
  },
  {
    id: "c1000000-0000-4000-8000-000000000002",
    trend_id: "trend-dance-02",
    trend_rank: 2,
    category: "dans",
    title_i18n: { ro: "Pași de dans pe nisip", en: "Dance moves on the sand" },
    theme_i18n: { ro: "Coregrafie pe beat, la apus", en: "Beat-synced choreography at sunset" },
    target_age_range: "16-24",
    duration_sec: 12,
    preview_card_theme: "navy",
    usage_count: 962,
  },
  {
    id: "c1000000-0000-4000-8000-000000000003",
    trend_id: "trend-food-03",
    trend_rank: 3,
    category: "mancare",
    title_i18n: { ro: "Cel mai bun langoș din Costinești", en: "The best langos in Costinesti" },
    theme_i18n: { ro: "Recenzie rapidă de street food", en: "Quick street food review" },
    target_age_range: "18-30",
    duration_sec: 10,
    preview_card_theme: "plum",
    usage_count: 418,
  },
  {
    id: "c1000000-0000-4000-8000-000000000004",
    trend_id: "trend-night-04",
    trend_rank: 4,
    category: "noapte",
    title_i18n: { ro: "Lightshow la miezul nopții", en: "Midnight lightshow" },
    theme_i18n: { ro: "Lasere, confetti și mulțimea", en: "Lasers, confetti and the crowd" },
    target_age_range: "18-30",
    duration_sec: 15,
    preview_card_theme: "navy",
    usage_count: 1530,
  },
  {
    id: "c1000000-0000-4000-8000-000000000005",
    trend_id: "trend-recap-05",
    trend_rank: 5,
    category: "general",
    title_i18n: { ro: "Recapitularea zilei", en: "Daily recap" },
    theme_i18n: { ro: "Cele mai bune momente din ziua 1", en: "The best moments of day 1" },
    target_age_range: "16-30",
    duration_sec: 20,
    preview_card_theme: "plum",
    usage_count: 207,
  },
]);

export function createInitialSandboxClips(): StudioVideoClip[] {
  return [
    {
      id: "e1000000-0000-4000-8000-000000000002",
      user_id: "a1000000-0000-4000-8000-000000000002",
      author_display_name: "Ioana Olteanu",
      author_handle: "ioana.costinesti",
      author_initials: "IO",
      author_avatar_color: "brand.navy",
      artist_id: "d1000000-0000-4000-8000-000000000002",
      artist_name: "Killa Fonic",
      template_id: "c1000000-0000-4000-8000-000000000004",
      trend_id: "trend-night-04",
      raw_storage_path: "raw/a1000000-0000-4000-8000-000000000002/clip-02.mp4",
      r2_mp4_url: "https://cdn.stagebuddy.ro/edited/job_bp26_0002.mp4",
      caption: "Lightshow-ul de la miezul nopții pe malul mării",
      hashtags: ["#costinesti", "#lightshow", "#stagebuddy"],
      audio_tier: "TIER_A_GLOBAL",
      audio_label: "Killa Fonic · Noaptea pe malul mării",
      likes_count: 14820,
      comments_count: 342,
      saves_count: 1290,
      shares_count: 142,
      views_count: 20915,
      is_public: true,
      status: "READY",
      usability_score: 92,
      pr_safety_flag: false,
      artist_pool_opt_in: true,
      swipe_status: "PENDING",
      campaign_id: null,
      created_at: "2026-07-10T00:07:00+03:00",
      duration_sec: 15,
      real_footage_ratio: 0.74,
      broll_ratio: 0.26,
      fan_credit_handle: null,
      approved_at: null,
      approved_by_role: null,
      recut_target_trend_id: null,
      recut_job_id: null,
      last_edit_response: null,
    },
    {
      id: "e1000000-0000-4000-8000-000000000010",
      user_id: "a1000000-0000-4000-8000-000000000010",
      author_display_name: "Matei Dinu",
      author_handle: "matei.frontrow",
      author_initials: "MD",
      author_avatar_color: "brand.orchidStart",
      artist_id: "d1000000-0000-4000-8000-000000000001",
      artist_name: "Azteca",
      template_id: "c1000000-0000-4000-8000-000000000001",
      trend_id: "trend-squad-01",
      raw_storage_path: "raw/a1000000-0000-4000-8000-000000000010/clip-10.mp4",
      r2_mp4_url: "https://cdn.stagebuddy.ro/edited/job_bp26_0010.mp4",
      caption: "Drop-ul din primul rând la scena principală",
      hashtags: ["#beachplease", "#azteca", "#stagebuddy"],
      audio_tier: "TIER_A_GLOBAL",
      audio_label: "Azteca · Vara pe plajă",
      likes_count: 9310,
      comments_count: 194,
      saves_count: 840,
      shares_count: 96,
      views_count: 15240,
      is_public: true,
      status: "READY",
      usability_score: 88,
      pr_safety_flag: false,
      artist_pool_opt_in: true,
      swipe_status: "PENDING",
      campaign_id: null,
      created_at: "2026-07-09T23:45:00+03:00",
      duration_sec: 15,
      real_footage_ratio: 0.72,
      broll_ratio: 0.28,
      fan_credit_handle: null,
      approved_at: null,
      approved_by_role: null,
      recut_target_trend_id: null,
      recut_job_id: null,
      last_edit_response: null,
    },
    {
      id: "e1000000-0000-4000-8000-000000000011",
      user_id: "a1000000-0000-4000-8000-000000000011",
      author_display_name: "Alex Vasile",
      author_handle: "alex.stagevibe",
      author_initials: "AV",
      author_avatar_color: "brand.plum",
      artist_id: "d1000000-0000-4000-8000-000000000003",
      artist_name: "Ian",
      template_id: "c1000000-0000-4000-8000-000000000005",
      trend_id: "trend-recap-05",
      raw_storage_path: "raw/a1000000-0000-4000-8000-000000000011/clip-11.mp4",
      r2_mp4_url: "https://cdn.stagebuddy.ro/edited/job_bp26_0011.mp4",
      caption: "Cu gașca înainte de bis, direct de pe plajă",
      hashtags: ["#costinesti", "#recap", "#stagebuddy"],
      audio_tier: "TIER_A_GLOBAL",
      audio_label: "Ian · Apus în Costinești",
      likes_count: 6150,
      comments_count: 121,
      saves_count: 512,
      shares_count: 63,
      views_count: 11400,
      is_public: true,
      status: "READY",
      usability_score: 84,
      pr_safety_flag: false,
      artist_pool_opt_in: true,
      swipe_status: "PENDING",
      campaign_id: null,
      created_at: "2026-07-09T22:18:00+03:00",
      duration_sec: 18,
      real_footage_ratio: 0.76,
      broll_ratio: 0.24,
      fan_credit_handle: null,
      approved_at: null,
      approved_by_role: null,
      recut_target_trend_id: null,
      recut_job_id: null,
      last_edit_response: null,
    },
    {
      id: "e1000000-0000-4000-8000-000000000012",
      user_id: "a1000000-0000-4000-8000-000000000012",
      author_display_name: "Elena Rusu",
      author_handle: "elena.sunset",
      author_initials: "ER",
      author_avatar_color: "accent.coral",
      artist_id: "d1000000-0000-4000-8000-000000000003",
      artist_name: "Ian",
      template_id: "c1000000-0000-4000-8000-000000000002",
      trend_id: "trend-dance-02",
      raw_storage_path: "raw/a1000000-0000-4000-8000-000000000012/clip-12.mp4",
      r2_mp4_url: "https://cdn.stagebuddy.ro/edited/job_bp26_0012.mp4",
      caption: "Pași de dans pe nisip exact la apus",
      hashtags: ["#dans", "#apus", "#stagebuddy"],
      audio_tier: "TIER_B_ORGANIC",
      audio_label: "Sunet original · Ian · Apus în Costinești",
      likes_count: 4320,
      comments_count: 88,
      saves_count: 340,
      shares_count: 41,
      views_count: 8910,
      is_public: true,
      status: "READY",
      usability_score: 78,
      pr_safety_flag: false,
      artist_pool_opt_in: true,
      swipe_status: "PENDING",
      campaign_id: null,
      created_at: "2026-07-09T20:42:00+03:00",
      duration_sec: 12,
      real_footage_ratio: 0.71,
      broll_ratio: 0.29,
      fan_credit_handle: null,
      approved_at: null,
      approved_by_role: null,
      recut_target_trend_id: null,
      recut_job_id: null,
      last_edit_response: null,
    },
    {
      id: "e1000000-0000-4000-8000-000000000001",
      user_id: "a1000000-0000-4000-8000-000000000001",
      author_display_name: "Andreea Munteanu",
      author_handle: "andreea.bp",
      author_initials: "AM",
      author_avatar_color: "brand.orchidStart",
      artist_id: "d1000000-0000-4000-8000-000000000001",
      artist_name: "Azteca",
      template_id: "c1000000-0000-4000-8000-000000000001",
      trend_id: "trend-squad-01",
      raw_storage_path: "raw/a1000000-0000-4000-8000-000000000001/clip-01.mp4",
      r2_mp4_url: "https://cdn.stagebuddy.ro/edited/job_bp26_0001.mp4",
      caption: "Squad-ul complet la festival!",
      hashtags: ["#festival", "#stagebuddy", "#beachplease"],
      audio_tier: "TIER_A_GLOBAL",
      audio_label: "Azteca · Vara pe plajă",
      likes_count: 12480,
      comments_count: 318,
      saves_count: 1210,
      shares_count: 86,
      views_count: 28450,
      is_public: true,
      status: "READY",
      usability_score: 88,
      pr_safety_flag: false,
      artist_pool_opt_in: true,
      swipe_status: "APPROVED_ARTIST_QUEUE",
      campaign_id: null,
      created_at: "2026-07-09T21:14:00+03:00",
      duration_sec: 15,
      real_footage_ratio: 0.72,
      broll_ratio: 0.28,
      fan_credit_handle: "@andreea.bp",
      approved_at: "2026-07-09T21:30:00+03:00",
      approved_by_role: "wbt_ops",
      recut_target_trend_id: null,
      recut_job_id: null,
      last_edit_response: null,
    },
    {
      id: "e1000000-0000-4000-8000-000000000004",
      user_id: "a1000000-0000-4000-8000-000000000003",
      author_display_name: "Radu Popescu",
      author_handle: "radu.drops",
      author_initials: "RP",
      author_avatar_color: "accent.coral",
      artist_id: "d1000000-0000-4000-8000-000000000003",
      artist_name: "Ian",
      template_id: "c1000000-0000-4000-8000-000000000002",
      trend_id: "trend-dance-02",
      raw_storage_path: "raw/a1000000-0000-4000-8000-000000000003/clip-04.mp4",
      r2_mp4_url: "https://cdn.stagebuddy.ro/edited/job_bp26_0004.mp4",
      caption: "Pași de dans la apus (fără opt-in WBT)",
      hashtags: ["#dans", "#stagebuddy"],
      audio_tier: "TIER_A_GLOBAL",
      audio_label: "Ian · Apus în Costinești",
      likes_count: 1420,
      comments_count: 24,
      saves_count: 90,
      shares_count: 12,
      views_count: 4100,
      is_public: false,
      status: "READY",
      usability_score: 81,
      pr_safety_flag: false,
      artist_pool_opt_in: false,
      swipe_status: "PENDING",
      campaign_id: null,
      created_at: "2026-07-09T20:31:00+03:00",
      duration_sec: 12,
      real_footage_ratio: 0.7,
      broll_ratio: 0.3,
      fan_credit_handle: null,
      approved_at: null,
      approved_by_role: null,
      recut_target_trend_id: null,
      recut_job_id: null,
      last_edit_response: null,
    },
    {
      id: "e1000000-0000-4000-8000-000000000013",
      user_id: "a1000000-0000-4000-8000-000000000013",
      author_display_name: "Dan Iordache",
      author_handle: "dan.lowscore",
      author_initials: "DI",
      author_avatar_color: "brand.navy",
      artist_id: "d1000000-0000-4000-8000-000000000001",
      artist_name: "Azteca",
      template_id: "c1000000-0000-4000-8000-000000000001",
      trend_id: "trend-squad-01",
      raw_storage_path: "raw/a1000000-0000-4000-8000-000000000013/clip-13.mp4",
      r2_mp4_url: "https://cdn.stagebuddy.ro/edited/job_bp26_0013.mp4",
      caption: "Clip la limita de scor (77 < 78)",
      hashtags: ["#festival"],
      audio_tier: "TIER_A_GLOBAL",
      audio_label: "Azteca · Vara pe plajă",
      likes_count: 540,
      comments_count: 11,
      saves_count: 35,
      shares_count: 4,
      views_count: 1900,
      is_public: false,
      status: "READY",
      usability_score: 77,
      pr_safety_flag: false,
      artist_pool_opt_in: true,
      swipe_status: "PENDING",
      campaign_id: null,
      created_at: "2026-07-09T19:55:00+03:00",
      duration_sec: 15,
      real_footage_ratio: 0.68,
      broll_ratio: 0.3,
      fan_credit_handle: null,
      approved_at: null,
      approved_by_role: null,
      recut_target_trend_id: null,
      recut_job_id: null,
      last_edit_response: null,
    },
    {
      id: "e1000000-0000-4000-8000-000000000014",
      user_id: "a1000000-0000-4000-8000-000000000014",
      author_display_name: "Victor Toma",
      author_handle: "victor.prblocked",
      author_initials: "VT",
      author_avatar_color: "accent.coral",
      artist_id: "d1000000-0000-4000-8000-000000000002",
      artist_name: "Killa Fonic",
      template_id: "c1000000-0000-4000-8000-000000000004",
      trend_id: "trend-night-04",
      raw_storage_path: "raw/a1000000-0000-4000-8000-000000000014/clip-14.mp4",
      r2_mp4_url: "https://cdn.stagebuddy.ro/edited/job_bp26_0014.mp4",
      caption: "Blocat automat de screening PR/siguranță",
      hashtags: ["#costinesti"],
      audio_tier: "TIER_A_GLOBAL",
      audio_label: "Killa Fonic · Noaptea pe malul mării",
      likes_count: 890,
      comments_count: 15,
      saves_count: 42,
      shares_count: 3,
      views_count: 2600,
      is_public: false,
      status: "BLOCKED_SAFETY",
      usability_score: 91,
      pr_safety_flag: true,
      artist_pool_opt_in: true,
      swipe_status: "PENDING",
      campaign_id: null,
      created_at: "2026-07-09T19:10:00+03:00",
      duration_sec: 15,
      real_footage_ratio: 0.72,
      broll_ratio: 0.28,
      fan_credit_handle: null,
      approved_at: null,
      approved_by_role: null,
      recut_target_trend_id: null,
      recut_job_id: null,
      last_edit_response: null,
    },
  ];
}

export const DEMO_APK_META: ApkReleaseMeta = Object.freeze({
  version: "1.0.0-tier1",
  profile: "preview",
  runtimeVersion: "58.0.0",
  sdkVersion: "Expo SDK 58 · RN 0.88.1",
  sizeMb: "48.4 MB",
  downloadUrl:
    process.env.NEXT_PUBLIC_ANDROID_APK_URL ||
    "https://github.com/Asociatie-studenti-SA/HackStage/releases/download/apk-v1/stagebuddy-android.apk",
  sha256Placeholder: "sb26-tier1-eas-preview-sha256-placeholder",
  builtAt: "2026-12-12T12:00:00Z",
});

export const TIER1_DEMO_FLOW_STEPS: readonly DemoFlowStep[] = Object.freeze([
  {
    stepNumber: 1,
    id: "feed",
    routeLabel: "Acasă · Feed (Page 8)",
    title: {
      ro: "1. Feed Full-Bleed #3B1945 -> #260F2E",
      en: "1. Full-Bleed #3B1945 -> #260F2E Feed",
    },
    subtitle: {
      ro: "Player vertical 9:16 în modul Vizitator fără login obligatoriu, cu șină dreaptă tabulară și CTA Folosește template-ul.",
      en: "Vertical 9:16 guest-accessible player with tabular right engagement rail and Use this template CTA.",
    },
    highlights: [
      { ro: "ENABLED_TIERS = [1, 2, 3, 4, 5, 6] activează 6 tab-uri în ordinea [6, 4, 2, 1, 5, 3]", en: "ENABLED_TIERS = [1, 2, 3, 4, 5, 6] enables 6 dock tabs in [6, 4, 2, 1, 5, 3] order" },
      { ro: "Follow, Like, Comment, Save legate atomic la Postgres", en: "Follow, Like, Comment, Save backed by atomic Postgres triggers" },
      { ro: "Safe box 823x960 px protejează fețele de HUD", en: "823x960 px organic safe box keeps faces clear of HUD" },
    ],
    surfaceTheme: "feed_plum",
    slaTag: { ro: "0 ms Pornire Guest", en: "0 ms Guest Launch" },
  },
  {
    stepNumber: 2,
    id: "templates",
    routeLabel: "Acasă · Template-uri (Page 9)",
    title: {
      ro: "2. Catalog Template-uri din Agent 1",
      en: "2. Agent 1 Trends Playbook Catalog",
    },
    subtitle: {
      ro: "Carduri albe cu badge #1 în trend, preview 3s #4A2552/#252A4A și două intrări: Generează clip & Încarcă clip.",
      en: "White editorial cards with #1 trending coral pill, #4A2552/#252A4A 3s loop preview, and Generate / Upload clip CTAs.",
    },
    highlights: [
      { ro: "Sincronizat la 6h din trends_playbook.md (4 porți anti-bot)", en: "Synced every 6h from trends_playbook.md (4 anti-bot gates)" },
      { ro: "PII eliminat imediat conform GDPR", en: "Immediate GDPR PII strip on trend candidates" },
      { ro: "Filtre: Toate · Prietenie · Dans · Mâncare · Noapte", en: "Filters: All · Friendship · Dance · Food · Night" },
    ],
    surfaceTheme: "editorial_light",
    slaTag: { ro: "6h Playbook Sync", en: "6h Playbook Sync" },
  },
  {
    stepNumber: 3,
    id: "agent2",
    routeLabel: "Modal Agent 2 · NVENC / Shotstack",
    title: {
      ro: "3. Montaj Hybrid AI < 25s & Autenticitate 70/30",
      en: "3. < 25s Hybrid AI Cut & 70/30 Authenticity Lock",
    },
    subtitle: {
      ro: "Upload TUS 6 MB -> porți luma/claritate/Sightengine -> GCC-PHAT audio ducking + tăieturi anticipate 1-2 cadre pe beat.",
      en: "6 MB TUS upload -> luma/sharpness/Sightengine gates -> GCC-PHAT audio ducking + 1-2 frame beat-anticipated cuts.",
    },
    highlights: [
      { ro: "60%-80% filmare reală a fanului (B-roll <= 30%)", en: "60%-80% real fan footage preserved (B-roll <= 30%)" },
      { ro: "-14 LUFS + J-cut mulțime 130 Hz high-pass", en: "-14 LUFS + 130 Hz high-pass crowd J-cuts" },
      { ro: "Loop 3,0s fără watermark ars în video + buton Re-Cut", en: "3.0s hook loop with zero burned logos + instant Re-Cut" },
    ],
    surfaceTheme: "plum_hero",
    slaTag: { ro: "~9,2s SLA Randare", en: "~9.2s Render SLA" },
  },
  {
    stepNumber: 4,
    id: "export",
    routeLabel: "Export Secvențial 1/3 -> 2/3 -> 3/3",
    title: {
      ro: "4. Publicare Secvențială & Conformitate TikTok / GDPR",
      en: "4. Sequential Export & TikTok / GDPR Compliance",
    },
    subtitle: {
      ro: "Pași secvențiali StageBuddy -> TikTok -> IG/FB fără coliziuni OS Share Sheet, plus verificare JIT bilet & vârstă.",
      en: "Sequential StageBuddy -> TikTok -> IG/FB steps avoiding OS share collisions, plus JIT ticket & DOB verification.",
    },
    highlights: [
      { ro: "privacy_level: null implicit + toate toggle-urile debifate", en: "privacy_level: null default + all interaction toggles unchecked" },
      { ro: "Maximum 5 #hashtag-uri și opt-in separat WBT Artist Pool", en: "Max 5 #hashtags and separate WBT Artist Pool opt-in" },
      { ro: "Acord parental obligatoriu sub 16 ani (GDPR Art. 8)", en: "Parental consent enforced under 16 (GDPR Art. 8)" },
    ],
    surfaceTheme: "editorial_light",
    slaTag: { ro: "0 Coliziuni Share", en: "0 Share Collisions" },
  },
  {
    stepNumber: 5,
    id: "wbt",
    routeLabel: "apps/studio-web (/studio & Setări)",
    title: {
      ro: "5. WBT Artist Swipe Deck & Setări GDPR Art. 25",
      en: "5. WBT Artist Swipe Deck & GDPR Art. 25 Settings",
    },
    subtitle: {
      ro: "Clipurile cu scor >= 78, opt-in activ și PR curat intră în coada managerilor de artiști pentru aprobare cu @credit sau Re-Cut.",
      en: "Eligible clips (score >= 78, opt-in, PR clean) enter the role-gated WBT deck for @fan-credited approval or Re-Cut.",
    },
    highlights: [
      { ro: "Dreapta: APPROVED_ARTIST_QUEUE cu @fan credit", en: "Right: APPROVED_ARTIST_QUEUE with @fan credit" },
      { ro: "Sus: RECUT_REQUESTED via POST /v1/recut-vibe", en: "Up: RECUT_REQUESTED via POST /v1/recut-vibe" },
      { ro: "Setări & Notificări filtrate strict prin ENABLED_TIERS", en: "Settings & Notifications filtered strictly by ENABLED_TIERS" },
    ],
    surfaceTheme: "plum_hero",
    slaTag: { ro: "Scor >= 78 Strict", en: "Strict >= 78 Gate" },
  },
]);

export interface SandboxStudioState {
  clips: StudioVideoClip[];
  history: SwipeHistoryEntry[];
  templates: readonly StudioTemplateOption[];
}

function createStoreInstance(): SandboxStudioState {
  return {
    clips: createInitialSandboxClips(),
    history: [],
    templates: SANDBOX_TEMPLATES,
  };
}

const globalKey = "__stagebuddyStudioSandboxStore__" as const;
const globalRecord = globalThis as unknown as Record<string, SandboxStudioState | undefined>;

export function getSandboxStore(): SandboxStudioState {
  if (!globalRecord[globalKey]) {
    globalRecord[globalKey] = createStoreInstance();
  }
  return globalRecord[globalKey];
}

export function resetSandboxStore(): SandboxStudioState {
  const fresh = createStoreInstance();
  globalRecord[globalKey] = fresh;
  return fresh;
}

export function getSandboxStudioSnapshot(store: SandboxStudioState = getSandboxStore()) {
  return {
    mode: "sandbox" as const,
    enabledTiers: [...ENABLED_TIERS],
    pendingDeck: getPendingSwipeDeck(store.clips),
    approvedQueue: getApprovedArtistQueue(store.clips),
    recutQueue: getRecutRequestedClips(store.clips),
    archivedQueue: getArchivedClips(store.clips),
    excludedDiagnostics: getExcludedClipDiagnostics(store.clips),
    templates: store.templates,
    historyCount: store.history.length,
    lastAction: store.history[store.history.length - 1] ?? null,
  };
}

export function executeSandboxSwipe(
  params: {
    readonly clipId: string;
    readonly direction: SwipeDirection;
    readonly actorRole: AppRole | string | null | undefined;
    readonly targetTrendId?: string;
    readonly recutResult?: EditVideoResponse | null;
  },
  store: SandboxStudioState = getSandboxStore(),
) {
  const result = applySwipeAction(store.clips, {
    clipId: params.clipId,
    direction: params.direction,
    actorRole: params.actorRole,
    targetTrendId: params.targetTrendId,
    recutResult: params.recutResult,
    enabledTiers: ENABLED_TIERS,
  });

  if (!result.ok) {
    return result;
  }

  store.clips = [...result.clips];
  store.history = [...store.history, result.historyEntry];

  return {
    ...result,
    snapshot: getSandboxStudioSnapshot(store),
  };
}

export function executeSandboxUndo(
  actorRole: AppRole | string | null | undefined,
  store: SandboxStudioState = getSandboxStore(),
) {
  const latest = store.history[store.history.length - 1];
  if (!latest) {
    return { ok: false as const, status: 404 as const, errorCode: "NOTHING_TO_UNDO" };
  }
  const res = undoSwipeAction(store.clips, latest, actorRole);
  if (!res.ok) {
    return { ok: false as const, status: res.status, errorCode: "UNDO_REJECTED" };
  }
  store.clips = [...res.clips];
  store.history = store.history.slice(0, -1);
  return {
    ok: true as const,
    undone: latest,
    snapshot: getSandboxStudioSnapshot(store),
  };
}

export function executeSandboxRequeueRecut(
  clipId: string,
  actorRole: AppRole | string | null | undefined,
  store: SandboxStudioState = getSandboxStore(),
) {
  const res = requeueRecutClip(store.clips, clipId, actorRole);
  if (!res.ok) {
    return { ok: false as const, status: res.status };
  }
  store.clips = [...res.clips];
  return {
    ok: true as const,
    clip: res.clip,
    snapshot: getSandboxStudioSnapshot(store),
  };
}

export function executeSandboxRecutVibe(
  request: RecutVibeRequest,
  store: SandboxStudioState = getSandboxStore(),
): EditVideoResponse {
  const matchingClip = store.clips.find(
    (item) => item.raw_storage_path === request.raw_storage_path,
  );
  return buildSandboxRecutResponse(request, matchingClip);
}

export function getSandboxDemoMirrorSnapshot(store: SandboxStudioState = getSandboxStore()) {
  const feedItems = store.clips
    .filter((clip) => clip.status === "READY" && !clip.pr_safety_flag)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  return {
    mode: "sandbox" as const,
    enabledTiers: [...ENABLED_TIERS],
    apk: DEMO_APK_META,
    flowSteps: TIER1_DEMO_FLOW_STEPS,
    feedItems,
    templates: store.templates,
    stats: {
      totalReadyClips: feedItems.length,
      approvedArtistClips: store.clips.filter(
        (c) => c.swipe_status === "APPROVED_ARTIST_QUEUE",
      ).length,
      pendingWbtReview: getPendingSwipeDeck(store.clips).length,
    },
  };
}
