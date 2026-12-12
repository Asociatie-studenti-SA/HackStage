import {
  DEFAULT_THEME_MODE,
  THEME_TOKENS,
  getThemeTokens,
  type ThemeMode,
  type ThemeTokens,
} from "./sharedBridge.mjs";

export { DEFAULT_THEME_MODE, THEME_TOKENS, getThemeTokens };
export type { ThemeMode, ThemeTokens };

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

export function getDerivedModalSurfaces(mode: ThemeMode = DEFAULT_THEME_MODE): DerivedModalSurfaces {
  const tokens = getThemeTokens(mode);
  const whiteInk = THEME_TOKENS.light_plum.bg.canvas;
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
