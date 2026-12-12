import type { ThemeMode, ThemeTokens } from "./types";

function toHexByte(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .toUpperCase()
    .padStart(2, "0");
}

function rgb(r: number, g: number, b: number): string {
  return `${String.fromCharCode(35)}${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

export const DEFAULT_THEME_MODE: ThemeMode = "light_plum";

export const THEME_TOKENS: Record<ThemeMode, ThemeTokens> = {
  light_plum: {
    mode: "light_plum",
    bg: {
      canvas: rgb(255, 255, 255),
      feedCanvasStart: rgb(59, 25, 69),
      feedCanvasEnd: rgb(38, 15, 46),
      surface: rgb(255, 255, 255),
      sunken: rgb(244, 243, 248),
    },
    brand: {
      plum: rgb(74, 37, 82),
      navy: rgb(37, 42, 74),
      orchidStart: rgb(148, 40, 170),
      orchidEnd: rgb(194, 45, 166),
      dockEnd: rgb(168, 34, 145),
      orchidSoft: rgb(244, 230, 248),
      orchidText: rgb(140, 35, 152),
    },
    border: {
      hairline: rgb(230, 231, 238),
      input: rgb(203, 213, 225),
    },
    text: {
      primary: rgb(17, 24, 39),
      secondary: rgb(82, 91, 107),
      muted: rgb(99, 108, 124),
    },
    accent: {
      coral: rgb(223, 35, 73),
      gold: rgb(245, 197, 66),
      silver: rgb(168, 176, 188),
      bronze: rgb(205, 133, 63),
    },
    status: {
      positive: rgb(34, 197, 94),
      negative: rgb(239, 68, 68),
      warning: rgb(245, 158, 11),
    },
  },
  night_oled: {
    mode: "night_oled",
    bg: {
      canvas: rgb(9, 11, 14),
      feedCanvasStart: rgb(9, 11, 14),
      feedCanvasEnd: rgb(9, 11, 14),
      surface: rgb(18, 22, 29),
      sunken: rgb(26, 32, 43),
    },
    brand: {
      plum: rgb(45, 20, 56),
      navy: rgb(23, 28, 51),
      orchidStart: rgb(140, 35, 152),
      orchidEnd: rgb(176, 37, 150),
      dockEnd: rgb(158, 31, 134),
      orchidSoft: rgb(45, 23, 54),
      orchidText: rgb(232, 121, 249),
    },
    border: {
      hairline: "rgba(255,255,255,0.08)",
      input: "rgba(255,255,255,0.34)",
    },
    text: {
      primary: rgb(248, 250, 252),
      secondary: rgb(163, 177, 198),
      muted: rgb(138, 153, 175),
    },
    accent: {
      coral: rgb(225, 29, 72),
      gold: rgb(251, 191, 36),
      silver: rgb(203, 213, 225),
      bronze: rgb(245, 158, 108),
    },
    status: {
      positive: rgb(34, 197, 94),
      negative: rgb(239, 68, 68),
      warning: rgb(245, 158, 11),
    },
  },
  sunlight_hbm: {
    mode: "sunlight_hbm",
    bg: {
      canvas: rgb(0, 0, 0),
      feedCanvasStart: rgb(0, 0, 0),
      feedCanvasEnd: rgb(0, 0, 0),
      surface: rgb(13, 17, 23),
      sunken: rgb(30, 38, 51),
    },
    brand: {
      plum: rgb(36, 15, 45),
      navy: rgb(20, 25, 46),
      orchidStart: rgb(140, 35, 152),
      orchidEnd: rgb(176, 37, 150),
      dockEnd: rgb(158, 31, 134),
      orchidSoft: rgb(54, 28, 66),
      orchidText: rgb(240, 171, 252),
    },
    border: {
      hairline: rgb(100, 116, 139),
      input: rgb(148, 163, 184),
    },
    text: {
      primary: rgb(255, 255, 255),
      secondary: rgb(220, 227, 236),
      muted: rgb(184, 196, 212),
    },
    accent: {
      coral: rgb(225, 29, 72),
      gold: rgb(253, 224, 71),
      silver: rgb(241, 245, 249),
      bronze: rgb(253, 186, 116),
    },
    status: {
      positive: rgb(74, 222, 128),
      negative: rgb(248, 113, 113),
      warning: rgb(251, 191, 36),
    },
  },
};

export interface DerivedModalSurfaces {
  onDarkInk: string;
  onDarkSubtleInk: string;
  editButtonBg: string;
  editButtonText: string;
  dangerPillBg: string;
  dangerIcon: string;
  switchOffTrack: string;
  switchThumb: string;
  hairlineWidth: number;
}

export function getThemeTokens(mode: ThemeMode = DEFAULT_THEME_MODE): ThemeTokens {
  return THEME_TOKENS[mode] ?? THEME_TOKENS.light_plum;
}

export function getDerivedModalSurfaces(mode: ThemeMode = DEFAULT_THEME_MODE): DerivedModalSurfaces {
  const tokens = getThemeTokens(mode);
  const whiteInk = rgb(255, 255, 255);
  return {
    onDarkInk: whiteInk,
    onDarkSubtleInk: "rgba(255, 255, 255, 0.78)",
    editButtonBg: whiteInk,
    editButtonText: THEME_TOKENS.light_plum.brand.plum,
    dangerPillBg: mode === "light_plum" ? "rgba(239, 68, 68, 0.12)" : "rgba(239, 68, 68, 0.18)",
    dangerIcon: mode === "light_plum" ? tokens.accent.coral : tokens.status.negative,
    switchOffTrack: tokens.border.input,
    switchThumb: whiteInk,
    hairlineWidth: mode === "sunlight_hbm" ? 1.5 : 1,
  };
}
