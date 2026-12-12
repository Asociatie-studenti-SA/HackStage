/** Reanimated v4 spring presets and layout geometry for Tab Pe scenă. */

export interface SpringPreset {
  readonly mass: number;
  readonly stiffness: number;
  readonly damping: number;
}

export const STAGE_SPRING_PRESETS = {
  /** Vote bar glide after an accepted toggle (effects.default, settles ~236ms). */
  voteBarGlide: { mass: 1, stiffness: 800, damping: 56.6 },
  /** Hero / lineup card press feedback (card.press, 1.0 -> 0.97 -> 1.0). */
  cardPress: { mass: 1, stiffness: 500, damping: 35.0 },
  /** 88% artist modal present (sheet.present). */
  sheetPresent: { mass: 1, stiffness: 380, damping: 31.2 },
  /** Modal dismiss (sheet.dismiss). */
  sheetDismiss: { mass: 1, stiffness: 450, damping: 38.0 }
} as const satisfies Record<string, SpringPreset>;

/** ±4px shake amplitude used when a vote hits an ENDED set (200ms). */
export const ENDED_SHAKE_AMPLITUDE = 4;
export const ENDED_SHAKE_DURATION_MS = 200;

export const STAGE_UI_GEOMETRY = {
  heroRadius: 24,
  cameraRadius: 20,
  chipRadius: 9999,
  trackCardSize: 118,
  trackCardRadius: 16,
  lineupCardWidth: 168,
  lineupCardRadius: 20,
  sentimentBarHeight: 14,
  sentimentBarRadius: 7,
  headerIconButtonSize: 42,
  headerIconRadius: 14,
  minHitTargetSize: 48,
  bottomDockClearance: 96,
  bannerRadius: 16
} as const;

/** The artist bio modal opens at 88% of screen height (Spotify Encore style). */
export const ARTIST_MODAL_HEIGHT_FRACTION = 0.88;
