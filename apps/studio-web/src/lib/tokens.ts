/**
 * Canonical StageBuddy Plum Editorial colour tokens (docs/SPEC.md Section 3.2).
 * Mirrored 1:1 from packages/shared/src/theme/tokens.ts so apps/studio-web can
 * deploy standalone while verified by parity tests against packages/shared.
 */

export const THEME_MODES = ["light_plum", "night_oled", "sunlight_hbm"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];
export const DEFAULT_THEME_MODE: ThemeMode = "light_plum";

export interface ThemeTokens {
  readonly bg: {
    readonly canvas: string;
    readonly feedCanvasStart: string;
    readonly feedCanvasEnd: string;
    readonly surface: string;
    readonly sunken: string;
  };
  readonly brand: {
    readonly plum: string;
    readonly navy: string;
    readonly orchidStart: string;
    readonly orchidEnd: string;
    readonly dockEnd: string;
    readonly orchidSoft: string;
    readonly orchidText: string;
  };
  readonly border: {
    readonly hairline: string;
    readonly input: string;
  };
  readonly text: {
    readonly primary: string;
    readonly secondary: string;
    readonly muted: string;
  };
  readonly accent: {
    readonly coral: string;
    readonly gold: string;
    readonly silver: string;
    readonly bronze: string;
  };
  readonly status: {
    readonly positive: string;
    readonly negative: string;
    readonly warning: string;
  };
}

const lightPlum: ThemeTokens = {
  bg: {
    canvas: "#FFFFFF",
    feedCanvasStart: "#3B1945",
    feedCanvasEnd: "#260F2E",
    surface: "#FFFFFF",
    sunken: "#F4F3F8",
  },
  brand: {
    plum: "#4A2552",
    navy: "#252A4A",
    orchidStart: "#9428AA",
    orchidEnd: "#C22DA6",
    dockEnd: "#A82291",
    orchidSoft: "#F4E6F8",
    orchidText: "#8C2398",
  },
  border: {
    hairline: "#E6E7EE",
    input: "#CBD5E1",
  },
  text: {
    primary: "#111827",
    secondary: "#525B6B",
    muted: "#636C7C",
  },
  accent: {
    coral: "#DF2349",
    gold: "#F5C542",
    silver: "#A8B0BC",
    bronze: "#CD853F",
  },
  status: {
    positive: "#22C55E",
    negative: "#EF4444",
    warning: "#F59E0B",
  },
};

const nightOled: ThemeTokens = {
  bg: {
    canvas: "#090B0E",
    feedCanvasStart: "#090B0E",
    feedCanvasEnd: "#090B0E",
    surface: "#12161D",
    sunken: "#1A202B",
  },
  brand: {
    plum: "#2D1438",
    navy: "#171C33",
    orchidStart: "#8C2398",
    orchidEnd: "#B02596",
    dockEnd: "#9E1F86",
    orchidSoft: "#2D1736",
    orchidText: "#E879F9",
  },
  border: {
    hairline: "rgba(255,255,255,0.08)",
    input: "rgba(255,255,255,0.34)",
  },
  text: {
    primary: "#F8FAFC",
    secondary: "#A3B1C6",
    muted: "#8A99AF",
  },
  accent: {
    coral: "#E11D48",
    gold: "#FBBF24",
    silver: "#CBD5E1",
    bronze: "#F59E6C",
  },
  status: {
    positive: "#22C55E",
    negative: "#EF4444",
    warning: "#F59E0B",
  },
};

const sunlightHbm: ThemeTokens = {
  bg: {
    canvas: "#000000",
    feedCanvasStart: "#000000",
    feedCanvasEnd: "#000000",
    surface: "#0D1117",
    sunken: "#1E2633",
  },
  brand: {
    plum: "#240F2D",
    navy: "#14192E",
    orchidStart: "#8C2398",
    orchidEnd: "#B02596",
    dockEnd: "#9E1F86",
    orchidSoft: "#361C42",
    orchidText: "#F0ABFC",
  },
  border: {
    hairline: "#64748B",
    input: "#94A3B8",
  },
  text: {
    primary: "#FFFFFF",
    secondary: "#DCE3EC",
    muted: "#B8C4D4",
  },
  accent: {
    coral: "#E11D48",
    gold: "#FDE047",
    silver: "#F1F5F9",
    bronze: "#FDBA74",
  },
  status: {
    positive: "#4ADE80",
    negative: "#F87171",
    warning: "#FBBF24",
  },
};

function deepFreeze<T extends object>(value: T): T {
  for (const child of Object.values(value)) {
    if (typeof child === "object" && child !== null) deepFreeze(child);
  }
  return Object.freeze(value);
}

export const THEMES: Readonly<Record<ThemeMode, ThemeTokens>> = deepFreeze({
  light_plum: lightPlum,
  night_oled: nightOled,
  sunlight_hbm: sunlightHbm,
});

export function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === "string" && (THEME_MODES as readonly string[]).includes(value);
}

export function getThemeTokens(mode: unknown): ThemeTokens {
  return THEMES[isThemeMode(mode) ? mode : DEFAULT_THEME_MODE];
}

/** High-contrast QR White Island colors (never inverted across modes). */
export const QR_WHITE_ISLAND = Object.freeze({
  background: "#FFFFFF",
  foreground: "#000000",
  inkOnPlum: "#FFFFFF",
  darkInkOnGold: "#111827",
} as const);

export function themeTokensToCssVars(mode: ThemeMode): Record<string, string> {
  const t = getThemeTokens(mode);
  return {
    "--bg-canvas": t.bg.canvas,
    "--bg-feed-start": t.bg.feedCanvasStart,
    "--bg-feed-end": t.bg.feedCanvasEnd,
    "--bg-surface": t.bg.surface,
    "--bg-sunken": t.bg.sunken,
    "--brand-plum": t.brand.plum,
    "--brand-navy": t.brand.navy,
    "--brand-orchid-start": t.brand.orchidStart,
    "--brand-orchid-end": t.brand.orchidEnd,
    "--brand-dock-end": t.brand.dockEnd,
    "--brand-orchid-soft": t.brand.orchidSoft,
    "--brand-orchid-text": t.brand.orchidText,
    "--border-hairline": t.border.hairline,
    "--border-input": t.border.input,
    "--text-primary": t.text.primary,
    "--text-secondary": t.text.secondary,
    "--text-muted": t.text.muted,
    "--accent-coral": t.accent.coral,
    "--accent-gold": t.accent.gold,
    "--accent-silver": t.accent.silver,
    "--accent-bronze": t.accent.bronze,
    "--status-positive": t.status.positive,
    "--status-negative": t.status.negative,
    "--status-warning": t.status.warning,
  };
}
