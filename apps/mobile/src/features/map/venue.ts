/**
 * Offline Costinești venue bundle — local Section-7 adapter.
 *
 * `packages/shared/src/map` (S12) is not merged yet, so this module ships a
 * clean, self-contained copy of the Section 7.2 contract (venue centre, zone
 * polygons, named POIs with `is_safety_pin`, and the `venue_walk_edges`
 * pedestrian graph) so the Tab Hartă screen and its tests run standalone.
 *
 * When S12 lands, the screen can swap these constants for
 * `packages/shared/src/map` without changing any call site: the shapes match
 * the SPEC exactly.
 */

export type ZoneType = "stage" | "food" | "partner" | "beach" | "utility";

export type PoiCategory = "stage" | "food" | "safety" | "utility" | "partner" | "entrance";

export interface LatLng {
  readonly lat: number;
  readonly lng: number;
}

/** Section 7.2 canonical venue centre: Costinești Beach. */
export const VENUE_CENTER: LatLng = Object.freeze({ lat: 43.952, lng: 28.638 });

/** Locked MapLibre camera (Section 7.3 / Skill Block 4): flat, north-up. */
export const CAMERA_LOCK = Object.freeze({
  pitch: 0,
  bearing: 0,
  androidView: "texture" as const,
});

export interface VenueZone {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly zoneType: ZoneType;
  readonly center: LatLng;
  /** Closed GeoJSON-style ring (first point repeated at the end). */
  readonly polygon: readonly LatLng[];
}

export interface VenuePoi {
  readonly id: string;
  readonly zoneId: string;
  readonly slug: string;
  readonly name: string;
  readonly category: PoiCategory;
  readonly isSafetyPin: boolean;
  readonly position: LatLng;
  readonly walkNodeId: string;
}

export interface WalkEdge {
  readonly id: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly distanceM: number;
  readonly isAccessible: boolean;
}

function ringAround(center: LatLng, halfLat: number, halfLng: number): readonly LatLng[] {
  return Object.freeze([
    { lat: center.lat - halfLat, lng: center.lng - halfLng },
    { lat: center.lat - halfLat, lng: center.lng + halfLng },
    { lat: center.lat + halfLat, lng: center.lng + halfLng },
    { lat: center.lat + halfLat, lng: center.lng - halfLng },
    { lat: center.lat - halfLat, lng: center.lng - halfLng },
  ]);
}

export const VENUE_ZONES: readonly VenueZone[] = Object.freeze([
  {
    id: "zone-main-stage",
    slug: "main-stage",
    name: "Main Stage",
    zoneType: "stage",
    center: { lat: 43.9524, lng: 28.6382 },
    polygon: ringAround({ lat: 43.9524, lng: 28.6382 }, 0.0006, 0.0008),
  },
  {
    id: "zone-essence-stage",
    slug: "essence-stage",
    name: "Essence Stage",
    zoneType: "stage",
    center: { lat: 43.9531, lng: 28.6371 },
    polygon: ringAround({ lat: 43.9531, lng: 28.6371 }, 0.0005, 0.0006),
  },
  {
    id: "zone-trap-arena",
    slug: "trap-arena",
    name: "Trap Arena",
    zoneType: "stage",
    center: { lat: 43.9517, lng: 28.6394 },
    polygon: ringAround({ lat: 43.9517, lng: 28.6394 }, 0.0005, 0.0006),
  },
  {
    id: "zone-food-court",
    slug: "food-court",
    name: "Food Court",
    zoneType: "food",
    center: { lat: 43.9519, lng: 28.6375 },
    polygon: ringAround({ lat: 43.9519, lng: 28.6375 }, 0.0004, 0.0007),
  },
  {
    id: "zone-partner-row",
    slug: "partner-row",
    name: "Partner Row",
    zoneType: "partner",
    center: { lat: 43.9527, lng: 28.6389 },
    polygon: ringAround({ lat: 43.9527, lng: 28.6389 }, 0.0004, 0.0005),
  },
  {
    id: "zone-beach",
    slug: "beach-perimeter",
    name: "Plaja Costinești",
    zoneType: "beach",
    center: { lat: 43.9512, lng: 28.6382 },
    polygon: ringAround({ lat: 43.9512, lng: 28.6382 }, 0.0007, 0.0012),
  },
]);

/**
 * Named POIs. The five Section-7 safety & utility points
 * (`Medical`, `WC`, `Info`, `Apă`, `Exit`) carry `isSafetyPin: true` and are
 * the only pins pinned strictly above the fog at Z-5.
 */
export const VENUE_POIS: readonly VenuePoi[] = Object.freeze([
  {
    id: "poi-main-stage",
    zoneId: "zone-main-stage",
    slug: "main-stage",
    name: "Main Stage",
    category: "stage",
    isSafetyPin: false,
    position: { lat: 43.9524, lng: 28.6382 },
    walkNodeId: "n-main-stage",
  },
  {
    id: "poi-essence-stage",
    zoneId: "zone-essence-stage",
    slug: "essence-stage",
    name: "Essence Stage",
    category: "stage",
    isSafetyPin: false,
    position: { lat: 43.9531, lng: 28.6371 },
    walkNodeId: "n-essence-stage",
  },
  {
    id: "poi-food-court",
    zoneId: "zone-food-court",
    slug: "food-court",
    name: "Food Court",
    category: "food",
    isSafetyPin: false,
    position: { lat: 43.9519, lng: 28.6375 },
    walkNodeId: "n-food-court",
  },
  {
    id: "poi-medical",
    zoneId: "zone-beach",
    slug: "medical",
    name: "Medical",
    category: "safety",
    isSafetyPin: true,
    position: { lat: 43.9516, lng: 28.6386 },
    walkNodeId: "n-medical",
  },
  {
    id: "poi-wc",
    zoneId: "zone-food-court",
    slug: "wc",
    name: "WC",
    category: "utility",
    isSafetyPin: true,
    position: { lat: 43.9521, lng: 28.6369 },
    walkNodeId: "n-wc",
  },
  {
    id: "poi-info",
    zoneId: "zone-partner-row",
    slug: "info",
    name: "Info",
    category: "utility",
    isSafetyPin: true,
    position: { lat: 43.9528, lng: 28.6386 },
    walkNodeId: "n-info",
  },
  {
    id: "poi-water",
    zoneId: "zone-beach",
    slug: "water",
    name: "Apă",
    category: "utility",
    isSafetyPin: true,
    position: { lat: 43.9514, lng: 28.6377 },
    walkNodeId: "n-water",
  },
  {
    id: "poi-exit",
    zoneId: "zone-beach",
    slug: "exit",
    name: "Ieșire",
    category: "entrance",
    isSafetyPin: true,
    position: { lat: 43.9509, lng: 28.6395 },
    walkNodeId: "n-exit",
  },
]);

/**
 * Pedestrian `venue_walk_edges` graph. Distances are metres; the Dijkstra
 * solver treats every edge as bidirectional.
 */
export const VENUE_WALK_EDGES: readonly WalkEdge[] = Object.freeze([
  { id: "e1", fromNodeId: "n-main-stage", toNodeId: "n-food-court", distanceM: 90, isAccessible: true },
  { id: "e2", fromNodeId: "n-food-court", toNodeId: "n-wc", distanceM: 60, isAccessible: true },
  { id: "e3", fromNodeId: "n-main-stage", toNodeId: "n-essence-stage", distanceM: 130, isAccessible: true },
  { id: "e4", fromNodeId: "n-main-stage", toNodeId: "n-info", distanceM: 110, isAccessible: true },
  { id: "e5", fromNodeId: "n-info", toNodeId: "n-exit", distanceM: 170, isAccessible: true },
  { id: "e6", fromNodeId: "n-food-court", toNodeId: "n-water", distanceM: 80, isAccessible: true },
  { id: "e7", fromNodeId: "n-water", toNodeId: "n-medical", distanceM: 70, isAccessible: true },
  { id: "e8", fromNodeId: "n-medical", toNodeId: "n-exit", distanceM: 140, isAccessible: true },
  { id: "e9", fromNodeId: "n-essence-stage", toNodeId: "n-info", distanceM: 150, isAccessible: true },
]);

/** The five safety & utility POIs that must stay above the fog (Z-5 > Z-3). */
export const SAFETY_POIS: readonly VenuePoi[] = Object.freeze(
  VENUE_POIS.filter((poi) => poi.isSafetyPin),
);

export function getPoiById(poiId: string): VenuePoi | undefined {
  return VENUE_POIS.find((poi) => poi.id === poiId);
}

export function getPoiByNodeId(nodeId: string): VenuePoi | undefined {
  return VENUE_POIS.find((poi) => poi.walkNodeId === nodeId);
}
