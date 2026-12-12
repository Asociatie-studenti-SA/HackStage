import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  CAMERA_LOCK,
  SAFETY_POIS,
  VENUE_POIS,
  VENUE_WALK_EDGES,
  VENUE_ZONES,
} from "../src/features/map/venue.ts";
import {
  estimateWalkMinutes,
  formatTraseuSummary,
  solveTraseu,
} from "../src/features/map/routing.ts";
import {
  ANTI_CHEAT,
  COMPLETION_THRESHOLD_PCT,
  FogExplorationState,
  SCORING_CELL_COUNT,
  SCORING_GRID,
  VISUAL_CELL_COUNT,
  VISUAL_GRID,
  computeExploredPct,
  isExplorationComplete,
  resolveFogRender,
  zonesExplored,
} from "../src/features/map/fogEngine.ts";
import {
  FOG_LAYER_ID,
  MAP_LAYERS,
  SAFETY_LAYER_ID,
  assertSafetyAboveFog,
  getLayerZIndex,
  isSafetyAboveFog,
  isZOrderWellFormed,
} from "../src/features/map/zorder.ts";
import {
  EDGE_ZOOM,
  MAX_DETENT_INDEX,
  clampDetent,
  createEdgeZoomState,
  detentToZoom,
  dragFractionToDetent,
  nudgeEdgeZoom,
  stepEdgeZoom,
} from "../src/features/map/edgeZoom.ts";
import {
  SHARE_CARD,
  buildShareCard,
  canShareFogCard,
  shareCardMapBandHeight,
} from "../src/features/map/shareCard.ts";
import {
  IndoorWalkSimulator,
  SIMULATOR_UNLOCK_TAPS,
  createVersionTapState,
  isSimulatorAvailable,
  registerVersionTap,
  simulatorIsolatedFrom,
} from "../src/features/map/simulator.ts";
import {
  computeInitials,
  isFriendPinVisible,
  visibleFriendPins,
  type FriendLocation,
} from "../src/features/map/friendPins.ts";
import { formatExploredLabel, getMapCopy, MAP_I18N } from "../src/features/map/i18n.ts";
import { FOG_TINT_ALPHA, getMapLayerColors, withAlpha } from "../src/features/map/tokensAdapter.ts";
import { THEMES as SHARED_THEMES } from "../../../packages/shared/src/index.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MOBILE_ROOT = path.resolve(__dirname, "..");
const SCREEN_PATH = path.join(MOBILE_ROOT, "app", "(tabs)", "map.tsx");
const FEATURE_DIR = path.join(MOBILE_ROOT, "src", "features", "map");

function readScreen(): string {
  return fs.readFileSync(SCREEN_PATH, "utf8");
}

function listFeatureSources(): string[] {
  return fs
    .readdirSync(FEATURE_DIR)
    .filter((name) => /\.(ts|tsx)$/.test(name))
    .map((name) => path.join(FEATURE_DIR, name));
}

const TURKISH_CEDILLA = /[\u015E\u015F\u0162\u0163]/;
const RAW_HEX = /(?<![\w&])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?!\w)/i;

// ---------------------------------------------------------------------------
// Acceptance 1 — 8-layer Z-Order, Z-5 safety strictly above Z-3 fog
// ---------------------------------------------------------------------------

test("exactly 8 layers in a well-formed 0..7 order", () => {
  assert.equal(MAP_LAYERS.length, 8);
  assert.ok(isZOrderWellFormed());
  MAP_LAYERS.forEach((layer, index) => assert.equal(layer.zIndex, index));
});

test("fog is Z-3 and safety pins are Z-5", () => {
  assert.equal(getLayerZIndex(FOG_LAYER_ID), 3);
  assert.equal(getLayerZIndex(SAFETY_LAYER_ID), 5);
});

test("safety pins stay strictly above fog in every state including Storm", () => {
  assert.ok(isSafetyAboveFog());
  for (const stormMode of [false, true]) {
    const render = resolveFogRender(FOG_TINT_ALPHA.normal, FOG_TINT_ALPHA.storm, stormMode);
    assert.doesNotThrow(() => assertSafetyAboveFog({ stormMode, fogTintAlpha: render.tintAlpha }));
    assert.ok(getLayerZIndex(SAFETY_LAYER_ID) > getLayerZIndex(FOG_LAYER_ID));
  }
});

test("only the safety layer is flagged as a safety layer", () => {
  const safetyLayers = MAP_LAYERS.filter((layer) => layer.isSafetyLayer);
  assert.equal(safetyLayers.length, 1);
  assert.equal(safetyLayers[0].id, SAFETY_LAYER_ID);
});

// ---------------------------------------------------------------------------
// Acceptance 2 — StyleSheet.create + shared tokens only
// ---------------------------------------------------------------------------

test("screen uses StyleSheet.create and no className", () => {
  const source = readScreen();
  assert.match(source, /StyleSheet\.create/);
  assert.doesNotMatch(source, /className\s*=/);
});

test("screen and feature sources carry no expo-av import", () => {
  for (const file of [SCREEN_PATH, ...listFeatureSources()]) {
    const source = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(source, /["'`]expo-av(?:\/[^"'`]*)?["'`]/, `expo-av found in ${file}`);
  }
});

test("screen and feature sources carry no raw hex literals", () => {
  for (const file of [SCREEN_PATH, ...listFeatureSources()]) {
    const source = fs.readFileSync(file, "utf8");
    for (const line of source.split(/\r?\n/)) {
      assert.ok(!RAW_HEX.test(line), `raw hex in ${path.basename(file)}: ${line.trim()}`);
    }
  }
});

test("screen and feature sources carry no Turkish cedillas", () => {
  for (const file of [SCREEN_PATH, ...listFeatureSources()]) {
    const source = fs.readFileSync(file, "utf8");
    assert.ok(!TURKISH_CEDILLA.test(source), `Turkish cedilla found in ${file}`);
  }
});

test("withAlpha re-expresses a shared token, never invents a colour", () => {
  const orchid = SHARED_THEMES.light_plum.brand.orchidStart;
  assert.equal(withAlpha(orchid, 0.16), "rgba(148, 40, 170, 0.16)");
  assert.throws(() => withAlpha("not-a-colour", 0.5));
});

test("map layer colours all trace back to shared theme tokens", () => {
  for (const mode of ["light_plum", "night_oled", "sunlight_hbm"] as const) {
    const colors = getMapLayerColors(mode);
    const tokens = SHARED_THEMES[mode];
    assert.equal(colors.routeLine, tokens.brand.orchidStart);
    assert.equal(colors.pinMedical, tokens.accent.coral);
    assert.equal(colors.pinWc, tokens.status.positive);
    assert.equal(colors.stormShelter, tokens.accent.gold);
    assert.equal(colors.friendIo, tokens.accent.coral);
  }
});

// ---------------------------------------------------------------------------
// Acceptance 3a — 14-detent Edge-Zoom
// ---------------------------------------------------------------------------

test("Edge-Zoom has exactly 14 right-edge detents across z15.5..z19", () => {
  assert.equal(EDGE_ZOOM.detents, 14);
  assert.equal(MAX_DETENT_INDEX, 13);
  assert.equal(EDGE_ZOOM.edge, "right");
  assert.equal(detentToZoom(0), 15.5);
  assert.equal(detentToZoom(MAX_DETENT_INDEX), 19);
  assert.equal(clampDetent(99), 13);
  assert.equal(clampDetent(-5), 0);
  assert.equal(dragFractionToDetent(0), 0);
  assert.equal(dragFractionToDetent(1), 13);
});

test("Edge-Zoom honours the >=55 ms debounce between ticks", () => {
  const start = createEdgeZoomState(0);
  const first = nudgeEdgeZoom(start, 1, 1000);
  assert.ok(first.ticked);
  assert.equal(first.state.detent, 1);
  const tooSoon = nudgeEdgeZoom(first.state, 1, 1000 + EDGE_ZOOM.debounceMs - 1);
  assert.ok(!tooSoon.ticked);
  assert.equal(tooSoon.state.detent, 1);
  const later = stepEdgeZoom(first.state, 5, 1000 + EDGE_ZOOM.debounceMs);
  assert.ok(later.ticked);
  assert.equal(later.state.detent, 5);
});

// ---------------------------------------------------------------------------
// Acceptance 3b — Storm 28% fog
// ---------------------------------------------------------------------------

test("Storm Mode drops fog opacity to 28%", () => {
  assert.equal(FOG_TINT_ALPHA.normal, 0.52);
  assert.equal(FOG_TINT_ALPHA.storm, 0.28);
  const normal = resolveFogRender(FOG_TINT_ALPHA.normal, FOG_TINT_ALPHA.storm, false);
  const storm = resolveFogRender(FOG_TINT_ALPHA.normal, FOG_TINT_ALPHA.storm, true);
  assert.equal(normal.tintAlpha, 0.52);
  assert.equal(storm.tintAlpha, 0.28);
  assert.ok(storm.stormMode);
});

// ---------------------------------------------------------------------------
// Acceptance 3c — dotted Traseu (routing)
// ---------------------------------------------------------------------------

test("dual fog grids match the Section 7.2 cell counts", () => {
  assert.equal(VISUAL_GRID.cellSizeM, 5);
  assert.equal(VISUAL_CELL_COUNT, 8400);
  assert.equal(SCORING_GRID.cellSizeM, 15);
  assert.equal(SCORING_CELL_COUNT, 945);
});

test("Dijkstra Traseu returns dotted route coords, distance and walk time", () => {
  const route = solveTraseu("poi-main-stage", "poi-exit");
  assert.ok(route);
  assert.ok(route.distanceM > 0);
  assert.equal(route.polyline.length, route.nodePath.length);
  assert.equal(route.walkMinutes, estimateWalkMinutes(route.distanceM));
  // Shortest path main-stage -> info -> exit = 110 + 170 = 280 m.
  assert.equal(route.distanceM, 280);
  assert.equal(formatTraseuSummary(route, "ro"), "280 m · 4 min pe jos");
  assert.equal(formatTraseuSummary(route, "en"), "280 m · 4 min walk");
});

test("Traseu is null for unknown POIs and trivial for identical POIs", () => {
  assert.equal(solveTraseu("poi-main-stage", "poi-nope"), null);
  const same = solveTraseu("poi-main-stage", "poi-main-stage");
  assert.ok(same);
  assert.equal(same.distanceM, 0);
});

// ---------------------------------------------------------------------------
// Acceptance 3d — 9:16 Share Card
// ---------------------------------------------------------------------------

test("fog completion rounds >=95% up to 100%", () => {
  assert.equal(COMPLETION_THRESHOLD_PCT, 95);
  assert.equal(computeExploredPct(0), 0);
  assert.equal(computeExploredPct(Math.round(SCORING_CELL_COUNT * 0.5)), 50);
  assert.equal(computeExploredPct(Math.ceil(SCORING_CELL_COUNT * 0.95)), 100);
  assert.ok(isExplorationComplete(Math.ceil(SCORING_CELL_COUNT * 0.95)));
  assert.ok(!isExplorationComplete(Math.floor(SCORING_CELL_COUNT * 0.9)));
});

test("Share Card is 9:16 with cleared 250 px safe zones and locked below 100%", () => {
  assert.equal(SHARE_CARD.width, 1080);
  assert.equal(SHARE_CARD.height, 1920);
  assert.equal(SHARE_CARD.topSafeZonePx, 250);
  assert.equal(SHARE_CARD.bottomSafeZonePx, 250);
  // 9:16 ratio check.
  assert.equal(SHARE_CARD.width / SHARE_CARD.height, 9 / 16);
  assert.equal(shareCardMapBandHeight(), 1920 - 500);

  const locked = Math.floor(SCORING_CELL_COUNT * 0.5);
  assert.ok(!canShareFogCard(locked));
  assert.throws(() => buildShareCard(locked, 4200, "ro"));

  const unlocked = Math.ceil(SCORING_CELL_COUNT * 0.95);
  assert.ok(canShareFogCard(unlocked));
  const card = buildShareCard(unlocked, 4200, "ro");
  assert.equal(card.mapTopPx, 250);
  assert.equal(card.mapBottomPx, 1670);
  assert.equal(card.stats.exploredPct, 100);
  assert.equal(card.statsLine, "4,2 km · 8/8 Zone");
  assert.equal(buildShareCard(unlocked, 4200, "en").statsLine, "4.2 km · 8/8 Zones");
});

// ---------------------------------------------------------------------------
// Acceptance 3e — Indoor Walk Simulator isolated from scoring
// ---------------------------------------------------------------------------

test("simulator is gated behind __DEV__ || DEMO_SIMULATOR_ENABLED", () => {
  assert.ok(!isSimulatorAvailable({ isDev: false, demoEnabled: false }));
  assert.ok(isSimulatorAvailable({ isDev: true, demoEnabled: false }));
  assert.ok(isSimulatorAvailable({ isDev: false, demoEnabled: true }));
  assert.throws(() => new IndoorWalkSimulator({ isDev: false, demoEnabled: false }));
});

test("version label unlocks the simulator on the 5th tap", () => {
  let state = createVersionTapState();
  assert.equal(SIMULATOR_UNLOCK_TAPS, 5);
  for (let i = 0; i < 4; i += 1) {
    state = registerVersionTap(state);
    assert.ok(!state.simulatorUnlocked);
  }
  state = registerVersionTap(state);
  assert.ok(state.simulatorUnlocked);
  assert.equal(state.taps, 0);
});

test("simulator walking never pollutes the production scoring state", () => {
  const production = new FogExplorationState();
  production.apply({ cell: { x: 0, y: 0 }, accuracyM: 5, speedMps: 1 });
  const productionCount = production.unlockedCount;
  const simulator = new IndoorWalkSimulator({ isDev: true, demoEnabled: false });
  assert.ok(simulatorIsolatedFrom(production, simulator));
  simulator.step("right");
  simulator.step("down");
  assert.equal(production.unlockedCount, productionCount);
  assert.ok(simulator.demoUnlockedCount > 0);
});

// ---------------------------------------------------------------------------
// Fog anti-cheat gate
// ---------------------------------------------------------------------------

test("anti-cheat rejects low accuracy, speeding, and teleport jumps", () => {
  const state = new FogExplorationState();
  assert.equal(ANTI_CHEAT.maxSpeedMps, 12);
  assert.equal(ANTI_CHEAT.maxAccuracyM, 35);

  assert.equal(state.apply({ cell: { x: 2, y: 2 }, accuracyM: 50, speedMps: 1 }).rejectReason, "LOW_ACCURACY");
  assert.equal(state.apply({ cell: { x: 2, y: 2 }, accuracyM: 5, speedMps: 20 }).rejectReason, "REJECTED_SPEED");

  const first = state.apply({ cell: { x: 2, y: 2 }, accuracyM: 5, speedMps: 1 });
  assert.ok(first.accepted);
  const teleport = state.apply({ cell: { x: 20, y: 20 }, accuracyM: 5, speedMps: 1 });
  assert.equal(teleport.rejectReason, "REJECTED_TELEPORT");
  const contiguous = state.apply({ cell: { x: 3, y: 2 }, accuracyM: 5, speedMps: 1 });
  assert.ok(contiguous.accepted);
});

// ---------------------------------------------------------------------------
// Venue bundle & camera lock
// ---------------------------------------------------------------------------

test("MapLibre camera is locked to texture view, flat and north-up", () => {
  assert.equal(CAMERA_LOCK.androidView, "texture");
  assert.equal(CAMERA_LOCK.pitch, 0);
  assert.equal(CAMERA_LOCK.bearing, 0);
  assert.match(readScreen(), /texture/);
});

test("the five Section-7 safety POIs are present and flagged", () => {
  const slugs = SAFETY_POIS.map((poi) => poi.slug).sort();
  assert.deepEqual(slugs, ["exit", "info", "medical", "water", "wc"]);
  assert.ok(SAFETY_POIS.every((poi) => poi.isSafetyPin));
  assert.ok(VENUE_POIS.length >= 8);
  assert.ok(VENUE_ZONES.length >= 6);
  assert.ok(VENUE_WALK_EDGES.length >= 8);
});

test("zonesExplored scales with exploration and caps at 8", () => {
  assert.equal(zonesExplored(0), 0);
  assert.equal(zonesExplored(SCORING_CELL_COUNT), 8);
});

// ---------------------------------------------------------------------------
// Friend pins GDPR RLS
// ---------------------------------------------------------------------------

test("friend pins render only for accepted, sharing, fresh friends", () => {
  const now = 1_000_000_000;
  const base: FriendLocation = {
    userId: "u1",
    displayName: "Ana Maria",
    friendshipStatus: "accepted",
    shareLocationOnMap: true,
    lat: 43.95,
    lng: 28.63,
    updatedAtMs: now - 60_000,
  };
  assert.ok(isFriendPinVisible(base, now));
  assert.ok(!isFriendPinVisible({ ...base, friendshipStatus: "pending" }, now));
  assert.ok(!isFriendPinVisible({ ...base, shareLocationOnMap: false }, now));
  assert.ok(!isFriendPinVisible({ ...base, updatedAtMs: now - 11 * 60_000 }, now));

  const roster: FriendLocation[] = [
    base,
    { ...base, userId: "u2", displayName: "Ion Onea", friendshipStatus: "blocked" },
  ];
  const pins = visibleFriendPins(roster, now);
  assert.equal(pins.length, 1);
  assert.equal(pins[0].initials, "AM");
});

test("computeInitials builds AM / IO style badges", () => {
  assert.equal(computeInitials("Ana Maria"), "AM");
  assert.equal(computeInitials("Ion Onea"), "IO");
  assert.equal(computeInitials("Vlad"), "VL");
});

// ---------------------------------------------------------------------------
// i18n copy
// ---------------------------------------------------------------------------

test("map copy uses Romanian comma-below diacritics and fills placeholders", () => {
  const ro = getMapCopy("ro");
  assert.equal(ro.title, "Hart\u0103");
  assert.match(ro.stormBanner, /ad\u0103post/);
  assert.ok(!TURKISH_CEDILLA.test(JSON.stringify(MAP_I18N)));
  assert.equal(formatExploredLabel(ro, 68, 6, 8), "68% Explorat \u00b7 6/8 Zone");
  assert.equal(formatExploredLabel(getMapCopy("en"), 68, 6, 8), "68% Explored \u00b7 6/8 Zones");
});
