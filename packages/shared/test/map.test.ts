import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  COSTINESTI_BUNDLE,
  POI_CATEGORIES,
  SAFETY_POIS,
  VENUE_CENTER,
  VENUE_POIS,
  VENUE_ZONES,
  WALK_EDGES,
  WALK_NODES,
  haversineMeters,
  nodePosition,
} from "../src/map/venueData.ts";
import {
  TRASEU_POLYLINE_COLOR,
  WALK_SPEED_MPS,
  WalkGraph,
  directDistanceM,
  routeBetween,
  shortestPath,
} from "../src/map/routing.ts";
import {
  COMPLETION_THRESHOLD,
  FogSession,
  MAX_ACCURACY_M,
  MAX_SPEED_MPS,
  SCORING_CELL_COUNT,
  SCORING_CELL_SIZE_M,
  SCORING_GRID_COLS,
  SCORING_GRID_ROWS,
  VISUAL_CELL_COUNT,
  VISUAL_CELL_SIZE_M,
  VISUAL_GRID_COLS,
  VISUAL_GRID_ROWS,
  derivedSpeedMps,
  exploredPercentage,
  scoringCell,
  visualCell,
  visualCellsForScoringCell,
} from "../src/map/fogEngine.ts";

const nodeIds = new Set(WALK_NODES.map((node) => node.id));

describe("Costinesti venue bundle (SPEC 7.2)", () => {
  it("centers on Costinesti Beach (43.952 N, 28.638 E)", () => {
    assert.equal(VENUE_CENTER.lat, 43.952);
    assert.equal(VENUE_CENTER.lng, 28.638);
    assert.equal(COSTINESTI_BUNDLE.venueCenter, VENUE_CENTER);
  });

  it("names the three required stages", () => {
    const stageNames = VENUE_POIS.filter((p) => p.category === "stage").map((p) => p.name);
    for (const name of ["Main Stage", "Essence Stage", "Trap Arena"]) {
      assert.ok(stageNames.includes(name), `missing stage ${name}`);
    }
  });

  it("marks exactly the five safety/utility pins with is_safety_pin", () => {
    const safetyNames = SAFETY_POIS.map((p) => p.name).sort();
    assert.deepEqual(safetyNames, ["Apă", "Exit", "Info", "Medical", "WC"]);
    for (const poi of SAFETY_POIS) assert.equal(poi.isSafetyPin, true);
  });

  it("keeps every POI category inside the CHECK constraint set", () => {
    for (const poi of VENUE_POIS) {
      assert.ok((POI_CATEGORIES as readonly string[]).includes(poi.category), poi.category);
    }
  });

  it("anchors every POI to a real walk node and copies its coordinates", () => {
    for (const poi of VENUE_POIS) {
      assert.ok(nodeIds.has(poi.walkNodeId), `POI ${poi.slug} -> unknown node`);
      const node = nodePosition(poi.walkNodeId);
      assert.equal(poi.lat, node.lat);
      assert.equal(poi.lng, node.lng);
    }
  });

  it("gives every zone a closed GeoJSON ring", () => {
    for (const zone of VENUE_ZONES) {
      const ring = zone.polygon;
      assert.ok(ring.length >= 4, `${zone.slug} ring too short`);
      assert.deepEqual(ring[0], ring[ring.length - 1], `${zone.slug} ring not closed`);
    }
  });

  it("weights every edge by the haversine between its endpoints", () => {
    for (const edge of WALK_EDGES) {
      assert.ok(nodeIds.has(edge.fromNodeId), edge.fromNodeId);
      assert.ok(nodeIds.has(edge.toNodeId), edge.toNodeId);
      const expected = haversineMeters(nodePosition(edge.fromNodeId), nodePosition(edge.toNodeId));
      assert.ok(Math.abs(edge.distanceM - expected) < 0.05, `${edge.fromNodeId}->${edge.toNodeId}`);
      assert.ok(edge.distanceM > 0);
    }
  });

  it("haversine is symmetric and zero for identical points", () => {
    const a = WALK_NODES[0]!;
    const b = WALK_NODES[1]!;
    assert.equal(haversineMeters(a, a), 0);
    assert.ok(Math.abs(haversineMeters(a, b) - haversineMeters(b, a)) < 1e-6);
  });

  it("throws on an unknown walk node id", () => {
    assert.throws(() => nodePosition("no-such-node"), /unknown walk node/);
  });
});

describe("Dijkstra Traseu router (SPEC 7.2)", () => {
  it("returns the shortest node chain, polyline, distance and walk time", () => {
    const route = routeBetween("gate-north", "partner-strip");
    assert.equal(route.nodeIds[0], "gate-north");
    assert.equal(route.nodeIds[route.nodeIds.length - 1], "partner-strip");
    assert.equal(route.polyline.length, route.nodeIds.length);
    assert.ok(route.distanceM > 0);
    assert.equal(route.walkTimeMin, Math.max(1, Math.ceil(route.distanceM / WALK_SPEED_MPS / 60)));
  });

  it("emits [lng, lat] polyline coordinates for the Z-2 overlay", () => {
    const route = routeBetween("gate-north", "stage-main");
    const first = route.polyline[0]!;
    const start = nodePosition("gate-north");
    assert.equal(first[0], start.lng);
    assert.equal(first[1], start.lat);
  });

  it("locks the dotted Traseu accent color and a plausible walk speed", () => {
    assert.equal(TRASEU_POLYLINE_COLOR, "#9428AA");
    assert.ok(WALK_SPEED_MPS > 0.5 && WALK_SPEED_MPS < 2);
  });

  it("never returns a route longer than the direct edge when one exists", () => {
    // gate-north -> stage-main is a single edge; the route must equal it.
    const route = routeBetween("gate-north", "stage-main");
    assert.deepEqual([...route.nodeIds], ["gate-north", "stage-main"]);
  });

  it("agrees with a brute-force shortest path on the whole graph", () => {
    const graph = new WalkGraph(WALK_NODES, WALK_EDGES, false);
    const brute = bruteForceDistances(graph, "gate-north");
    for (const node of WALK_NODES) {
      const result = shortestPath(graph, "gate-north", node.id);
      const expected = brute.get(node.id);
      if (expected === undefined || expected === Infinity) continue;
      assert.ok(result !== null, `no route to ${node.id}`);
      assert.ok(Math.abs(result!.distanceM - expected) < 1e-6, `${node.id}: ${result!.distanceM} vs ${expected}`);
    }
  });

  it("routes a zero-length path for identical start and goal", () => {
    const route = routeBetween("info-point", "info-point");
    assert.deepEqual([...route.nodeIds], ["info-point"]);
    assert.equal(route.distanceM, 0);
    assert.equal(route.walkTimeMin, 1);
  });

  it("detours around inaccessible stairs when accessibleOnly is set", () => {
    const direct = routeBetween("info-point", "beach-deck");
    const accessible = routeBetween("info-point", "beach-deck", { accessibleOnly: true });
    assert.ok(accessible.distanceM > direct.distanceM, "accessible route should be longer");
    assert.ok(!accessible.nodeIds.includes("water-point") || accessible.distanceM > direct.distanceM);
  });

  it("throws for an unknown node and for an unreachable goal", () => {
    assert.throws(() => routeBetween("ghost", "gate-north"), /unknown start node/);
    const isolated = new WalkGraph(
      [...WALK_NODES, { id: "island", lat: 0, lng: 0 }],
      WALK_EDGES,
      false,
    );
    assert.equal(shortestPath(isolated, "gate-north", "island"), null);
  });

  it("solves a Costinesti Traseu in well under 2 ms", () => {
    const iterations = 2000;
    // Warm up so the first JIT pass does not skew the measurement.
    for (let i = 0; i < 200; i += 1) routeBetween("gate-north", "beach-deck");
    const start = process.hrtime.bigint();
    for (let i = 0; i < iterations; i += 1) routeBetween("gate-north", "beach-deck");
    const end = process.hrtime.bigint();
    const perRouteMs = Number(end - start) / 1e6 / iterations;
    assert.ok(perRouteMs < 2, `Dijkstra took ${perRouteMs.toFixed(4)} ms/route`);
  });

  it("directDistanceM gives a positive straight-line fallback", () => {
    const d = directDistanceM(nodePosition("gate-north"), nodePosition("gate-south"));
    assert.ok(d > 0);
  });
});

describe("Fog-of-War engine (SPEC 7.2)", () => {
  it("defines the dual 5m and 15m grids at the exact SPEC sizes", () => {
    assert.equal(VISUAL_CELL_SIZE_M, 5);
    assert.equal(VISUAL_GRID_COLS, 105);
    assert.equal(VISUAL_GRID_ROWS, 80);
    assert.equal(VISUAL_CELL_COUNT, 8400);

    assert.equal(SCORING_CELL_SIZE_M, 15);
    assert.equal(SCORING_GRID_COLS, 35);
    assert.equal(SCORING_GRID_ROWS, 27);
    assert.equal(SCORING_CELL_COUNT, 945);
  });

  it("nests nine 5m visual cells inside one 15m scoring cell", () => {
    const block = visualCellsForScoringCell({ x: 4, y: 6 });
    assert.equal(block.length, 9);
    for (const cell of block) {
      assert.ok(cell.x >= 12 && cell.x < 15);
      assert.ok(cell.y >= 18 && cell.y < 21);
    }
  });

  it("places the venue center in the central cell of each grid", () => {
    assert.deepEqual(scoringCell(VENUE_CENTER), { x: 17, y: 13 });
    assert.deepEqual(visualCell(VENUE_CENTER), { x: 52, y: 40 });
  });

  it("rounds >= 95% exploration up to 100%", () => {
    const needed = Math.ceil(SCORING_CELL_COUNT * COMPLETION_THRESHOLD);
    assert.equal(exploredPercentage(needed), 100);
    assert.equal(exploredPercentage(needed - 1), Math.round(((needed - 1) / SCORING_CELL_COUNT) * 1000) / 10);
    assert.equal(exploredPercentage(SCORING_CELL_COUNT), 100);
    assert.equal(exploredPercentage(0), 0);
  });

  it("unlocks a scoring cell for a clean sample and reports progress", () => {
    const session = new FogSession();
    const result = session.ingest({ ...VENUE_CENTER, accuracyM: 8, timestampMs: 1_000 });
    assert.equal(result.accepted, true);
    assert.equal(result.reason, null);
    assert.equal(result.unlockedCellsAdded, 1);
    assert.equal(session.unlockedCount, 1);
    assert.ok(session.hasUnlocked(scoringCell(VENUE_CENTER)));
  });

  it("does not double-count a cell visited twice", () => {
    const session = new FogSession();
    session.ingest({ ...VENUE_CENTER, accuracyM: 8, timestampMs: 1_000 });
    const again = session.ingest({ ...VENUE_CENTER, accuracyM: 8, timestampMs: 120_000 });
    assert.equal(again.accepted, true);
    assert.equal(again.unlockedCellsAdded, 0);
    assert.equal(session.unlockedCount, 1);
  });

  it("rejects samples with accuracy worse than 35 m (LOW_ACCURACY)", () => {
    const session = new FogSession();
    const result = session.ingest({ ...VENUE_CENTER, accuracyM: MAX_ACCURACY_M + 1, timestampMs: 1_000 });
    assert.equal(result.accepted, false);
    assert.equal(result.reason, "LOW_ACCURACY");
    assert.equal(session.unlockedCount, 0);
  });

  it("accepts accuracy exactly at the 35 m ceiling", () => {
    const session = new FogSession();
    const result = session.ingest({ ...VENUE_CENTER, accuracyM: MAX_ACCURACY_M, timestampMs: 1_000 });
    assert.equal(result.accepted, true);
  });

  it("rejects GPS jumps faster than 12 m/s (REJECTED_TELEPORT)", () => {
    const session = new FogSession();
    session.ingest({ ...VENUE_CENTER, accuracyM: 8, timestampMs: 1_000 });
    // ~111 m north in one second => far above 12 m/s.
    const result = session.ingest({
      lat: VENUE_CENTER.lat + 0.001,
      lng: VENUE_CENTER.lng,
      accuracyM: 8,
      timestampMs: 2_000,
    });
    assert.equal(result.accepted, false);
    assert.equal(result.reason, "REJECTED_TELEPORT");
  });

  it("rejects a device-reported speed over the ceiling", () => {
    const session = new FogSession();
    session.ingest({ ...VENUE_CENTER, accuracyM: 8, timestampMs: 1_000 });
    const result = session.ingest({
      lat: VENUE_CENTER.lat + 0.00005,
      lng: VENUE_CENTER.lng,
      accuracyM: 8,
      timestampMs: 120_000,
      speedMps: MAX_SPEED_MPS + 5,
    });
    assert.equal(result.accepted, false);
    assert.equal(result.reason, "REJECTED_TELEPORT");
  });

  it("rejects a teleport to a non-adjacent scoring cell", () => {
    const session = new FogSession();
    session.ingest({ ...VENUE_CENTER, accuracyM: 8, timestampMs: 1_000 });
    // Jump ~90 m east over a long interval: speed is fine but the cell is not adjacent.
    const result = session.ingest({
      lat: VENUE_CENTER.lat,
      lng: VENUE_CENTER.lng + 0.0012,
      accuracyM: 8,
      timestampMs: 10_000_000,
    });
    assert.equal(result.accepted, false);
    assert.equal(result.reason, "REJECTED_TELEPORT");
  });

  it("accepts a slow walk into an adjacent cell", () => {
    const session = new FogSession();
    session.ingest({ ...VENUE_CENTER, accuracyM: 8, timestampMs: 1_000 });
    const result = session.ingest({
      lat: VENUE_CENTER.lat + 0.0001,
      lng: VENUE_CENTER.lng,
      accuracyM: 8,
      timestampMs: 60_000,
    });
    assert.equal(result.accepted, true);
    assert.equal(result.unlockedCellsAdded, 1);
    assert.equal(session.unlockedCount, 2);
  });

  it("rejects samples outside the Costinesti grid bounds", () => {
    const session = new FogSession();
    const result = session.ingest({ lat: 10, lng: 10, accuracyM: 5, timestampMs: 1_000 });
    assert.equal(result.accepted, false);
    assert.equal(result.reason, "OUT_OF_BOUNDS");
  });

  it("treats a same-timestamp displacement as infinite speed", () => {
    const from = { ...VENUE_CENTER, accuracyM: 8, timestampMs: 1_000 };
    const to = { lat: VENUE_CENTER.lat + 0.0001, lng: VENUE_CENTER.lng, accuracyM: 8, timestampMs: 1_000 };
    assert.equal(derivedSpeedMps(from, to), Infinity);
    assert.equal(derivedSpeedMps(from, { ...from }), 0);
  });

  it("rounds up to 100% once a session crosses the 95% threshold", () => {
    const needed = Math.ceil(SCORING_CELL_COUNT * COMPLETION_THRESHOLD);
    const seed: { x: number; y: number }[] = [];
    for (let i = 0; i < needed; i += 1) {
      seed.push({ x: i % SCORING_GRID_COLS, y: Math.floor(i / SCORING_GRID_COLS) });
    }
    const session = new FogSession(seed);
    assert.equal(session.unlockedCount, needed);
    assert.equal(session.isComplete, true);
    assert.equal(session.exploredPct, 100);
  });
});

// Reference Dijkstra by repeated edge relaxation (Bellman-Ford style), used only
// to cross-check the heap-based router.
function bruteForceDistances(graph: WalkGraph, startId: string): Map<string, number> {
  const dist = new Map<string, number>();
  for (const node of WALK_NODES) dist.set(node.id, Infinity);
  dist.set(startId, 0);
  for (let pass = 0; pass < WALK_NODES.length; pass += 1) {
    for (const node of WALK_NODES) {
      const base = dist.get(node.id)!;
      if (base === Infinity) continue;
      for (const edge of graph.neighbors(node.id)) {
        const candidate = base + edge.weight;
        if (candidate < dist.get(edge.to)!) dist.set(edge.to, candidate);
      }
    }
  }
  return dist;
}
