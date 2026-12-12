import { formatCompactCount } from "../../../../../packages/shared/src/index.ts";
import type {
  LeaderboardBoardId,
  Locale,
  OverviewPlatformId,
  TimeWindow,
  VideoBoardMetric,
  VideoBoardPlatform,
} from "./types.ts";

const RANK_HASH = String.fromCharCode(35);

export interface RanksCopyBundle {
  readonly title: string;
  readonly subtitle: string;
  readonly backLabel: string;
  readonly resetPrefix: string;
  readonly offlineSavedBadge: string;
  readonly demoSnapshotBadge: string;
  readonly liveBadge: string;
  readonly windows: Readonly<Record<TimeWindow, string>>;
  readonly windowSubtitles: Readonly<Record<TimeWindow, string>>;
  readonly groups: {
    readonly topClips: string;
    readonly mapExplorer: string;
  };
  readonly metrics: Readonly<Record<VideoBoardMetric, string>>;
  readonly mapMetrics: {
    readonly explorationPct: string;
    readonly first100: string;
  };
  readonly platforms: Readonly<Record<OverviewPlatformId | VideoBoardPlatform, string>>;
  readonly boardLabels: Readonly<Record<LeaderboardBoardId, string>>;
  readonly badges: {
    readonly publicitate: string;
    readonly adult18: string;
    readonly first100Short: string;
    readonly first100Divider: string;
    readonly quarantined: string;
    readonly creatorProNeeded: string;
    readonly creatorProGuideCta: string;
  };
  readonly stickyFooter: {
    readonly yourRankPrefix: string;
    readonly topPercentPrefix: string;
    readonly unrankedLabel: string;
    readonly filmCta: string;
    readonly exploreCta: string;
  };
  readonly creatorProModal: {
    readonly title: string;
    readonly subtitle: string;
    readonly steps: readonly string[];
    readonly syncHandlePlaceholder: string;
    readonly syncButton: string;
    readonly closeButton: string;
    readonly syncSuccess: string;
  };
  readonly emptyState: {
    readonly title: string;
    readonly body: string;
    readonly retry: string;
  };
  readonly a11y: {
    readonly openBoardPrefix: string;
    readonly watchClipPrefix: string;
  };
}

export const RANKS_COPY: Readonly<Record<Locale, RanksCopyBundle>> = {
  ro: {
    title: "Clasament",
    subtitle: "Cei mai vizualizați creatori de la festival",
    backLabel: "Înapoi la Clasament",
    resetPrefix: "Reset",
    offlineSavedBadge: "Mod offline · Clasament salvat",
    demoSnapshotBadge: "Live Demo + Snapshot",
    liveBadge: "Live",
    windows: {
      today: "Azi",
      week: "Săptămâna",
      all: "Total",
    },
    windowSubtitles: {
      today: "Top vizualizări · azi",
      week: "Top vizualizări · săptămâna",
      all: "Top vizualizări · total",
    },
    groups: {
      topClips: "Top Clipuri",
      mapExplorer: "Explorator Sigur",
    },
    metrics: {
      views: "Vizualizări",
      likes: "Aprecieri",
    },
    mapMetrics: {
      explorationPct: "Explorare %",
      first100: "Primii 100",
    },
    platforms: {
      instagram: "Instagram",
      ig_pro: "IG Pro",
      tiktok: "TikTok",
      youtube: "YouTube",
      in_app: "StageBuddy",
      facebook: "Facebook",
      fb_pro: "FB Pro",
      map_explorers: "Exploratori Hartă",
    },
    boardLabels: {
      in_app_views: "StageBuddy · Vizualizări",
      in_app_likes: "StageBuddy · Aprecieri",
      tiktok_views: "TikTok · Vizualizări",
      tiktok_likes: "TikTok · Aprecieri",
      ig_pro_views: "IG Pro · Vizualizări",
      ig_pro_likes: "IG Pro · Aprecieri",
      youtube_views: "YouTube · Vizualizări",
      youtube_likes: "YouTube · Aprecieri",
      fb_pro_views: "FB Pro · Vizualizări",
      fb_pro_likes: "FB Pro · Aprecieri",
      map_exploration: "Exploratori Hartă · %",
      map_first_100: "Primii 100 Verificați",
    },
    badges: {
      publicitate: `${RANK_HASH}publicitate`,
      adult18: "18+",
      first100Short: "Primii 100",
      first100Divider: "PRIMII 100 VERIFICAȚI",
      quarantined: "Verificare automată în curs",
      creatorProNeeded: "Cont Creator Pro necesar pe IG/FB",
      creatorProGuideCta: "Ghid 20s",
    },
    stickyFooter: {
      yourRankPrefix: "Locul tău",
      topPercentPrefix: "Top",
      unrankedLabel: "Participă cu primul clip",
      filmCta: "Filmează",
      exploreCta: "Hartă",
    },
    creatorProModal: {
      title: "Ghid rapid Creator Pro (20s)",
      subtitle:
        "Instagram și Facebook afișează statisticile live doar pentru conturi Creator Pro sau Pagini de artist.",
      steps: [
        "1. Deschide Setări -> Cont și alege Treci la cont profesional (gratuit).",
        "2. Selectează categoria Creator / Muzică și păstrează profilul public.",
        "3. Adaugă handle-ul tău mai jos pentru sincronizare cu StageBuddy.",
      ],
      syncHandlePlaceholder: "@nume.creator",
      syncButton: "Sincronizează contul",
      closeButton: "Închide",
      syncSuccess: "Cont sincronizat pentru clasamentul live.",
    },
    emptyState: {
      title: "Clasamentul se încarcă",
      body: "Semnal slab — poți reîncărca datele salvate local.",
      retry: "Reîncearcă",
    },
    a11y: {
      openBoardPrefix: "Deschide clasamentul",
      watchClipPrefix: "Vizionează clipul creatorului",
    },
  },
  en: {
    title: "Rankings",
    subtitle: "Most viewed festival creators",
    backLabel: "Back to Rankings",
    resetPrefix: "Reset",
    offlineSavedBadge: "Offline · Saved ranks",
    demoSnapshotBadge: "Live Demo + Snapshot",
    liveBadge: "Live",
    windows: {
      today: "Today",
      week: "Week",
      all: "All-time",
    },
    windowSubtitles: {
      today: "Top views · today",
      week: "Top views · this week",
      all: "Top views · all-time",
    },
    groups: {
      topClips: "Top Clips",
      mapExplorer: "Safe Explorer",
    },
    metrics: {
      views: "Views",
      likes: "Likes",
    },
    mapMetrics: {
      explorationPct: "Explored %",
      first100: "First 100",
    },
    platforms: {
      instagram: "Instagram",
      ig_pro: "IG Pro",
      tiktok: "TikTok",
      youtube: "YouTube",
      in_app: "StageBuddy",
      facebook: "Facebook",
      fb_pro: "FB Pro",
      map_explorers: "Map Explorers",
    },
    boardLabels: {
      in_app_views: "StageBuddy · Views",
      in_app_likes: "StageBuddy · Likes",
      tiktok_views: "TikTok · Views",
      tiktok_likes: "TikTok · Likes",
      ig_pro_views: "IG Pro · Views",
      ig_pro_likes: "IG Pro · Likes",
      youtube_views: "YouTube · Views",
      youtube_likes: "YouTube · Likes",
      fb_pro_views: "FB Pro · Views",
      fb_pro_likes: "FB Pro · Likes",
      map_exploration: "Map Explorers · %",
      map_first_100: "First 100 Verified",
    },
    badges: {
      publicitate: `${RANK_HASH}publicitate`,
      adult18: "18+",
      first100Short: "First 100",
      first100Divider: "FIRST 100 VERIFIED",
      quarantined: "Under review",
      creatorProNeeded: "Creator Pro account required on IG/FB",
      creatorProGuideCta: "20s guide",
    },
    stickyFooter: {
      yourRankPrefix: "Your rank",
      topPercentPrefix: "Top",
      unrankedLabel: "Post your first clip",
      filmCta: "Film",
      exploreCta: "Map",
    },
    creatorProModal: {
      title: "20s Creator Pro Guide",
      subtitle:
        "Instagram and Facebook return live view insights only for free Creator Pro accounts or Artist Pages.",
      steps: [
        "1. Open Settings -> Account and tap Switch to professional account (free).",
        "2. Pick Creator / Musician category and keep your profile public.",
        "3. Enter your handle below to sync with StageBuddy.",
      ],
      syncHandlePlaceholder: "@creator.handle",
      syncButton: "Sync account",
      closeButton: "Close",
      syncSuccess: "Account synced for live leaderboard updates.",
    },
    emptyState: {
      title: "Rankings unavailable",
      body: "Weak signal — retry loading your local snapshot.",
      retry: "Retry",
    },
    a11y: {
      openBoardPrefix: "Open leaderboard for",
      watchClipPrefix: "Watch clip by",
    },
  },
};

export function formatRankNumber(rank: number): string {
  const safeRank = Math.max(1, Math.trunc(rank));
  const padded = safeRank < 10 ? `0${safeRank}` : String(safeRank);
  return `${RANK_HASH}${padded}`;
}

export function formatExactRankTag(rank: number): string {
  return `${RANK_HASH}${Math.max(1, Math.trunc(rank))}`;
}

export function formatCompactMetric(
  value: number,
  locale: Locale,
  isPercentage = false,
): string {
  if (isPercentage) {
    const clamped = Math.max(0, Math.min(100, Math.round(value)));
    return `${clamped}%`;
  }
  return formatCompactCount(Math.max(0, Math.round(value)), locale);
}

export function formatResetCountdown(secondsRemaining: number): string {
  const clamped = Math.max(0, Math.trunc(secondsRemaining));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return `${mm}:${ss}`;
}

export function isMapBoard(boardId: LeaderboardBoardId): boolean {
  return boardId === "map_exploration" || boardId === "map_first_100";
}
