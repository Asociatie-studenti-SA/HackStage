/**
 * Offline-first StageBuddy Operations Console (/ops) store and domain logic.
 *
 * Covers three operational surfaces (docs/SPEC.md Sections 7.2, 10.2, 11):
 *   1. Venue Bundle zone/POI & walk-edge inspector + offline Dijkstra Traseu
 *   2. Food Safety Outbreak triage (Signals A/B/C), sabotage-guarded Stall Halt
 *      confirmation, and <= 4.0 C fridge-probe clearance reset
 *   3. Brand Partner Escrow & Vision audit ledger (T+24/48/72h, Art. 114 tax)
 *
 * Works 100% offline in sandbox mode when Supabase / AI-worker env vars are
 * unset, and falls back cleanly if live endpoints are unreachable.
 */

import { resolveRuntimeEnvConfig, type RuntimeEnvConfig } from "./studioApi.ts";
import type { AppRole, I18nText, Locale, WorkerMode } from "./types.ts";

export const OPS_ALLOWED_ROLES = ["wbt_ops", "admin"] as const;
export type OpsRole = (typeof OPS_ALLOWED_ROLES)[number];

export const MAX_CLEARANCE_TEMP_C = 4;
export const MIN_PHYSICAL_TEMP_C = -25;
export const WALK_SPEED_MPS = 1.25;

export function canAccessOps(role: AppRole | string | null | undefined): role is OpsRole {
  return role === "wbt_ops" || role === "admin";
}

/* -------------------------------------------------------------------------- */
/* Bilingual RO / EN Dictionary (Comma-below ONLY, zero Turkish cedillas)     */
/* -------------------------------------------------------------------------- */

export const OPS_COPY = {
  ro: {
    brandName: "StageBuddy Ops",
    brandTagline: "Consolă Operațională · Costinești 2026",
    navStudio: "Studio Swipe Deck",
    navDemo: "Oglindă Demo /demo",
    navOps: "Consolă Ops /ops",
    modeSandbox: "Mod Sandbox Offline",
    modeLive: "Mod Live Conectat",
    localeToggleLabel: "Limbă",
    themeLight: "Plum Editorial",
    themeNight: "Nocturn OLED",
    themeSunlight: "Mod Soare",
    roleLabel: "Rol activ",
    roleWbtOps: "WBT Ops",
    roleAdmin: "Admin",
    roleArtistManager: "Manager Artist (Blocat)",
    roleAttendee: "Participant (Blocat)",
    roleGateEyebrow: "ACCES RESTRICȚIONAT OPS",
    roleGateTitle: "Consola /ops este rezervată rolurilor WBT Ops și Admin",
    roleGateBody:
      "Conturile de participant sau manager artist nu pot opri standuri alimentare și nu pot elibera sume din escrow. Comută pe WBT Ops în modul sandbox.",
    roleGateCtaSwitch: "Autentifică ca WBT Ops (Sandbox)",
    roleGateCtaDemo: "Deschide Oglinda /demo",
    heroEyebrow: "STAGEBUDDY OPS · SANDBOX & LIVE READY",
    heroTitle: "Centru de comandă: Hartă, Siguranță Alimentară și Escrow",
    heroSubtitle:
      "Inspectează pachetul offline Costinești, confirmă opririle anti-sabotaj la standuri (resetare <= 4,0 °C) și auditează plățile de brand.",
    resetSandboxBtn: "Resetează consola sandbox",
    tabAll: "Toate panourile",
    tabVenue: "Venue Bundle",
    tabSafety: "Siguranță Alimentară",
    tabEscrow: "Escrow & Vision",
    kpiZonesPois: "Zone / POI-uri",
    kpiSafetyPins: "Pini Z-5 Siguranță",
    kpiHaltedStalls: "Standuri oprite",
    kpiEscrowLocked: "Escrow blocat",
    kpiEscrowSettled: "Escrow decontat",
    venueHeading: "1. Inspector Pachet Venue Costinești (Offline)",
    venueSubheading:
      "Poligoane de zonă, pini de siguranță Z-5 (deasupra ceții Z-3) și graful pietonal ponderat pentru trasee Dijkstra.",
    venueCenterLabel: "Centru canonic",
    venueFilterZone: "Zonă",
    venueFilterCategory: "Categorie",
    venueAllZones: "Toate zonele",
    venueAllCategories: "Toate categoriile",
    venueSafetyOnly: "Doar pini siguranță (Z-5)",
    venueAccessibleOnly: "Doar rute accesibile",
    venueMapTitle: "Hartă schematică offline",
    venueZonesTitle: "Zone GeoJSON",
    venuePoisTitle: "Puncte de interes (POI)",
    venueEdgesTitle: "Muchii pietonale (walk_edges)",
    venueRouteTitle: "Simulare Traseu Dijkstra (< 2 ms)",
    venueRouteFrom: "Plecare",
    venueRouteTo: "Destinație",
    venueRouteDistance: "Distanță",
    venueRouteTime: "Timp estimat",
    venueRouteSteps: "Noduri traseu",
    venueRouteBlocked: "Rută inaccesibilă cu filtrul curent",
    venueSafetyBadge: "Z-5 Deasupra Ceții",
    venueAccessibleBadge: "Accesibil",
    venueStairsBadge: "Scări (blocat scaun rulant)",
    safetyHeading: "2. Triaj Siguranță Alimentară (Semnale A / B / C)",
    safetySubheading:
      "Rapoarte unice per comandă QR scanată. Oprirea necesită confirmare explicită Ops (protecție anti-sabotaj), iar redeschiderea cere sondă <= 4,0 °C.",
    safetySignalA: "Semnal A · Binomial Exact",
    safetySignalB: "Semnal B · Poisson CUSUM",
    safetySignalC: "Semnal C · Fisher 2x2 Co-Expunere",
    safetyTriggered: "ACTIVAT",
    safetyNormal: "ÎN LIMITE",
    safetyReportsLabel: "Rapoarte distincte",
    safetyBaselineLabel: "Prag ambiental",
    safetyTriageBriefLabel: "Rezumat triaj fără PII (Medici + Inspector)",
    safetyStatusPending: "Triaj în așteptare",
    safetyStatusHalted: "OPRIT (HALTED)",
    safetyStatusCleared: "Redeschis (CLEARED)",
    safetyInitiateHalt: "Inițiază oprire stand",
    safetyConfirmTitle: "Confirmare explicită Ops (Gardă Anti-Sabotaj)",
    safetyConfirmHint:
      "Verifică semnalele A/B/C și confirmă că oprești vânzările pentru acest stand. Medici și Inspectorul vor fi notificați fără date personale.",
    safetyConfirmAction: "Confirmă Oprirea Standului (HALT)",
    safetyCancelAction: "Anulează",
    safetyClearanceTitle: "Resetare & Redeschidere (Sondă frigider <= 4,0 °C)",
    safetyProbeTempLabel: "Temperatură sondă (°C)",
    safetyProbePhotoLabel: "Referință foto sondă cu marcaj temporal",
    safetyClearAction: "Validează <= 4,0 °C și redeschide standul",
    safetyErrorTemp: "Temperatura sondei trebuie să fie între -25,0 °C și 4,0 °C.",
    safetyErrorPhoto: "Adaugă referința fotografiei cu marcaj temporal pentru redeschidere.",
    safetyErrorConfirm: "Confirmarea explicită Ops este obligatorie înainte de oprire.",
    safetyClearedSummary: "Redeschis la",
    escrowHeading: "3. Registru Audit Escrow & Vision (Colaborări)",
    escrowSubheading:
      "Verificări T+24h/48h/72h SHA-256, excludere competitori, DSA Art. 28 (18+), Legea 363/2007 (#publicitate) și reținere 10% Art. 114.",
    escrowFilterAll: "Toate",
    escrowFilterHold: "În așteptare / Hold",
    escrowFilterBlocked: "Blocate Vision/Legal",
    escrowFilterSettled: "Decontate",
    escrowSummaryLocked: "Total blocat în escrow",
    escrowSummarySettled: "Total decontat",
    escrowSummaryTax: "Impozit Art. 114 (10%)",
    escrowCompetitorCheck: "Excludere competitori",
    escrowDisclosureCheck: "#publicitate & Paid Flag",
    escrowDsaAgeCheck: "DSA Art. 28 (18+)",
    escrowGreenwashCheck: "Anti-greenwashing OUG 18/2026",
    escrowCnaNotice: "Aviz CNA 116/2026 (>= 100K)",
    escrowPass: "CONFORM",
    escrowFail: "BLOCAT",
    escrowGrossLabel: "Brut",
    escrowTaxLabel: "Reținere 10%",
    escrowNetLabel: "Net de plată",
    escrowSnapshotsTitle: "Persistență SHA-256 (T+24h / T+48h / T+72h)",
    escrowApproveBtn: "Eliberează și decontează",
    escrowHoldBtn: "Pune în Hold audit",
    escrowBlockBtn: "Blochează neconform",
    escrowComplianceBlockedError:
      "Decontarea este blocată: un control Vision, DSA 18+, #publicitate sau persistență SHA-256 a eșuat.",
    auditLogTitle: "Jurnal acțiuni Ops (sesiune curentă)",
    auditLogEmpty: "Nicio acțiune operațională executată încă în această sesiune.",
  },
  en: {
    brandName: "StageBuddy Ops",
    brandTagline: "Operations Console · Costinesti 2026",
    navStudio: "Studio Swipe Deck",
    navDemo: "Judge Mirror /demo",
    navOps: "Ops Console /ops",
    modeSandbox: "Offline Sandbox Mode",
    modeLive: "Live Connected Mode",
    localeToggleLabel: "Language",
    themeLight: "Plum Editorial",
    themeNight: "Night OLED",
    themeSunlight: "Sunlight HBM",
    roleLabel: "Active role",
    roleWbtOps: "WBT Ops",
    roleAdmin: "Admin",
    roleArtistManager: "Artist Manager (Blocked)",
    roleAttendee: "Attendee (Blocked)",
    roleGateEyebrow: "OPS ROLE-GATED WORKSPACE",
    roleGateTitle: "The /ops console is restricted to WBT Ops and Admin roles",
    roleGateBody:
      "Attendee and Artist Manager accounts cannot halt food stalls or release campaign escrow. Switch to WBT Ops in sandbox mode.",
    roleGateCtaSwitch: "Sign in as WBT Ops (Sandbox)",
    roleGateCtaDemo: "Open Judge Mirror /demo",
    heroEyebrow: "STAGEBUDDY OPS · SANDBOX & LIVE READY",
    heroTitle: "Operations Command: Venue Bundle, Food Safety & Escrow",
    heroSubtitle:
      "Inspect the offline Costinesti bundle, confirm sabotage-guarded stall halts (<= 4.0 C clearance), and audit brand escrow payouts.",
    resetSandboxBtn: "Reset sandbox console",
    tabAll: "All Panels",
    tabVenue: "Venue Bundle",
    tabSafety: "Food Safety",
    tabEscrow: "Escrow & Vision",
    kpiZonesPois: "Zones / POIs",
    kpiSafetyPins: "Z-5 Safety Pins",
    kpiHaltedStalls: "Halted Stalls",
    kpiEscrowLocked: "Escrow Locked",
    kpiEscrowSettled: "Escrow Settled",
    venueHeading: "1. Costinesti Venue Bundle Inspector (Offline)",
    venueSubheading:
      "Zone polygons, Z-5 safety pins (always above Z-3 fog), and weighted walk edges powering offline Dijkstra routing.",
    venueCenterLabel: "Canonical center",
    venueFilterZone: "Zone",
    venueFilterCategory: "Category",
    venueAllZones: "All zones",
    venueAllCategories: "All categories",
    venueSafetyOnly: "Safety pins only (Z-5)",
    venueAccessibleOnly: "Accessible edges only",
    venueMapTitle: "Offline schematic map",
    venueZonesTitle: "GeoJSON Zones",
    venuePoisTitle: "Points of Interest (POI)",
    venueEdgesTitle: "Walk Edges (walk_edges)",
    venueRouteTitle: "Dijkstra Traseu Preview (< 2 ms)",
    venueRouteFrom: "From",
    venueRouteTo: "To",
    venueRouteDistance: "Distance",
    venueRouteTime: "Est. walk",
    venueRouteSteps: "Path nodes",
    venueRouteBlocked: "No route available under current filter",
    venueSafetyBadge: "Z-5 Above Fog",
    venueAccessibleBadge: "Accessible",
    venueStairsBadge: "Stairs (wheelchair blocked)",
    safetyHeading: "2. Food Safety Outbreak Triage (Signals A / B / C)",
    safetySubheading:
      "1 report per scanned QR order. Halting requires explicit Ops confirmation (anti-sabotage guard), and reopening requires a <= 4.0 C probe.",
    safetySignalA: "Signal A · Exact Binomial",
    safetySignalB: "Signal B · Poisson CUSUM",
    safetySignalC: "Signal C · Fisher 2x2 Co-Exposure",
    safetyTriggered: "TRIGGERED",
    safetyNormal: "NOMINAL",
    safetyReportsLabel: "Distinct reporters",
    safetyBaselineLabel: "Ambient baseline",
    safetyTriageBriefLabel: "PII-stripped triage brief (Medics + Inspector)",
    safetyStatusPending: "Triage Pending",
    safetyStatusHalted: "HALTED",
    safetyStatusCleared: "Reopened (CLEARED)",
    safetyInitiateHalt: "Initiate Stall Halt",
    safetyConfirmTitle: "Explicit Ops Confirmation (Sabotage Guard)",
    safetyConfirmHint:
      "Review Signals A/B/C and confirm halting sales for this stall. Festival Medics and the Food Safety Inspector are alerted with zero PII.",
    safetyConfirmAction: "Confirm Stall Halt (HALT)",
    safetyCancelAction: "Cancel",
    safetyClearanceTitle: "Clearance Reset (<= 4.0 C Fridge Probe)",
    safetyProbeTempLabel: "Probe temperature (C)",
    safetyProbePhotoLabel: "Timestamped probe photo ref",
    safetyClearAction: "Verify <= 4.0 C & Reopen Stall",
    safetyErrorTemp: "Probe temperature must be between -25.0 C and 4.0 C.",
    safetyErrorPhoto: "Provide a timestamped probe photo reference to reopen.",
    safetyErrorConfirm: "Explicit Ops confirmation is required before halting a stall.",
    safetyClearedSummary: "Cleared at",
    escrowHeading: "3. Brand Partner Escrow & Vision Audit Ledger",
    escrowSubheading:
      "T+24h/48h/72h SHA-256 persistence checks, competitor-exclusion Vision guard, DSA Art. 28 (18+), Law 363/2007 (#publicitate), and Art. 114 10% tax.",
    escrowFilterAll: "All",
    escrowFilterHold: "Pending / Hold",
    escrowFilterBlocked: "Blocked Vision/Legal",
    escrowFilterSettled: "Settled",
    escrowSummaryLocked: "Total Escrow Locked",
    escrowSummarySettled: "Total Settled",
    escrowSummaryTax: "Art. 114 Tax (10%)",
    escrowCompetitorCheck: "Competitor exclusion",
    escrowDisclosureCheck: "#publicitate & Paid Flag",
    escrowDsaAgeCheck: "DSA Art. 28 (18+)",
    escrowGreenwashCheck: "Anti-greenwash OUG 18/2026",
    escrowCnaNotice: "CNA 116/2026 Notice (>= 100K)",
    escrowPass: "PASS",
    escrowFail: "BLOCKED",
    escrowGrossLabel: "Gross",
    escrowTaxLabel: "10% Tax",
    escrowNetLabel: "Net Payout",
    escrowSnapshotsTitle: "SHA-256 Persistence (T+24h / T+48h / T+72h)",
    escrowApproveBtn: "Release & Settle",
    escrowHoldBtn: "Hold for Review",
    escrowBlockBtn: "Block Violation",
    escrowComplianceBlockedError:
      "Settlement blocked: a Vision, DSA 18+, #publicitate, or SHA-256 persistence check failed.",
    auditLogTitle: "Ops Action Audit Log (current session)",
    auditLogEmpty: "No operational actions recorded in this session yet.",
  },
} as const;

export type OpsCopy = (typeof OPS_COPY)["ro"] | (typeof OPS_COPY)["en"];

export function getOpsCopy(locale: Locale): OpsCopy {
  return locale === "en" ? OPS_COPY.en : OPS_COPY.ro;
}

/* -------------------------------------------------------------------------- */
/* 1. Offline Costinesti Venue Bundle (1:1 parity with packages/shared/src/map)*/
/* -------------------------------------------------------------------------- */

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

export interface OpsVenueZone {
  readonly slug: string;
  readonly name: string;
  readonly zoneType: string;
  readonly polygon: ReadonlyArray<readonly [number, number]>;
  readonly center: GeoPoint;
}

export interface OpsVenuePoi {
  readonly slug: string;
  readonly name: string;
  readonly zoneSlug: string;
  readonly category: PoiCategory;
  readonly isSafetyPin: boolean;
  readonly lat: number;
  readonly lng: number;
  readonly walkNodeId: string;
}

export interface OpsWalkNode extends GeoPoint {
  readonly id: string;
}

export interface OpsWalkEdge {
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly distanceM: number;
  readonly isAccessible: boolean;
}

export interface OpsVenueBundle {
  readonly venueCenter: GeoPoint;
  readonly zones: ReadonlyArray<OpsVenueZone>;
  readonly pois: ReadonlyArray<OpsVenuePoi>;
  readonly walkNodes: ReadonlyArray<OpsWalkNode>;
  readonly walkEdges: ReadonlyArray<OpsWalkEdge>;
}

const EARTH_RADIUS_M = 6_371_008.8;
const DEG_TO_RAD = Math.PI / 180;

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

export const VENUE_CENTER: GeoPoint = Object.freeze({ lat: 43.952, lng: 28.638 });

const WALK_NODES: ReadonlyArray<OpsWalkNode> = Object.freeze(
  [
    { id: "gate-north", lat: 43.9532, lng: 28.6376 },
    { id: "gate-south", lat: 43.9504, lng: 28.6388 },
    { id: "plaza-central", lat: 43.952, lng: 28.638 },
    { id: "promenade-west", lat: 43.9521, lng: 28.636 },
    { id: "promenade-east", lat: 43.9519, lng: 28.6401 },
    { id: "stage-main", lat: 43.953, lng: 28.637 },
    { id: "stage-essence", lat: 43.9529, lng: 28.6392 },
    { id: "stage-trap", lat: 43.9525, lng: 28.6356 },
    { id: "food-court", lat: 43.9512, lng: 28.6372 },
    { id: "partner-strip", lat: 43.951, lng: 28.6395 },
    { id: "medical-post", lat: 43.9524, lng: 28.6387 },
    { id: "wc-block", lat: 43.9515, lng: 28.6364 },
    { id: "info-point", lat: 43.95205, lng: 28.63805 },
    { id: "water-point", lat: 43.9518, lng: 28.639 },
    { id: "beach-deck", lat: 43.95178, lng: 28.63912 },
  ].map((node) => Object.freeze({ ...node })),
);

const NODE_BY_ID = new Map<string, OpsWalkNode>(WALK_NODES.map((n) => [n.id, n]));

function requireNode(id: string): OpsWalkNode {
  const node = NODE_BY_ID.get(id);
  if (!node) {
    throw new Error(`opsStore: unknown walk node "${id}"`);
  }
  return node;
}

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
  ["promenade-east", "beach-deck", true],
  ["water-point", "beach-deck", false],
];

const WALK_EDGES: ReadonlyArray<OpsWalkEdge> = Object.freeze(
  EDGE_PAIRS.map(([fromNodeId, toNodeId, isAccessible]) =>
    Object.freeze({
      fromNodeId,
      toNodeId,
      distanceM:
        Math.round(haversineMeters(requireNode(fromNodeId), requireNode(toNodeId)) * 100) / 100,
      isAccessible,
    }),
  ),
);

function squareRing(
  center: GeoPoint,
  halfLng: number,
  halfLat: number,
): ReadonlyArray<readonly [number, number]> {
  return Object.freeze([
    Object.freeze([center.lng - halfLng, center.lat - halfLat] as const),
    Object.freeze([center.lng + halfLng, center.lat - halfLat] as const),
    Object.freeze([center.lng + halfLng, center.lat + halfLat] as const),
    Object.freeze([center.lng - halfLng, center.lat + halfLat] as const),
    Object.freeze([center.lng - halfLng, center.lat - halfLat] as const),
  ]);
}

const VENUE_ZONES: ReadonlyArray<OpsVenueZone> = Object.freeze(
  [
    {
      slug: "stages-north",
      name: "Scene principale",
      zoneType: "stage",
      center: Object.freeze({ lat: 43.95285, lng: 28.6372 }),
      polygon: squareRing({ lat: 43.95285, lng: 28.6372 }, 0.0022, 0.0009),
    },
    {
      slug: "food-court",
      name: "Zona Mancare & Bauturi",
      zoneType: "food",
      center: Object.freeze({ lat: 43.9512, lng: 28.6372 }),
      polygon: squareRing({ lat: 43.9512, lng: 28.6372 }, 0.0012, 0.0007),
    },
    {
      slug: "partner-strip",
      name: "Zona Parteneri",
      zoneType: "partner",
      center: Object.freeze({ lat: 43.951, lng: 28.6395 }),
      polygon: squareRing({ lat: 43.951, lng: 28.6395 }, 0.0012, 0.0006),
    },
    {
      slug: "beach-perimeter",
      name: "Plaja Costinesti",
      zoneType: "beach",
      center: VENUE_CENTER,
      polygon: squareRing(VENUE_CENTER, 0.003, 0.0018),
    },
  ].map((zone) => Object.freeze(zone)),
);

const VENUE_POIS: ReadonlyArray<OpsVenuePoi> = Object.freeze(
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
    const node = requireNode(poi.walkNodeId);
    return Object.freeze({ ...poi, lat: node.lat, lng: node.lng });
  }),
);

export const OPS_VENUE_BUNDLE: OpsVenueBundle = Object.freeze({
  venueCenter: VENUE_CENTER,
  zones: VENUE_ZONES,
  pois: VENUE_POIS,
  walkNodes: WALK_NODES,
  walkEdges: WALK_EDGES,
});

export interface VenueFilterOptions {
  readonly zoneSlug?: string | "all";
  readonly category?: PoiCategory | "all";
  readonly safetyOnly?: boolean;
  readonly accessibleOnly?: boolean;
}

export function filterVenueBundle(
  bundle: OpsVenueBundle,
  options: VenueFilterOptions = {},
): {
  readonly pois: readonly OpsVenuePoi[];
  readonly edges: readonly OpsWalkEdge[];
} {
  const zoneSlug = options.zoneSlug ?? "all";
  const category = options.category ?? "all";
  const safetyOnly = Boolean(options.safetyOnly);
  const accessibleOnly = Boolean(options.accessibleOnly);

  const pois = bundle.pois.filter((poi) => {
    if (zoneSlug !== "all" && poi.zoneSlug !== zoneSlug) return false;
    if (category !== "all" && poi.category !== category) return false;
    if (safetyOnly && !poi.isSafetyPin) return false;
    return true;
  });

  const activeNodeIds =
    zoneSlug === "all" && category === "all" && !safetyOnly
      ? null
      : new Set(pois.map((poi) => poi.walkNodeId));

  const edges = bundle.walkEdges.filter((edge) => {
    if (accessibleOnly && !edge.isAccessible) return false;
    if (activeNodeIds && !activeNodeIds.has(edge.fromNodeId) && !activeNodeIds.has(edge.toNodeId)) {
      return false;
    }
    return true;
  });

  return { pois, edges };
}

export interface WalkRouteResult {
  readonly reachable: boolean;
  readonly nodeIds: readonly string[];
  readonly distanceM: number;
  readonly walkMinutes: number;
  readonly usedStairs: boolean;
}

export function computeShortestWalkRoute(
  bundle: OpsVenueBundle,
  fromNodeId: string,
  toNodeId: string,
  options: { readonly accessibleOnly?: boolean } = {},
): WalkRouteResult {
  const accessibleOnly = Boolean(options.accessibleOnly);
  const nodeExists = (id: string) => bundle.walkNodes.some((n) => n.id === id);

  if (!nodeExists(fromNodeId) || !nodeExists(toNodeId)) {
    return {
      reachable: false,
      nodeIds: [],
      distanceM: 0,
      walkMinutes: 0,
      usedStairs: false,
    };
  }

  if (fromNodeId === toNodeId) {
    return {
      reachable: true,
      nodeIds: [fromNodeId],
      distanceM: 0,
      walkMinutes: 0,
      usedStairs: false,
    };
  }

  const adj = new Map<string, Array<{ to: string; weight: number; isAccessible: boolean }>>();
  for (const node of bundle.walkNodes) {
    adj.set(node.id, []);
  }
  for (const edge of bundle.walkEdges) {
    if (accessibleOnly && !edge.isAccessible) continue;
    adj.get(edge.fromNodeId)?.push({
      to: edge.toNodeId,
      weight: edge.distanceM,
      isAccessible: edge.isAccessible,
    });
    adj.get(edge.toNodeId)?.push({
      to: edge.fromNodeId,
      weight: edge.distanceM,
      isAccessible: edge.isAccessible,
    });
  }

  const dist = new Map<string, number>();
  const prev = new Map<string, { nodeId: string; isAccessible: boolean }>();
  const unvisited = new Set<string>(bundle.walkNodes.map((n) => n.id));

  for (const id of unvisited) {
    dist.set(id, Infinity);
  }
  dist.set(fromNodeId, 0);

  while (unvisited.size > 0) {
    let current: string | null = null;
    let bestDist = Infinity;
    for (const candidate of unvisited) {
      const candidateDist = dist.get(candidate) ?? Infinity;
      if (candidateDist < bestDist) {
        bestDist = candidateDist;
        current = candidate;
      }
    }

    if (current === null || !Number.isFinite(bestDist) || current === toNodeId) {
      break;
    }

    unvisited.delete(current);
    const neighbors = adj.get(current) ?? [];
    for (const neighbor of neighbors) {
      if (!unvisited.has(neighbor.to)) continue;
      const alt = bestDist + neighbor.weight;
      if (alt < (dist.get(neighbor.to) ?? Infinity)) {
        dist.set(neighbor.to, alt);
        prev.set(neighbor.to, { nodeId: current, isAccessible: neighbor.isAccessible });
      }
    }
  }

  const totalDist = dist.get(toNodeId) ?? Infinity;
  if (!Number.isFinite(totalDist)) {
    return {
      reachable: false,
      nodeIds: [],
      distanceM: 0,
      walkMinutes: 0,
      usedStairs: false,
    };
  }

  const path: string[] = [];
  let usedStairs = false;
  let cursor: string | undefined = toNodeId;
  while (cursor) {
    path.unshift(cursor);
    const step = prev.get(cursor);
    if (!step) break;
    if (!step.isAccessible) usedStairs = true;
    cursor = step.nodeId;
  }

  const roundedM = Math.round(totalDist * 10) / 10;
  const walkMinutes = Math.max(1, Math.round(roundedM / WALK_SPEED_MPS / 60));

  return {
    reachable: true,
    nodeIds: path,
    distanceM: roundedM,
    walkMinutes,
    usedStairs,
  };
}

/* -------------------------------------------------------------------------- */
/* 2. Food Safety Outbreak Triage, Stall Halt Confirmation & <=4C Clearance   */
/* -------------------------------------------------------------------------- */

export type OutbreakSeverity = "RED" | "AMBER" | "MONITOR";
export type StallSafetyStatus = "TRIAGE_PENDING" | "HALTED" | "CLEARED";

export interface FoodSafetyStallAlert {
  readonly id: string;
  readonly vendorId: string;
  readonly vendorName: string;
  readonly zoneSlug: string;
  readonly skuName: string;
  readonly severity: OutbreakSeverity;
  readonly status: StallSafetyStatus;
  readonly distinctReporters: number;
  readonly totalCompletedOrders: number;
  readonly ambientTempC: number;
  readonly baselineRate: number;
  readonly signalA: {
    readonly triggered: boolean;
    readonly pValue: number;
    readonly thresholdLabel: string;
  };
  readonly signalB: {
    readonly triggered: boolean;
    readonly cusumScore: number;
    readonly threshold: number;
  };
  readonly signalC: {
    readonly triggered: boolean;
    readonly relativeRisk: number;
    readonly fisherPValue: number;
    readonly suspectSku: string;
  };
  readonly triageBrief: I18nText;
  readonly haltedAt: string | null;
  readonly haltedByRole: OpsRole | null;
  readonly haltReason: string | null;
  readonly medicsAlerted: boolean;
  readonly inspectorAlerted: boolean;
  readonly clearedAt: string | null;
  readonly clearedByRole: OpsRole | null;
  readonly clearedTempC: number | null;
  readonly probePhotoRef: string | null;
}

export interface OpsAuditEntry {
  readonly id: string;
  readonly timestamp: string;
  readonly category: "SAFETY" | "ESCROW";
  readonly targetId: string;
  readonly action: string;
  readonly actorRole: OpsRole;
  readonly detail: I18nText;
}

export function createInitialSafetyAlerts(): FoodSafetyStallAlert[] {
  return [
    {
      id: "alert-stall-crispy",
      vendorId: "vendor-grill-crispy",
      vendorName: "Grill & Crispy Beach",
      zoneSlug: "food-court",
      skuName: "Crispy Chicken & Mayo",
      severity: "RED",
      status: "TRIAGE_PENDING",
      distinctReporters: 5,
      totalCompletedOrders: 52,
      ambientTempC: 35,
      baselineRate: 0.01,
      signalA: {
        triggered: true,
        pValue: 0.00018,
        thresholdLabel: ">= 5 / 52 (1.0% @ 35 C)",
      },
      signalB: {
        triggered: true,
        cusumScore: 5.4,
        threshold: 4.0,
      },
      signalC: {
        triggered: true,
        relativeRisk: 26.48,
        fisherPValue: 0.0004,
        suspectSku: "Crispy Chicken & Mayo",
      },
      triageBrief: {
        ro: "5 rapoarte distincte post-QR (+1h/+6h) cu greață legate de lotul Crispy Chicken & Mayo. Zero PII inclus. Recomandare: confirmare oprire stand + verificare sondă <= 4,0 °C.",
        en: "5 distinct post-QR (+1h/+6h) nausea reports linked to Crispy Chicken & Mayo. Zero PII included. Recommendation: confirm stall halt + <= 4.0 C probe check.",
      },
      haltedAt: null,
      haltedByRole: null,
      haltReason: null,
      medicsAlerted: false,
      inspectorAlerted: false,
      clearedAt: null,
      clearedByRole: null,
      clearedTempC: null,
      probePhotoRef: null,
    },
    {
      id: "alert-stall-limonada",
      vendorId: "vendor-fresh-limonada",
      vendorName: "Fresh Limonadă Bar",
      zoneSlug: "food-court",
      skuName: "Limonadă Mentă 500ml",
      severity: "MONITOR",
      status: "TRIAGE_PENDING",
      distinctReporters: 2,
      totalCompletedOrders: 190,
      ambientTempC: 35,
      baselineRate: 0.01,
      signalA: {
        triggered: false,
        pValue: 0.568,
        thresholdLabel: "< 5 / 190 (1.0% @ 35 C)",
      },
      signalB: {
        triggered: false,
        cusumScore: 1.1,
        threshold: 4.0,
      },
      signalC: {
        triggered: false,
        relativeRisk: 1.12,
        fisherPValue: 0.74,
        suspectSku: "Limonadă Mentă 500ml",
      },
      triageBrief: {
        ro: "Volum mare de băuturi în caniculă (35 °C). Pragul Binomial ajustat suprimă alarmele false; garda anti-sabotaj menține standul activ.",
        en: "High drink volume during 35 C heatwave. Adjusted Binomial baseline suppresses false alarms; sabotage guard keeps stall open.",
      },
      haltedAt: null,
      haltedByRole: null,
      haltReason: null,
      medicsAlerted: false,
      inspectorAlerted: false,
      clearedAt: null,
      clearedByRole: null,
      clearedTempC: null,
      probePhotoRef: null,
    },
    {
      id: "alert-stall-poke",
      vendorId: "vendor-sushi-ponton",
      vendorName: "Sushi & Poke Ponton",
      zoneSlug: "partner-strip",
      skuName: "Salmon Poke Bowl",
      severity: "AMBER",
      status: "HALTED",
      distinctReporters: 3,
      totalCompletedOrders: 48,
      ambientTempC: 34,
      baselineRate: 0.005,
      signalA: {
        triggered: true,
        pValue: 0.0019,
        thresholdLabel: ">= 3 / 48 (0.5%)",
      },
      signalB: {
        triggered: true,
        cusumScore: 4.3,
        threshold: 4.0,
      },
      signalC: {
        triggered: true,
        relativeRisk: 11.4,
        fisherPValue: 0.009,
        suspectSku: "Salmon Poke Bowl",
      },
      triageBrief: {
        ro: "Stand oprit preventiv după derivă termică la frigider (7,8 °C). Așteaptă probă foto cu sondă <= 4,0 °C pentru redeschidere.",
        en: "Stall preventively halted after fridge thermal drift (7.8 C). Awaiting timestamped <= 4.0 C probe photo for clearance.",
      },
      haltedAt: "2026-07-12T18:10:00Z",
      haltedByRole: "wbt_ops",
      haltReason: "Signal A+B+C triggered; cold-chain check",
      medicsAlerted: true,
      inspectorAlerted: true,
      clearedAt: null,
      clearedByRole: null,
      clearedTempC: null,
      probePhotoRef: null,
    },
  ];
}

/* -------------------------------------------------------------------------- */
/* 3. Brand Partner Escrow & Vision Audit Ledger                              */
/* -------------------------------------------------------------------------- */

export type EscrowPlatform = "TikTok" | "Instagram Reels" | "YouTube Shorts";
export type EscrowStatus =
  | "CLAIM_ACTIVE_24H"
  | "VISION_PENDING"
  | "VISION_BLOCKED"
  | "ESCROW_HOLD"
  | "SETTLED";
export type PayoutRail =
  | "WRISTBAND_CLOUD_POCKET"
  | "IBAN_ART114_INDIVIDUAL"
  | "IBAN_PFA_SRL_B2B";

export interface PersistenceSnapshot {
  readonly checkpoint: "T+24h" | "T+48h" | "T+72h";
  readonly sha256Prefix: string;
  readonly views: number;
  readonly intact: boolean;
}

export interface EscrowAuditEntry {
  readonly id: string;
  readonly campaignId: string;
  readonly brandName: string;
  readonly platform: EscrowPlatform;
  readonly creatorHandle: string;
  readonly creatorFollowers: number;
  readonly status: EscrowStatus;
  readonly payoutRail: PayoutRail;
  readonly grossAmountBani: number;
  readonly isAlcoholCampaign: boolean;
  readonly competitorExclusionOk: boolean;
  readonly detectedBrands: readonly string[];
  readonly greenwashingDetected: boolean;
  readonly disclosureOk: boolean;
  readonly dsaAgeVerified: boolean;
  readonly cna116NoticeRequired: boolean;
  readonly cna116NoticeAccepted: boolean;
  readonly persistenceSnapshots: readonly PersistenceSnapshot[];
  readonly auditNote: I18nText;
  readonly settledAt: string | null;
  readonly auditedByRole: OpsRole | null;
}

export interface EscrowTaxBreakdown {
  readonly grossBani: number;
  readonly taxBani: number;
  readonly netBani: number;
  readonly taxRatePct: number;
}

export function computeEscrowTaxBreakdown(
  grossAmountBani: number,
  payoutRail: PayoutRail,
): EscrowTaxBreakdown {
  const safeGross = Number.isFinite(grossAmountBani) && grossAmountBani > 0 ? Math.round(grossAmountBani) : 0;
  if (payoutRail === "IBAN_ART114_INDIVIDUAL") {
    const taxBani = Math.round(safeGross * 0.1);
    return {
      grossBani: safeGross,
      taxBani,
      netBani: safeGross - taxBani,
      taxRatePct: 10,
    };
  }
  return {
    grossBani: safeGross,
    taxBani: 0,
    netBani: safeGross,
    taxRatePct: 0,
  };
}

export function formatRonFromBani(bani: number, locale: Locale): string {
  const value = (Number.isFinite(bani) ? bani : 0) / 100;
  const formatted = value.toFixed(2);
  return `${locale === "ro" ? formatted.replace(".", ",") : formatted} RON`;
}

export function createInitialEscrowLedger(): EscrowAuditEntry[] {
  return [
    {
      id: "escrow-bt-01",
      campaignId: "cmp-bt-festival",
      brandName: "Banca Transilvania (BT)",
      platform: "TikTok",
      creatorHandle: "@alex.costinesti",
      creatorFollowers: 142_000,
      status: "ESCROW_HOLD",
      payoutRail: "IBAN_ART114_INDIVIDUAL",
      grossAmountBani: 150_000, // 1,500.00 RON
      isAlcoholCampaign: false,
      competitorExclusionOk: true,
      detectedBrands: ["Banca Transilvania"],
      greenwashingDetected: false,
      disclosureOk: true,
      dsaAgeVerified: true,
      cna116NoticeRequired: true,
      cna116NoticeAccepted: true,
      persistenceSnapshots: [
        { checkpoint: "T+24h", sha256Prefix: "sha256:9f4a...c21e", views: 34_200, intact: true },
        { checkpoint: "T+48h", sha256Prefix: "sha256:9f4a...c21e", views: 58_900, intact: true },
        { checkpoint: "T+72h", sha256Prefix: "sha256:9f4a...c21e", views: 74_100, intact: true },
      ],
      auditNote: {
        ro: "Persistență T+72h confirmată, #publicitate prezent upfront, aviz CNA 116/2026 semnat. Gata pentru eliberare (10% Art. 114).",
        en: "T+72h persistence verified, upfront #publicitate present, CNA 116/2026 notice accepted. Ready for settlement (10% Art. 114).",
      },
      settledAt: null,
      auditedByRole: null,
    },
    {
      id: "escrow-ursus-02",
      campaignId: "cmp-ursus-18plus",
      brandName: "Ursus (18+)",
      platform: "Instagram Reels",
      creatorHandle: "@mihai.vibe",
      creatorFollowers: 28_500,
      status: "VISION_BLOCKED",
      payoutRail: "WRISTBAND_CLOUD_POCKET",
      grossAmountBani: 80_000, // 800.00 RON
      isAlcoholCampaign: true,
      competitorExclusionOk: false,
      detectedBrands: ["Ursus", "Competitor Lager Logo"],
      greenwashingDetected: false,
      disclosureOk: true,
      dsaAgeVerified: true,
      cna116NoticeRequired: false,
      cna116NoticeAccepted: false,
      persistenceSnapshots: [
        { checkpoint: "T+24h", sha256Prefix: "sha256:4b12...88a0", views: 19_400, intact: true },
      ],
      auditNote: {
        ro: "Vision OCR a detectat un logo concurent de bere în cadru (00:07). Decontarea rămâne blocată până la re-montaj.",
        en: "Vision OCR detected a rival beer logo at 00:07. Settlement remains blocked pending recut.",
      },
      settledAt: null,
      auditedByRole: null,
    },
    {
      id: "escrow-coke-03",
      campaignId: "cmp-coca-cola",
      brandName: "Coca-Cola",
      platform: "YouTube Shorts",
      creatorHandle: "@elena.shorts",
      creatorFollowers: 44_000,
      status: "SETTLED",
      payoutRail: "WRISTBAND_CLOUD_POCKET",
      grossAmountBani: 100_000, // 1,000.00 RON
      isAlcoholCampaign: false,
      competitorExclusionOk: true,
      detectedBrands: ["Coca-Cola"],
      greenwashingDetected: false,
      disclosureOk: true,
      dsaAgeVerified: true,
      cna116NoticeRequired: false,
      cna116NoticeAccepted: false,
      persistenceSnapshots: [
        { checkpoint: "T+24h", sha256Prefix: "sha256:7d88...11f3", views: 41_000, intact: true },
        { checkpoint: "T+48h", sha256Prefix: "sha256:7d88...11f3", views: 53_600, intact: true },
        { checkpoint: "T+72h", sha256Prefix: "sha256:7d88...11f3", views: 61_200, intact: true },
      ],
      auditNote: {
        ro: "Decontat în Cloud Pocket Brățară (0,00 RON comision) după validarea T+72h și hasPaidProductPlacement=true.",
        en: "Settled to Wristband Cloud Pocket (0.00 RON fee) after T+72h persistence and hasPaidProductPlacement=true.",
      },
      settledAt: "2026-07-12T16:40:00Z",
      auditedByRole: "wbt_ops",
    },
    {
      id: "escrow-lidl-04",
      campaignId: "cmp-lidl-fresh",
      brandName: "Lidl",
      platform: "TikTok",
      creatorHandle: "@radu.festival",
      creatorFollowers: 18_200,
      status: "ESCROW_HOLD",
      payoutRail: "IBAN_PFA_SRL_B2B",
      grossAmountBani: 120_000, // 1,200.00 RON
      isAlcoholCampaign: false,
      competitorExclusionOk: true,
      detectedBrands: ["Lidl"],
      greenwashingDetected: false,
      disclosureOk: false,
      dsaAgeVerified: true,
      cna116NoticeRequired: false,
      cna116NoticeAccepted: false,
      persistenceSnapshots: [
        { checkpoint: "T+24h", sha256Prefix: "sha256:3c09...e55a", views: 14_300, intact: false },
      ],
      auditNote: {
        ro: "Lipsește #publicitate upfront (Legea 363/2007) la T+24h. Eliberarea din escrow este oprită automat.",
        en: "Missing upfront #publicitate tag (Law 363/2007) at T+24h. Escrow release is automatically blocked.",
      },
      settledAt: null,
      auditedByRole: null,
    },
  ];
}

export interface EscrowLedgerSummary {
  readonly totalLockedBani: number;
  readonly totalSettledBani: number;
  readonly totalWithholdingBani: number;
  readonly blockedCount: number;
  readonly holdCount: number;
  readonly settledCount: number;
}

export function computeEscrowLedgerSummary(
  entries: readonly EscrowAuditEntry[],
): EscrowLedgerSummary {
  let totalLockedBani = 0;
  let totalSettledBani = 0;
  let totalWithholdingBani = 0;
  let blockedCount = 0;
  let holdCount = 0;
  let settledCount = 0;

  for (const entry of entries) {
    const breakdown = computeEscrowTaxBreakdown(entry.grossAmountBani, entry.payoutRail);
    if (entry.status === "SETTLED") {
      settledCount += 1;
      totalSettledBani += breakdown.netBani;
      totalWithholdingBani += breakdown.taxBani;
    } else if (entry.status === "VISION_BLOCKED") {
      blockedCount += 1;
      totalLockedBani += entry.grossAmountBani;
    } else {
      holdCount += 1;
      totalLockedBani += entry.grossAmountBani;
    }
  }

  return {
    totalLockedBani,
    totalSettledBani,
    totalWithholdingBani,
    blockedCount,
    holdCount,
    settledCount,
  };
}

export function checkEscrowSettlementCompliance(entry: EscrowAuditEntry): {
  readonly compliant: boolean;
  readonly failingGates: readonly string[];
} {
  const failingGates: string[] = [];
  if (!entry.competitorExclusionOk) failingGates.push("COMPETITOR_EXCLUSION");
  if (entry.greenwashingDetected) failingGates.push("OUG_18_2026_GREENWASHING");
  if (!entry.disclosureOk) failingGates.push("LEGEA_363_2007_DISCLOSURE");
  if (!entry.dsaAgeVerified) failingGates.push("DSA_ART_28_AGE");
  if (entry.cna116NoticeRequired && !entry.cna116NoticeAccepted) {
    failingGates.push("CNA_116_2026_NOTICE");
  }
  const hasIntactSnapshot =
    entry.persistenceSnapshots.length > 0 && entry.persistenceSnapshots.every((s) => s.intact);
  if (!hasIntactSnapshot) failingGates.push("SHA256_PERSISTENCE");

  return {
    compliant: failingGates.length === 0,
    failingGates,
  };
}

/* -------------------------------------------------------------------------- */
/* 4. Ops Console State & Transitions                                         */
/* -------------------------------------------------------------------------- */

export interface OpsConsoleState {
  readonly mode: WorkerMode;
  readonly venueBundle: OpsVenueBundle;
  readonly safetyAlerts: FoodSafetyStallAlert[];
  readonly escrowLedger: EscrowAuditEntry[];
  readonly auditLog: OpsAuditEntry[];
}

export function createInitialOpsState(mode: WorkerMode = "sandbox"): OpsConsoleState {
  return {
    mode,
    venueBundle: OPS_VENUE_BUNDLE,
    safetyAlerts: createInitialSafetyAlerts(),
    escrowLedger: createInitialEscrowLedger(),
    auditLog: [],
  };
}

let sandboxOpsStore: OpsConsoleState | null = null;

export function getOpsSandboxStore(): OpsConsoleState {
  if (!sandboxOpsStore) {
    sandboxOpsStore = createInitialOpsState("sandbox");
  }
  return sandboxOpsStore;
}

export function resetOpsSandboxStore(): OpsConsoleState {
  sandboxOpsStore = createInitialOpsState("sandbox");
  return sandboxOpsStore;
}

export function setOpsSandboxStore(nextState: OpsConsoleState): OpsConsoleState {
  sandboxOpsStore = nextState;
  return sandboxOpsStore;
}

async function fetchSupabaseOpsTable(
  config: RuntimeEnvConfig,
  pathAndQuery: string,
  fetchImpl: typeof fetch,
): Promise<Record<string, unknown>[] | null> {
  if (!config.supabaseUrl || !config.supabaseServiceKey) return null;
  try {
    const endpoint = `${config.supabaseUrl.replace(/\/+$/, "")}/rest/v1/${pathAndQuery}`;
    const res = await fetchImpl(endpoint, {
      headers: {
        apikey: config.supabaseServiceKey,
        Authorization: `Bearer ${config.supabaseServiceKey}`,
      },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    return Array.isArray(data) ? (data as Record<string, unknown>[]) : null;
  } catch {
    return null;
  }
}

async function fetchAiWorkerOpsEndpoint(
  config: RuntimeEnvConfig,
  path: string,
  method: "GET" | "POST",
  body: Record<string, unknown> | undefined,
  fetchImpl: typeof fetch,
): Promise<Record<string, unknown> | null> {
  if (!config.modalWorkerUrl) return null;
  try {
    const endpoint = `${config.modalWorkerUrl.replace(/\/+$/, "")}${path}`;
    const res = await fetchImpl(endpoint, {
      method,
      headers: method === "POST" ? { "Content-Type": "application/json" } : undefined,
      body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    return data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asString(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim().length > 0 ? value : fallback;
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function mapLiveSafetyAlertRow(
  row: Record<string, unknown>,
  index: number,
  ambientTempC: number,
  reportCountByVendor: ReadonlyMap<string, number>,
): FoodSafetyStallAlert {
  const vendorId = asString(row.vendor_id ?? row.vendorId, `vendor-live-${index + 1}`);
  const rawSeverity = asString(row.severity, "AMBER").toUpperCase();
  const severity: OutbreakSeverity =
    rawSeverity === "RED" ? "RED" : rawSeverity === "AMBER" ? "AMBER" : "MONITOR";

  const rawState = asString(row.alert_state ?? row.status, "PENDING_OPS_CONFIRMATION").toUpperCase();
  const status: StallSafetyStatus =
    rawState === "HALTED" || rawState === "HALTED_PENDING_PROBE" || row.stall_halted === true
      ? "HALTED"
      : rawState === "CLEARED" || row.fridge_cleared === true
        ? "CLEARED"
        : "TRIAGE_PENDING";

  const distinctReporters = asNumber(
    row.distinct_reporters ?? row.distinctReporters,
    reportCountByVendor.get(vendorId) ?? 0,
  );
  const totalCompletedOrders = asNumber(
    row.completed_orders ?? row.totalCompletedOrders,
    Math.max(1, distinctReporters),
  );
  const baselineRate = ambientTempC >= 35 ? 0.01 : 0.005;
  const briefText = asString(
    row.triage_brief_pii_stripped,
    `Live outbreak telemetry for ${vendorId} (${distinctReporters} distinct reports).`,
  );

  return {
    id: asString(row.id, `alert-live-${index + 1}`),
    vendorId,
    vendorName: asString(row.vendor_name ?? row.vendorName, vendorId),
    zoneSlug: asString(row.zone_slug ?? row.zoneSlug, "food-court"),
    skuName: asString(row.sku_name ?? row.skuName, "Festival SKU"),
    severity,
    status,
    distinctReporters,
    totalCompletedOrders,
    ambientTempC,
    baselineRate,
    signalA: {
      triggered: Boolean(row.signal_a_binomial),
      pValue: asNumber(row.signal_a_p_value, row.signal_a_binomial ? 0.001 : 0.5),
      thresholdLabel: `${distinctReporters} / ${totalCompletedOrders} (${(baselineRate * 100).toFixed(1)}%)`,
    },
    signalB: {
      triggered: Boolean(row.signal_b_cusum),
      cusumScore: asNumber(row.cusum_score, row.signal_b_cusum ? 4.2 : 1.0),
      threshold: 4.0,
    },
    signalC: {
      triggered: Boolean(row.signal_c_fisher),
      relativeRisk: asNumber(row.relative_risk, row.signal_c_fisher ? 8.5 : 1.0),
      fisherPValue: asNumber(row.fisher_p_value, row.signal_c_fisher ? 0.005 : 0.6),
      suspectSku: asString(row.sku_name ?? row.suspect_sku, "Festival SKU"),
    },
    triageBrief: { ro: briefText, en: briefText },
    haltedAt: asNullableString(row.halted_at),
    haltedByRole: row.halted_by ? "wbt_ops" : null,
    haltReason: asNullableString(row.halt_reason),
    medicsAlerted: status === "HALTED" || Boolean(row.medics_alerted),
    inspectorAlerted: status === "HALTED" || Boolean(row.inspector_alerted),
    clearedAt: asNullableString(row.cleared_at),
    clearedByRole: row.cleared_by ? "wbt_ops" : null,
    clearedTempC:
      typeof row.clearance_probe_temp_c === "number" ? row.clearance_probe_temp_c : null,
    probePhotoRef: asNullableString(row.clearance_photo_url),
  };
}

function mapLiveEscrowRow(
  row: Record<string, unknown>,
  index: number,
  eurRonRate: number,
): EscrowAuditEntry {
  const rawStatus = asString(row.escrow_status ?? row.status, "ESCROW_HOLD").toUpperCase();
  const status: EscrowStatus =
    rawStatus === "SETTLED" || rawStatus === "RELEASED"
      ? "SETTLED"
      : rawStatus === "BLOCKED" || rawStatus === "VISION_BLOCKED" || rawStatus === "CLAWED_BACK"
        ? "VISION_BLOCKED"
        : rawStatus === "CLAIM_ACTIVE_24H"
          ? "CLAIM_ACTIVE_24H"
          : rawStatus === "VISION_PENDING"
            ? "VISION_PENDING"
            : "ESCROW_HOLD";

  const entityType = asString(row.payout_entity_type ?? row.payoutRail, "INDIVIDUAL").toUpperCase();
  const payoutRail: PayoutRail =
    entityType === "WRISTBAND_CLOUD_POCKET" || entityType === "WRISTBAND_POCKET"
      ? "WRISTBAND_CLOUD_POCKET"
      : entityType === "PFA" || entityType === "SRL" || entityType === "IBAN_PFA_SRL_B2B"
        ? "IBAN_PFA_SRL_B2B"
        : "IBAN_ART114_INDIVIDUAL";

  const shaPrefix = asString(row.entry_sha256, "sha256:live0000").slice(0, 18);
  const checkpoint = asString(row.milestone, "T24").toUpperCase();
  const mappedCheckpoint: PersistenceSnapshot["checkpoint"] =
    checkpoint === "T72" || checkpoint === "RELEASED"
      ? "T+72h"
      : checkpoint === "T48"
        ? "T+48h"
        : "T+24h";

  const brandName = asString(row.brand_name ?? row.brandName, "Brand Partner");
  const note = asString(row.audit_note, `Live escrow ledger record (${status}).`);

  return {
    id: asString(row.id, `escrow-live-${index + 1}`),
    campaignId: asString(row.campaign_id ?? row.campaignId, `cmp-live-${index + 1}`),
    brandName,
    platform: "TikTok",
    creatorHandle: asString(row.creator_handle ?? row.creatorHandle, "@creator.live"),
    creatorFollowers: asNumber(row.creator_followers, 25_000),
    status,
    payoutRail,
    grossAmountBani: resolveGrossAmountBani(row, eurRonRate),
    isAlcoholCampaign: row.is_alcohol_campaign === true,
    // Fail closed: a compliance gate only passes when the live row explicitly
    // asserts it. Missing columns must never auto-approve settlement.
    competitorExclusionOk: row.competitor_exclusion_ok === true,
    detectedBrands: [brandName],
    greenwashingDetected: row.greenwashing_detected === true,
    disclosureOk: row.disclosure_ok === true,
    dsaAgeVerified: row.dsa_age_verified === true,
    cna116NoticeRequired: row.cna116_notice_required === true,
    cna116NoticeAccepted: row.cna116_notice_accepted === true,
    persistenceSnapshots: [
      {
        checkpoint: mappedCheckpoint,
        sha256Prefix: shaPrefix,
        views: asNumber(row.views, 10_000),
        intact: status !== "VISION_BLOCKED",
      },
    ],
    auditNote: { ro: note, en: note },
    settledAt: status === "SETTLED" ? asNullableString(row.recorded_at ?? row.settled_at) : null,
    auditedByRole: status === "SETTLED" ? "wbt_ops" : null,
  };
}

/**
 * `campaign_escrow_ledger` stores amounts in EUR cents while the Ops console
 * renders RON bani. Convert explicitly with the configured EUR->RON rate
 * (`EUR_RON_RATE`, default 5.0) instead of mixing currencies.
 */
export const DEFAULT_EUR_RON_RATE = 5.0;

export function resolveEurRonRate(env: Readonly<Record<string, string | undefined>>): number {
  const parsed = Number((env.EUR_RON_RATE ?? "").trim());
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_EUR_RON_RATE;
}

function resolveGrossAmountBani(row: Record<string, unknown>, eurRonRate: number): number {
  const bani = row.gross_amount_bani ?? row.grossAmountBani;
  if (typeof bani === "number" && Number.isFinite(bani)) return Math.round(bani);
  const eurCents = row.gross_eur_cents;
  if (typeof eurCents === "number" && Number.isFinite(eurCents)) {
    return Math.round(eurCents * eurRonRate);
  }
  if (typeof eurCents === "string" && /^\d+$/.test(eurCents)) {
    return Math.round(Number(eurCents) * eurRonRate);
  }
  return 0;
}

function extractWeatherTempC(payload: Record<string, unknown> | null): number | null {
  if (!payload) return null;
  const current = payload.current;
  if (current && typeof current === "object" && !Array.isArray(current)) {
    const temp = (current as Record<string, unknown>).temp_c;
    if (typeof temp === "number" && Number.isFinite(temp)) return temp;
  }
  for (const key of ["ambient_temp_c", "temp_c", "temperature_c"] as const) {
    const value = payload[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }
  return null;
}

export async function loadOpsConsoleState(options: {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fetchImpl?: typeof fetch;
  readonly store?: OpsConsoleState;
} = {}): Promise<OpsConsoleState> {
  const config = resolveRuntimeEnvConfig(options.env);
  const fallbackStore = options.store ?? getOpsSandboxStore();
  if (!config.hasSupabase && !config.hasModal) {
    return fallbackStore;
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const eurRonRate = resolveEurRonRate(options.env ?? process.env);

  // Outbreak detection (/v1/safety/detect-outbreak) and escrow audits
  // (/v1/escrow/audit) need per-vendor / per-claim inputs, so the Modal workers
  // run them and persist results into `stall_outbreak_alerts` and
  // `campaign_escrow_ledger`. The console reads those tables plus live weather.
  const [alertRows, reportRows, escrowRows, weatherPayload] = await Promise.all([
    config.hasSupabase
      ? fetchSupabaseOpsTable(
          config,
          "stall_outbreak_alerts?select=*&order=updated_at.desc&limit=50",
          fetchImpl,
        )
      : Promise.resolve(null),
    config.hasSupabase
      ? fetchSupabaseOpsTable(
          config,
          "food_safety_reports?select=id,vendor_id,issue_tags,onset_window,created_at&order=created_at.desc&limit=50",
          fetchImpl,
        )
      : Promise.resolve(null),
    config.hasSupabase
      ? fetchSupabaseOpsTable(
          config,
          "campaign_escrow_ledger?select=*&order=recorded_at.desc&limit=50",
          fetchImpl,
        )
      : Promise.resolve(null),
    config.hasModal
      ? fetchAiWorkerOpsEndpoint(config, "/v1/stage/weather", "GET", undefined, fetchImpl)
      : Promise.resolve(null),
  ]);

  const anyLiveSucceeded =
    alertRows !== null || reportRows !== null || escrowRows !== null || weatherPayload !== null;

  if (!anyLiveSucceeded) {
    return fallbackStore;
  }

  const baseLive = createInitialOpsState("live");
  const ambientTempC = extractWeatherTempC(weatherPayload) ?? 35;

  const reportCountByVendor = new Map<string, number>();
  if (reportRows) {
    for (const report of reportRows) {
      const vid = asNullableString(report.vendor_id);
      if (vid) {
        reportCountByVendor.set(vid, (reportCountByVendor.get(vid) ?? 0) + 1);
      }
    }
  }

  const safetyAlerts =
    alertRows && alertRows.length > 0
      ? alertRows.map((row, idx) =>
          mapLiveSafetyAlertRow(row, idx, ambientTempC, reportCountByVendor),
        )
      : baseLive.safetyAlerts.map((alert) => ({ ...alert, ambientTempC }));

  const escrowLedger =
    escrowRows && escrowRows.length > 0
      ? escrowRows.map((row, idx) => mapLiveEscrowRow(row, idx, eurRonRate))
      : baseLive.escrowLedger;

  return {
    ...baseLive,
    safetyAlerts,
    escrowLedger,
  };
}

export type OpsMutationResult<T> =
  | { readonly ok: true; readonly state: OpsConsoleState; readonly item: T }
  | {
      readonly ok: false;
      readonly status: 403 | 404 | 409 | 422;
      readonly errorCode: string;
      readonly message: string;
    };

export function confirmStallHalt(
  state: OpsConsoleState,
  options: {
    readonly stallId: string;
    readonly actorRole: AppRole | string | null | undefined;
    readonly confirmed: boolean;
    readonly reason?: string;
    readonly nowIso?: string;
  },
): OpsMutationResult<FoodSafetyStallAlert> {
  if (!canAccessOps(options.actorRole)) {
    return {
      ok: false,
      status: 403,
      errorCode: "FORBIDDEN_ROLE",
      message: "Ops role (wbt_ops or admin) required to halt a food stall.",
    };
  }
  if (!options.confirmed) {
    return {
      ok: false,
      status: 409,
      errorCode: "CONFIRMATION_REQUIRED",
      message: "Explicit 1-tap Ops confirmation required before halting stall (sabotage guard).",
    };
  }

  const index = state.safetyAlerts.findIndex((a) => a.id === options.stallId);
  if (index === -1) {
    return {
      ok: false,
      status: 404,
      errorCode: "STALL_NOT_FOUND",
      message: `Stall alert "${options.stallId}" not found.`,
    };
  }

  const existing = state.safetyAlerts[index]!;
  if (existing.status === "HALTED") {
    return {
      ok: false,
      status: 409,
      errorCode: "ALREADY_HALTED",
      message: `Stall "${existing.vendorName}" is already halted.`,
    };
  }

  const timestamp = options.nowIso ?? new Date().toISOString();
  const reason = options.reason?.trim() || "Ops confirmed 3-signal outbreak triage";
  const updated: FoodSafetyStallAlert = {
    ...existing,
    status: "HALTED",
    haltedAt: timestamp,
    haltedByRole: options.actorRole,
    haltReason: reason,
    medicsAlerted: true,
    inspectorAlerted: true,
    clearedAt: null,
    clearedByRole: null,
    clearedTempC: null,
    probePhotoRef: null,
  };

  const nextAlerts = [...state.safetyAlerts];
  nextAlerts[index] = updated;

  const auditEntry: OpsAuditEntry = {
    id: `audit-${Date.now()}-${state.auditLog.length + 1}`,
    timestamp,
    category: "SAFETY",
    targetId: updated.id,
    action: "STALL_HALTED",
    actorRole: options.actorRole,
    detail: {
      ro: `Stand oprit cu confirmare Ops: ${updated.vendorName} (Medici + Inspector alertați).`,
      en: `Stall halted with Ops confirmation: ${updated.vendorName} (Medics + Inspector alerted).`,
    },
  };

  return {
    ok: true,
    item: updated,
    state: {
      ...state,
      safetyAlerts: nextAlerts,
      auditLog: [auditEntry, ...state.auditLog],
    },
  };
}

export function clearHaltedStall(
  state: OpsConsoleState,
  options: {
    readonly stallId: string;
    readonly actorRole: AppRole | string | null | undefined;
    readonly probeTempC: number;
    readonly probePhotoRef: string;
    readonly nowIso?: string;
  },
): OpsMutationResult<FoodSafetyStallAlert> {
  if (!canAccessOps(options.actorRole)) {
    return {
      ok: false,
      status: 403,
      errorCode: "FORBIDDEN_ROLE",
      message: "Ops role (wbt_ops or admin) required to clear and reopen a food stall.",
    };
  }

  const index = state.safetyAlerts.findIndex((a) => a.id === options.stallId);
  if (index === -1) {
    return {
      ok: false,
      status: 404,
      errorCode: "STALL_NOT_FOUND",
      message: `Stall alert "${options.stallId}" not found.`,
    };
  }

  const existing = state.safetyAlerts[index]!;
  if (existing.status !== "HALTED") {
    return {
      ok: false,
      status: 409,
      errorCode: "STALL_NOT_HALTED",
      message: `Stall "${existing.vendorName}" must be HALTED before clearance reset.`,
    };
  }

  if (
    !Number.isFinite(options.probeTempC) ||
    options.probeTempC < MIN_PHYSICAL_TEMP_C ||
    options.probeTempC > MAX_CLEARANCE_TEMP_C
  ) {
    return {
      ok: false,
      status: 422,
      errorCode: "PROBE_TEMP_TOO_HIGH",
      message: `Fridge probe temperature must be <= ${MAX_CLEARANCE_TEMP_C} C (and >= ${MIN_PHYSICAL_TEMP_C} C).`,
    };
  }

  const photoRef = options.probePhotoRef.trim();
  if (!photoRef) {
    return {
      ok: false,
      status: 422,
      errorCode: "PROBE_PHOTO_REQUIRED",
      message: "Timestamped fridge-probe photo reference is required for clearance.",
    };
  }

  const timestamp = options.nowIso ?? new Date().toISOString();
  const roundedTemp = Math.round(options.probeTempC * 10) / 10;
  const updated: FoodSafetyStallAlert = {
    ...existing,
    status: "CLEARED",
    clearedAt: timestamp,
    clearedByRole: options.actorRole,
    clearedTempC: roundedTemp,
    probePhotoRef: photoRef,
  };

  const nextAlerts = [...state.safetyAlerts];
  nextAlerts[index] = updated;

  const auditEntry: OpsAuditEntry = {
    id: `audit-${Date.now()}-${state.auditLog.length + 1}`,
    timestamp,
    category: "SAFETY",
    targetId: updated.id,
    action: "STALL_CLEARED",
    actorRole: options.actorRole,
    detail: {
      ro: `Stand redeschis: ${updated.vendorName} (sondă ${roundedTemp} °C, foto ${photoRef}).`,
      en: `Stall reopened: ${updated.vendorName} (probe ${roundedTemp} C, photo ${photoRef}).`,
    },
  };

  return {
    ok: true,
    item: updated,
    state: {
      ...state,
      safetyAlerts: nextAlerts,
      auditLog: [auditEntry, ...state.auditLog],
    },
  };
}

export type EscrowAuditDecision = "APPROVE_SETTLEMENT" | "HOLD_REVIEW" | "BLOCK_VIOLATION";

export function auditEscrowEntry(
  state: OpsConsoleState,
  options: {
    readonly entryId: string;
    readonly actorRole: AppRole | string | null | undefined;
    readonly decision: EscrowAuditDecision;
    readonly nowIso?: string;
  },
): OpsMutationResult<EscrowAuditEntry> {
  if (!canAccessOps(options.actorRole)) {
    return {
      ok: false,
      status: 403,
      errorCode: "FORBIDDEN_ROLE",
      message: "Ops role (wbt_ops or admin) required to audit escrow ledger.",
    };
  }

  const index = state.escrowLedger.findIndex((e) => e.id === options.entryId);
  if (index === -1) {
    return {
      ok: false,
      status: 404,
      errorCode: "ESCROW_ENTRY_NOT_FOUND",
      message: `Escrow entry "${options.entryId}" not found.`,
    };
  }

  const existing = state.escrowLedger[index]!;
  const timestamp = options.nowIso ?? new Date().toISOString();

  if (options.decision === "APPROVE_SETTLEMENT") {
    const compliance = checkEscrowSettlementCompliance(existing);
    if (!compliance.compliant) {
      return {
        ok: false,
        status: 422,
        errorCode: "COMPLIANCE_GATE_FAILED",
        message: `Cannot settle escrow: failed gates [${compliance.failingGates.join(", ")}].`,
      };
    }
  }

  const nextStatus: EscrowStatus =
    options.decision === "APPROVE_SETTLEMENT"
      ? "SETTLED"
      : options.decision === "BLOCK_VIOLATION"
        ? "VISION_BLOCKED"
        : "ESCROW_HOLD";

  const updated: EscrowAuditEntry = {
    ...existing,
    status: nextStatus,
    settledAt: nextStatus === "SETTLED" ? timestamp : null,
    auditedByRole: options.actorRole,
  };

  const nextLedger = [...state.escrowLedger];
  nextLedger[index] = updated;

  const auditEntry: OpsAuditEntry = {
    id: `audit-${Date.now()}-${state.auditLog.length + 1}`,
    timestamp,
    category: "ESCROW",
    targetId: updated.id,
    action: options.decision,
    actorRole: options.actorRole,
    detail: {
      ro: `Escrow ${updated.brandName} (${updated.creatorHandle}) -> ${nextStatus}.`,
      en: `Escrow ${updated.brandName} (${updated.creatorHandle}) -> ${nextStatus}.`,
    },
  };

  return {
    ok: true,
    item: updated,
    state: {
      ...state,
      escrowLedger: nextLedger,
      auditLog: [auditEntry, ...state.auditLog],
    },
  };
}
