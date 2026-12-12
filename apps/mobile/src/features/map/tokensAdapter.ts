import {
  DEFAULT_THEME_MODE,
  THEME_TOKENS,
  getThemeTokens,
  type ThemeMode,
  type ThemeTokens,
} from "./sharedBridge.mjs";

export { DEFAULT_THEME_MODE, THEME_TOKENS, getThemeTokens };
export type { ThemeMode, ThemeTokens };

/**
 * Converts a `#RRGGBB` token (the only shape the shared palette uses for the
 * colours the map layers need) into an `rgba(...)` string at `alpha`.
 *
 * Every colour the map draws comes from `packages/shared` tokens; this helper
 * only re-expresses one of those tokens at a chosen opacity, so no raw hex
 * literal ever lives in a map component.
 */
export function withAlpha(hexColor: string, alpha: number): string {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hexColor.trim());
  if (!match) {
    throw new Error(`withAlpha expects a #RRGGBB token colour, got "${hexColor}"`);
  }
  const clamped = Math.min(1, Math.max(0, alpha));
  const hex = match[1];
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  const rounded = Math.round(clamped * 1000) / 1000;
  return `rgba(${r}, ${g}, ${b}, ${rounded})`;
}

/**
 * Resolved colours for the 8 map layers (docs/SPEC.md Section 7.3), every value
 * traced back to a `packages/shared` token so `check-invariants` stays green.
 */
export interface MapLayerColors {
  /** Z-0 basemap ground + water. */
  ground: string;
  water: string;
  /** Z-1 tapped zone highlight fill + VIP/backstage restricted hatch. */
  zoneHighlight: string;
  restrictedHatch: string;
  /** Z-2 dotted Traseu navigation polyline (orchid start in Light Plum). */
  routeLine: string;
  /** Z-3 Skia Fog-of-War mist tint (full opacity baked in by `fogTintAlpha`). */
  fogTint: string;
  /** Z-4 friend pin colours (`AM` plum, `IO` coral). */
  friendAm: string;
  friendIo: string;
  /** Z-5 safety & utility pins, strictly above fog. */
  pinMedical: string;
  pinWc: string;
  pinInfo: string;
  pinWater: string;
  pinExit: string;
  pinStage: string;
  pinFood: string;
  /** Z-5 safety pin halo ring + accessible cased stroke. */
  safetyHalo: string;
  /** Z-6 user live beacon. */
  userBeacon: string;
  /** Storm evacuation corridors: amber shelter, cyan train/DN39 exit. */
  stormShelter: string;
  stormExit: string;
  /** Z-7 floating UI surfaces. */
  controlSurface: string;
  controlInk: string;
  controlMutedInk: string;
  controlHairline: string;
  stormBanner: string;
}

/**
 * Default feathered mist opacity for the Z-3 fog layer, and the reduced value
 * used while Storm / Evacuation Mode is active so shelters stay legible.
 */
export const FOG_TINT_ALPHA = Object.freeze({
  normal: 0.52,
  storm: 0.28,
});

export function getMapLayerColors(mode: ThemeMode = DEFAULT_THEME_MODE): MapLayerColors {
  const tokens = getThemeTokens(mode);
  return {
    ground: tokens.bg.sunken,
    water: tokens.brand.navy,
    zoneHighlight: withAlpha(tokens.brand.orchidStart, 0.16),
    restrictedHatch: withAlpha(tokens.brand.plum, 0.45),
    routeLine: tokens.brand.orchidStart,
    fogTint: mode === "light_plum" ? THEME_TOKENS.night_oled.brand.plum : tokens.bg.canvas,
    friendAm: tokens.brand.orchidStart,
    friendIo: tokens.accent.coral,
    pinMedical: tokens.accent.coral,
    pinWc: tokens.status.positive,
    pinInfo: tokens.brand.navy,
    pinWater: tokens.brand.navy,
    pinExit: tokens.status.warning,
    pinStage: tokens.brand.orchidStart,
    pinFood: tokens.accent.bronze,
    safetyHalo: tokens.bg.canvas,
    userBeacon: tokens.brand.navy,
    stormShelter: tokens.accent.gold,
    stormExit: tokens.status.positive,
    controlSurface: tokens.bg.surface,
    controlInk: tokens.text.primary,
    controlMutedInk: tokens.text.muted,
    controlHairline: tokens.border.hairline,
    stormBanner: tokens.status.warning,
  };
}
