/**
 * 8-Layer Z-Order & Safety Invariant (docs/SPEC.md Section 7.3).
 *
 * Priority 1 (Law & Safety): the Z-5 safety & utility pins (Medical, WC, Info,
 * Apă, Exit) must render STRICTLY ABOVE the Z-3 Skia fog in every state,
 * including Storm / Evacuation Mode, so emergency points are never obscured.
 *
 * The render tree reads `MAP_LAYERS` in order; a higher `zIndex` paints later
 * (on top). The invariant checker below is called by the screen on mount and
 * by the test suite so a regression fails loudly instead of burying Medical.
 */

export type MapLayerId =
  | "basemap"
  | "zonePolygons"
  | "traseuRoute"
  | "fogMist"
  | "friendPins"
  | "safetyPins"
  | "userBeacon"
  | "floatingControls";

export interface MapLayer {
  readonly id: MapLayerId;
  /** Z-index 0..7 as specified; equals the paint order. */
  readonly zIndex: number;
  readonly label: string;
  /** True for the five Z-5 safety & utility pins that must beat the fog. */
  readonly isSafetyLayer: boolean;
}

export const MAP_LAYERS: readonly MapLayer[] = Object.freeze([
  { id: "basemap", zIndex: 0, label: "MapLibre Costinești texture tiles", isSafetyLayer: false },
  { id: "zonePolygons", zIndex: 1, label: "Venue zone polygons", isSafetyLayer: false },
  { id: "traseuRoute", zIndex: 2, label: "Dotted Traseu polyline", isSafetyLayer: false },
  { id: "fogMist", zIndex: 3, label: "Skia Fog-of-War mist", isSafetyLayer: false },
  { id: "friendPins", zIndex: 4, label: "Friend avatar pins (AM/IO)", isSafetyLayer: false },
  { id: "safetyPins", zIndex: 5, label: "Safety & utility pins", isSafetyLayer: true },
  { id: "userBeacon", zIndex: 6, label: "User live location pulse", isSafetyLayer: false },
  { id: "floatingControls", zIndex: 7, label: "Floating UI controls", isSafetyLayer: false },
]);

export const FOG_LAYER_ID: MapLayerId = "fogMist";
export const SAFETY_LAYER_ID: MapLayerId = "safetyPins";

function layer(id: MapLayerId): MapLayer {
  const found = MAP_LAYERS.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`Unknown map layer "${id}"`);
  return found;
}

export function getLayerZIndex(id: MapLayerId): number {
  return layer(id).zIndex;
}

export interface MapRenderState {
  readonly stormMode: boolean;
  readonly fogTintAlpha: number;
}

/**
 * Verifies the Priority-1 safety invariant for a given render state: the Z-5
 * safety pins sit strictly above the Z-3 fog regardless of Storm Mode or the
 * fog's current opacity. Throws if the ordering is ever violated.
 */
export function assertSafetyAboveFog(state: MapRenderState): void {
  const fogZ = getLayerZIndex(FOG_LAYER_ID);
  const safetyZ = getLayerZIndex(SAFETY_LAYER_ID);
  if (!(safetyZ > fogZ)) {
    throw new Error(
      `Safety invariant violated: safety pins (Z-${safetyZ}) must be strictly above fog (Z-${fogZ})` +
        ` [stormMode=${state.stormMode}, fogTintAlpha=${state.fogTintAlpha}]`,
    );
  }
}

/** Pure predicate form of {@link assertSafetyAboveFog} for the HUD and tests. */
export function isSafetyAboveFog(): boolean {
  return getLayerZIndex(SAFETY_LAYER_ID) > getLayerZIndex(FOG_LAYER_ID);
}

/** The eight layers must be a contiguous 0..7 range in strictly increasing order. */
export function isZOrderWellFormed(): boolean {
  if (MAP_LAYERS.length !== 8) return false;
  return MAP_LAYERS.every((item, index) => item.zIndex === index);
}
