import { THEMES } from "../../../../../packages/shared/src/index.ts";

/**
 * Vendor KDS flood palette (docs/SPEC.md Section 10.2, Skill 02 Block 2 "5D").
 *
 * The KDS runs on a bright vendor counter, so floods read from the
 * Beach-Sunlight HBM token set. Every colour comes from packages/shared tokens:
 * zero raw colour literals live in this feature.
 */

export type KdsFloodTone = "IDLE" | "GREEN" | "AMBER" | "RED";

export interface KdsFloodSwatch {
  readonly background: string;
  readonly ink: string;
}

export interface KdsPalette {
  readonly canvas: string;
  readonly canvasInk: string;
  readonly mutedInk: string;
  readonly surface: string;
  readonly border: string;
  readonly torchActiveBg: string;
  readonly torchActiveInk: string;
  readonly floods: Readonly<Record<KdsFloodTone, KdsFloodSwatch>>;
}

export const KDS_GEOMETRY = {
  torchButtonPt: 56,
  manualButtonMinHeightPt: 56,
  headerPaddingPt: 16,
  floodTitleSizePt: 40,
  floodDetailSizePt: 22,
  orderNumberSizePt: 48,
  confirmButtonHeightPt: 64,
  cornerRadiusPt: 18,
  keypadKeySizePt: 64,
} as const;

/** Floods are static: no blink, no strobe, no pulse (photosensitive-safe). */
export const KDS_FLOOD_ANIMATION = "none" as const;

export function getKdsPalette(): KdsPalette {
  const hbm = THEMES.sunlight_hbm;
  const light = THEMES.light_plum;
  const pureBlack = hbm.bg.canvas;
  const pureWhite = light.bg.canvas;
  return {
    canvas: pureBlack,
    canvasInk: pureWhite,
    mutedInk: hbm.text.secondary,
    surface: hbm.bg.surface,
    border: hbm.border.hairline,
    torchActiveBg: hbm.accent.gold,
    torchActiveInk: pureBlack,
    floods: {
      IDLE: { background: pureBlack, ink: pureWhite },
      GREEN: { background: hbm.status.positive, ink: pureBlack },
      AMBER: { background: hbm.status.warning, ink: pureBlack },
      RED: { background: light.status.negative, ink: pureBlack },
    },
  };
}
