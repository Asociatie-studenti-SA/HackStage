/**
 * Offline `Traseu` engine (docs/SPEC.md Section 7.2 routing.ts).
 *
 * Pure-TS Dijkstra shortest-path over the bundled `venue_walk_edges`
 * pedestrian graph. Returns the dotted orchid polyline coordinates, the
 * total walking distance in metres, and an estimated walk time in minutes.
 * Runs fully offline in well under 2 ms for the Costinești bundle.
 */

import {
  VENUE_WALK_EDGES,
  getPoiByNodeId,
  type LatLng,
  type VenuePoi,
  type WalkEdge,
} from "./venue.ts";

/** Average festival walking pace (metres per minute), used for the ETA. */
const WALK_METRES_PER_MIN = 80;

export interface Traseu {
  readonly fromPoiId: string;
  readonly toPoiId: string;
  /** Ordered walk-node ids from origin to destination. */
  readonly nodePath: readonly string[];
  /** Polyline the Z-2 dotted route draws, in map order. */
  readonly polyline: readonly LatLng[];
  readonly distanceM: number;
  readonly walkMinutes: number;
}

interface AdjacencyEntry {
  readonly toNodeId: string;
  readonly distanceM: number;
}

function buildAdjacency(edges: readonly WalkEdge[]): Map<string, AdjacencyEntry[]> {
  const graph = new Map<string, AdjacencyEntry[]>();
  const link = (from: string, to: string, distanceM: number): void => {
    const list = graph.get(from) ?? [];
    list.push({ toNodeId: to, distanceM });
    graph.set(from, list);
  };
  for (const edge of edges) {
    link(edge.fromNodeId, edge.toNodeId, edge.distanceM);
    link(edge.toNodeId, edge.fromNodeId, edge.distanceM);
  }
  return graph;
}

/** Walk time rounded up to the next whole minute, never below 1 for a real route. */
export function estimateWalkMinutes(distanceM: number): number {
  if (distanceM <= 0) return 0;
  return Math.max(1, Math.ceil(distanceM / WALK_METRES_PER_MIN));
}

/**
 * Shortest pedestrian path between two POIs. Returns `null` when either POI is
 * unknown or no walkable route connects them.
 */
export function solveTraseu(
  fromPoiId: string,
  toPoiId: string,
  edges: readonly WalkEdge[] = VENUE_WALK_EDGES,
): Traseu | null {
  const fromPoi = resolvePoi(fromPoiId);
  const toPoi = resolvePoi(toPoiId);
  if (!fromPoi || !toPoi) return null;
  if (fromPoi.id === toPoi.id) {
    return {
      fromPoiId: fromPoi.id,
      toPoiId: toPoi.id,
      nodePath: [fromPoi.walkNodeId],
      polyline: [fromPoi.position],
      distanceM: 0,
      walkMinutes: 0,
    };
  }

  const graph = buildAdjacency(edges);
  const distances = new Map<string, number>();
  const previous = new Map<string, string>();
  const visited = new Set<string>();
  distances.set(fromPoi.walkNodeId, 0);

  while (visited.size < graph.size + 1) {
    const current = pickClosestUnvisited(distances, visited);
    if (current === null) break;
    if (current === toPoi.walkNodeId) break;
    visited.add(current);
    const currentDistance = distances.get(current) ?? Infinity;
    for (const neighbour of graph.get(current) ?? []) {
      if (visited.has(neighbour.toNodeId)) continue;
      const candidate = currentDistance + neighbour.distanceM;
      if (candidate < (distances.get(neighbour.toNodeId) ?? Infinity)) {
        distances.set(neighbour.toNodeId, candidate);
        previous.set(neighbour.toNodeId, current);
      }
    }
  }

  const nodePath = reconstructPath(previous, fromPoi.walkNodeId, toPoi.walkNodeId);
  if (!nodePath) return null;

  const distanceM = Math.round(distances.get(toPoi.walkNodeId) ?? 0);
  return {
    fromPoiId: fromPoi.id,
    toPoiId: toPoi.id,
    nodePath,
    polyline: nodePath.map((nodeId) => nodeToPosition(nodeId)),
    distanceM,
    walkMinutes: estimateWalkMinutes(distanceM),
  };
}

function resolvePoi(poiId: string): VenuePoi | undefined {
  return getPoiByNodeId(poiId) ?? findPoiByIdThroughNodes(poiId);
}

function findPoiByIdThroughNodes(poiId: string): VenuePoi | undefined {
  for (const poi of iteratePois()) {
    if (poi.id === poiId) return poi;
  }
  return undefined;
}

function* iteratePois(): Generator<VenuePoi> {
  // Node ids are the stable key; walk every known node back to its POI.
  const seen = new Set<string>();
  for (const edge of VENUE_WALK_EDGES) {
    for (const nodeId of [edge.fromNodeId, edge.toNodeId]) {
      if (seen.has(nodeId)) continue;
      seen.add(nodeId);
      const poi = getPoiByNodeId(nodeId);
      if (poi) yield poi;
    }
  }
}

function pickClosestUnvisited(distances: Map<string, number>, visited: Set<string>): string | null {
  let best: string | null = null;
  let bestDistance = Infinity;
  for (const [nodeId, distance] of distances) {
    if (visited.has(nodeId)) continue;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = nodeId;
    }
  }
  return best;
}

function reconstructPath(
  previous: Map<string, string>,
  startNodeId: string,
  endNodeId: string,
): string[] | null {
  if (startNodeId === endNodeId) return [startNodeId];
  const path: string[] = [endNodeId];
  let cursor = endNodeId;
  while (cursor !== startNodeId) {
    const step = previous.get(cursor);
    if (step === undefined) return null;
    path.push(step);
    cursor = step;
  }
  return path.reverse();
}

function nodeToPosition(nodeId: string): LatLng {
  const poi = getPoiByNodeId(nodeId);
  if (!poi) throw new Error(`Walk node "${nodeId}" has no POI position`);
  return poi.position;
}

/** Page 5–6 bottom card copy, e.g. `350 m · 4 min pe jos`. */
export function formatTraseuSummary(traseu: Traseu, locale: "ro" | "en"): string {
  const walkWord = locale === "ro" ? "pe jos" : "walk";
  return `${traseu.distanceM} m · ${traseu.walkMinutes} min ${walkWord}`;
}
