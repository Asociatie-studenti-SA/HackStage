import { CONTENT_LIMITS, isDockVisible } from "../../../../../packages/shared/src/index.ts";

export interface SpringPreset {
  readonly mass: number;
  readonly stiffness: number;
  readonly damping: number;
}

export const SPRING_PRESETS = {
  sheetPresent: { mass: 1, stiffness: 380, damping: 31.2 },
  sheetDismiss: { mass: 1, stiffness: 450, damping: 38.0 },
  cardPress: { mass: 1, stiffness: 500, damping: 35.0 },
  shutterCapture: { mass: 1, stiffness: 520, damping: 36.0 },
  effectsDefault: { mass: 1, stiffness: 800, damping: 56.6 }
} as const satisfies Record<string, SpringPreset>;

export const SAFE_BOX_9_16 = {
  frameWidth: 1080,
  frameHeight: 1920,
  organic: {
    xMin: 65,
    xMax: 888,
    yMin: 288,
    yMax: 1248,
    width: 823,
    height: 960
  },
  commercialAd: {
    xMin: 120,
    xMax: 780,
    yMin: 840,
    yMax: 1248
  }
} as const;

export const VIDEO_UI_GEOMETRY = {
  headerIconButtonSize: 42,
  headerIconRadius: 14,
  minHitTargetSize: 48,
  segmentBarWidth: 28,
  segmentBarHeight: 3,
  floatingDockHeight: 68,
  floatingDockBottomOffset: 8,
  feedScrimHeight: 240,
  templateCardRadius: 22,
  templatePreviewWidth: 124,
  templatePreviewHeight: 212,
  templatePreviewRadius: 16,
  exportSheetTopRadius: 24,
  exportPreviewWidth: 132,
  exportPreviewHeight: 234,
  exportCtaHeight: 52,
  maxFlashHz: CONTENT_LIMITS.maxFlashHz,
  gentleGlowHz: CONTENT_LIMITS.maxGentleGlowHz
} as const;

export function getBottomDockClearance(
  enabledTiers: readonly number[],
  bottomInset: number
): number {
  if (!isDockVisible(enabledTiers)) {
    return bottomInset;
  }
  return (
    bottomInset +
    VIDEO_UI_GEOMETRY.floatingDockHeight +
    VIDEO_UI_GEOMETRY.floatingDockBottomOffset +
    12
  );
}
