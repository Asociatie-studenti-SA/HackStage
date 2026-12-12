// StageBuddy Tier 2 · Offline Costinesti venue bundle (docs/SPEC.md Section 7.2).
//
// Pure data + geometry helpers for the Harta tab. Everything here runs offline:
// zone polygons, named POIs (with is_safety_pin), and the weighted pedestrian
// walk graph that routing.ts turns into a Dijkstra `Traseu`. The same node ids,
// POIs and edge weights are mirrored by the Costinesti seed in
// supabase/migrations/20261212200000_tier2_map_and_friends.sql so the offline
// bundle and the venue-bundle Edge Function never drift.

/** Canonical venue center: Costinesti Beach (43.952 N, 28.638 E). */
export const VENUE_CENTER = Object.freeze({ lat: 43.952, lng: 28.638 });

/** POI categories, matching the `venue_pois.category` CHECK in the migration. */
export const POI_CATEGORIES = [
  "stage",
  "food",
  "safety",
  "utility",
  "partner",
  "entrance",
] as const;

export type PoiCategory = (typeof POI_CATEGORIES)[number];

export interface GeoPoint {
  readonly lat: number;
  readonly lng: number;
}

export interface VenueZone {
  readonly slug: string;
  readonly name: string;
  readonly zoneType: string;
  /** GeoJSON Polygon ring, closed (first coord repeated last), [lng, lat] order. */
  readonly polygon: ReadonlyArray<readonly [number, number]>;
  readonly center: GeoPoint;
}

export interface VenuePoi {
  readonly slug: string;
  readonly name: string;
  readonly zoneSlug: string;
  readonly category: PoiCategory;
  readonly isSafetyPin: boolean;
  readonly lat: number;
  readonly lng: number;
  /** Graph node this POI is anchored to (walk_node_id). */
  readonly walkNodeId: string;
}

export interface WalkEdge {
  readonly fromNodeId: string;
  readonly toNodeId: string;
  /** Great-circle distance in meters between the two node positions. */
  readonly distanceM: number;
  /** false for stairs / barriers excluded from accessible routing. */
  readonly isAccessible: boolean;
}

export interface WalkNode extends GeoPoint {
  readonly id: string;
}

const EARTH_RADIUS_M = 6_371_008.8;
const DEG_TO_RAD = Math.PI / 180;

/**
 * Great-circle (haversine) distance in meters. Stable and symmetric, so the
 * walk graph is undirected and route distances are reproducible across
 * platforms (no trigonometric drift beyond IEEE-754 rounding).
 */
export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLng = (b.lng - a.lng) * DEG_TO_RAD;
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

// ---------------------------------------------------------------------------
// Walk graph nodes. Coordinates fan out from VENUE_CENTER across the Costinesti
// beachfront: the seafront promenade (west -> east), the three stages to the
// north, the food court and partner strip to the south, plus the two gates.
// ---------------------------------------------------------------------------

const NODES: readonly WalkNode[] = [
  { id: "gate-north", lat: 43.95320, lng: 28.63760 },
  { id: "gate-south", lat: 43.95040, lng: 28.63880 },
  { id: "plaza-central", lat: 43.95200, lng: 28.63800 },
  { id: "promenade-west", lat: 43.95210, lng: 28.63600 },
  { id: "promenade-east", lat: 43.95190, lng: 28.64010 },
  { id: "stage-main", lat: 43.95300, lng: 28.63700 },
  { id: "stage-essence", lat: 43.95290, lng: 28.63920 },
  { id: "stage-trap", lat: 43.95250, lng: 28.63560 },
  { id: "food-court", lat: 43.95120, lng: 28.63720 },
  { id: "partner-strip", lat: 43.95100, lng: 28.63950 },
  { id: "medical-post", lat: 43.95240, lng: 28.63870 },
  { id: "wc-block", lat: 43.95150, lng: 28.63640 },
  { id: "info-point", lat: 43.95205, lng: 28.63805 },
  { id: "water-point", lat: 43.95180, lng: 28.63900 },
  { id: "beach-deck", lat: 43.95178, lng: 28.63912 },
];

export const WALK_NODES: ReadonlyArray<WalkNode> = Object.freeze(
  NODES.map((node) => Object.freeze({ ...node })),
);

const NODE_BY_ID = new Map<string, WalkNode>(WALK_NODES.map((node) => [node.id, node]));

/** Looks up a node position; throws on an unknown id so bad edges fail loudly. */
export function nodePosition(id: string): WalkNode {
  const node = NODE_BY_ID.get(id);
  if (node === undefined) {
    throw new Error(`venueData: unknown walk node "${id}"`);
  }
  return node;
}

// Undirected adjacency, declared once as node-id pairs. Each pair becomes a
// weighted edge whose distance is the haversine between its endpoints, so the
// seed SQL and the TS bundle agree by construction.
const EDGE_PAIRS: ReadonlyArray<readonly [string, string, boolean]> = [
  ["gate-north", "stage-main", true],
  ["gate-north", "plaza-central", true],
  ["plaza-central", "info-point", true],
  ["plaza-central", "promenade-west", true],
  ["plaza-central", "promenade-east", true],
  ["plaza-central", "food-court", true],
  ["plaza-central", "medical-post", true],
  ["promenade-west", "stage-trap", true],
  ["promenade-west", "wc-block", true],
  ["promenade-east", "stage-essence", true],
  ["promenade-east", "partner-strip", true],
  ["promenade-east", "water-point", true],
  ["stage-main", "stage-essence", true],
  ["stage-main", "stage-trap", true],
  ["stage-essence", "medical-post", true],
  ["medical-post", "water-point", true],
  ["food-court", "wc-block", true],
  ["food-court", "partner-strip", true],
  ["food-court", "gate-south", true],
  ["gate-south", "partner-strip", true],
  // Beach deck reached two ways: a long accessible ramp from the east promenade,
  // and a short set of stairs that wheelchair routing must avoid.
  ["promenade-east", "beach-deck", true],
  ["water-point", "beach-deck", false],
];

const NODE_IDS = new Set(WALK_NODES.map((node) => node.id));

export const WALK_EDGES: ReadonlyArray<WalkEdge> = Object.freeze(
  EDGE_PAIRS.filter(([from, to]) => NODE_IDS.has(from) && NODE_IDS.has(to)).map(
    ([fromNodeId, toNodeId, isAccessible]) =>
      Object.freeze({
        fromNodeId,
        toNodeId,
        distanceM:
          Math.round(haversineMeters(nodePosition(fromNodeId), nodePosition(toNodeId)) * 100) /
          100,
        isAccessible,
      }),
  ),
);

// ---------------------------------------------------------------------------
// Zones (GeoJSON polygons) and named POIs.
// ---------------------------------------------------------------------------

function squareRing(center: GeoPoint, halfLng: number, halfLat: number) {
  return [
    [center.lng - halfLng, center.lat - halfLat],
    [center.lng + halfLng, center.lat - halfLat],
    [center.lng + halfLng, center.lat + halfLat],
    [center.lng - halfLng, center.lat + halfLat],
    [center.lng - halfLng, center.lat - halfLat],
  ] as ReadonlyArray<readonly [number, number]>;
}

export const VENUE_ZONES: ReadonlyArray<VenueZone> = Object.freeze([
  {
    slug: "stages-north",
    name: "Scene principale",
    zoneType: "stage",
    center: { lat: 43.95285, lng: 28.63720 },
    polygon: squareRing({ lat: 43.95285, lng: 28.63720 }, 0.0022, 0.0009),
  },
  {
    slug: "food-court",
    name: "Zona Mancare & Bauturi",
    zoneType: "food",
    center: { lat: 43.95120, lng: 28.63720 },
    polygon: squareRing({ lat: 43.95120, lng: 28.63720 }, 0.0012, 0.0007),
  },
  {
    slug: "partner-strip",
    name: "Zona Parteneri",
    zoneType: "partner",
    center: { lat: 43.95100, lng: 28.63950 },
    polygon: squareRing({ lat: 43.95100, lng: 28.63950 }, 0.0012, 0.0006),
  },
  {
    slug: "beach-perimeter",
    name: "Plaja Costinesti",
    zoneType: "beach",
    center: VENUE_CENTER,
    polygon: squareRing(VENUE_CENTER, 0.0030, 0.0018),
  },
].map((zone) => Object.freeze({ ...zone, polygon: Object.freeze(zone.polygon) })));

export const VENUE_POIS: ReadonlyArray<VenuePoi> = Object.freeze(
  [
    {
      slug: "main-stage",
      name: "Main Stage",
      zoneSlug: "stages-north",
      category: "stage" as const,
      isSafetyPin: false,
      walkNodeId: "stage-main",
    },
    {
      slug: "essence-stage",
      name: "Essence Stage",
      zoneSlug: "stages-north",
      category: "stage" as const,
      isSafetyPin: false,
      walkNodeId: "stage-essence",
    },
    {
      slug: "trap-arena",
      name: "Trap Arena",
      zoneSlug: "stages-north",
      category: "stage" as const,
      isSafetyPin: false,
      walkNodeId: "stage-trap",
    },
    {
      slug: "food-court",
      name: "Food & Drinks",
      zoneSlug: "food-court",
      category: "food" as const,
      isSafetyPin: false,
      walkNodeId: "food-court",
    },
    {
      slug: "partner-zone",
      name: "Partner Zone",
      zoneSlug: "partner-strip",
      category: "partner" as const,
      isSafetyPin: false,
      walkNodeId: "partner-strip",
    },
    {
      slug: "gate-north",
      name: "Intrare Nord",
      zoneSlug: "beach-perimeter",
      category: "entrance" as const,
      isSafetyPin: false,
      walkNodeId: "gate-north",
    },
    {
      slug: "gate-south",
      name: "Intrare Sud",
      zoneSlug: "beach-perimeter",
      category: "entrance" as const,
      isSafetyPin: false,
      walkNodeId: "gate-south",
    },
    // Safety & Utility pins (is_safety_pin: true) — rendered above the fog.
    {
      slug: "medical",
      name: "Medical",
      zoneSlug: "stages-north",
      category: "safety" as const,
      isSafetyPin: true,
      walkNodeId: "medical-post",
    },
    {
      slug: "wc",
      name: "WC",
      zoneSlug: "food-court",
      category: "utility" as const,
      isSafetyPin: true,
      walkNodeId: "wc-block",
    },
    {
      slug: "info",
      name: "Info",
      zoneSlug: "beach-perimeter",
      category: "utility" as const,
      isSafetyPin: true,
      walkNodeId: "info-point",
    },
    {
      slug: "apa",
      name: "Apă",
      zoneSlug: "partner-strip",
      category: "utility" as const,
      isSafetyPin: true,
      walkNodeId: "water-point",
    },
    {
      slug: "exit",
      name: "Exit",
      zoneSlug: "beach-perimeter",
      category: "safety" as const,
      isSafetyPin: true,
      walkNodeId: "gate-south",
    },
  ].map((poi) => {
    const node = nodePosition(poi.walkNodeId);
    return Object.freeze({ ...poi, lat: node.lat, lng: node.lng });
  }),
);

/** POIs that must always render above the fog layer (Z-5, safety invariant). */
export const SAFETY_POIS: ReadonlyArray<VenuePoi> = Object.freeze(
  VENUE_POIS.filter((poi) => poi.isSafetyPin),
);

export const COSTINESTI_BUNDLE = Object.freeze({
  venueCenter: VENUE_CENTER,
  zones: VENUE_ZONES,
  pois: VENUE_POIS,
  walkNodes: WALK_NODES,
  walkEdges: WALK_EDGES,
});
