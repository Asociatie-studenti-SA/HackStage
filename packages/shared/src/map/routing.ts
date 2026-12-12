// StageBuddy Tier 2 · Dijkstra `Traseu` pedestrian router (docs/SPEC.md Section 7.2).
//
// Pure-TS shortest-path solver over the weighted venue_walk_edges graph. Target
// budget: < 2 ms offline per route on the Costinesti bundle. The graph is tiny
// (a dozen-odd nodes), so a binary-heap Dijkstra is comfortably inside budget
// while staying allocation-light and deterministic. The router returns the
// dotted #9428AA polyline coordinates, the total distance, and an estimated
// walk time for the Z-2 navigation overlay.

import {
  WALK_EDGES,
  WALK_NODES,
  nodePosition,
  type GeoPoint,
  type WalkEdge,
  type WalkNode,
} from "./venueData.ts";

/** Average festival walking speed used to estimate `Traseu` time (m/s). */
export const WALK_SPEED_MPS = 1.3;

/** Dotted navigation polyline accent (Z-2), locked by SPEC Section 7.3. */
export const TRASEU_POLYLINE_COLOR = "#9428AA";

export interface RouteResult {
  /** Ordered node ids from origin to destination (inclusive). */
  readonly nodeIds: ReadonlyArray<string>;
  /** Polyline for the Z-2 overlay, origin -> destination, [lng, lat] order. */
  readonly polyline: ReadonlyArray<readonly [number, number]>;
  /** Total walked distance in meters (sum of traversed edge weights). */
  readonly distanceM: number;
  /** Estimated walk time in whole minutes, rounded up (never shows 0 for a hop). */
  readonly walkTimeMin: number;
}

interface AdjacencyEntry {
  readonly to: string;
  readonly weight: number;
}

/**
 * Immutable routing graph built once from venue_walk_edges. Edges are stored
 * undirected: a single `from/to` pair is walkable in both directions.
 */
export class WalkGraph {
  private readonly adjacency = new Map<string, AdjacencyEntry[]>();

  constructor(nodes: ReadonlyArray<WalkNode>, edges: ReadonlyArray<WalkEdge>, accessibleOnly = false) {
    for (const node of nodes) this.adjacency.set(node.id, []);
    for (const edge of edges) {
      if (accessibleOnly && !edge.isAccessible) continue;
      this.addDirected(edge.fromNodeId, edge.toNodeId, edge.distanceM);
      this.addDirected(edge.toNodeId, edge.fromNodeId, edge.distanceM);
    }
  }

  private addDirected(from: string, to: string, weight: number): void {
    const list = this.adjacency.get(from);
    if (list === undefined) {
      throw new Error(`routing: edge references unknown node "${from}"`);
    }
    list.push({ to, weight });
  }

  has(nodeId: string): boolean {
    return this.adjacency.has(nodeId);
  }

  neighbors(nodeId: string): ReadonlyArray<AdjacencyEntry> {
    return this.adjacency.get(nodeId) ?? [];
  }
}

// ---------------------------------------------------------------------------
// Binary min-heap keyed by tentative distance. Keeps Dijkstra at
// O((V + E) log V) so the Costinesti route stays well under the 2 ms budget.
// ---------------------------------------------------------------------------

interface HeapItem {
  readonly nodeId: string;
  readonly distance: number;
}

class MinHeap {
  private readonly items: HeapItem[] = [];

  get size(): number {
    return this.items.length;
  }

  push(item: HeapItem): void {
    const items = this.items;
    items.push(item);
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent]!.distance <= items[i]!.distance) break;
      [items[parent], items[i]] = [items[i]!, items[parent]!];
      i = parent;
    }
  }

  pop(): HeapItem | undefined {
    const items = this.items;
    const top = items[0];
    if (top === undefined) return undefined;
    const last = items.pop()!;
    if (items.length > 0) {
      items[0] = last;
      this.siftDown(0);
    }
    return top;
  }

  private siftDown(start: number): void {
    const items = this.items;
    const length = items.length;
    let i = start;
    for (;;) {
      const left = i * 2 + 1;
      const right = left + 1;
      let smallest = i;
      if (left < length && items[left]!.distance < items[smallest]!.distance) smallest = left;
      if (right < length && items[right]!.distance < items[smallest]!.distance) smallest = right;
      if (smallest === i) break;
      [items[smallest], items[i]] = [items[i]!, items[smallest]!];
      i = smallest;
    }
  }
}

/**
 * Dijkstra shortest path from `startId` to `goalId`. Returns the node id chain
 * and total distance, or null when the goal is unreachable. Lazy deletion
 * (stale heap entries are skipped) keeps it allocation-light.
 */
export function shortestPath(
  graph: WalkGraph,
  startId: string,
  goalId: string,
): { nodeIds: string[]; distanceM: number } | null {
  if (!graph.has(startId)) throw new Error(`routing: unknown start node "${startId}"`);
  if (!graph.has(goalId)) throw new Error(`routing: unknown goal node "${goalId}"`);

  const distances = new Map<string, number>([[startId, 0]]);
  const previous = new Map<string, string>();
  const settled = new Set<string>();
  const heap = new MinHeap();
  heap.push({ nodeId: startId, distance: 0 });

  while (heap.size > 0) {
    const current = heap.pop()!;
    if (settled.has(current.nodeId)) continue;
    settled.add(current.nodeId);

    if (current.nodeId === goalId) {
      return { nodeIds: reconstructPath(previous, startId, goalId), distanceM: current.distance };
    }

    for (const { to, weight } of graph.neighbors(current.nodeId)) {
      if (settled.has(to)) continue;
      const candidate = current.distance + weight;
      const best = distances.get(to);
      if (best === undefined || candidate < best) {
        distances.set(to, candidate);
        previous.set(to, current.nodeId);
        heap.push({ nodeId: to, distance: candidate });
      }
    }
  }

  return null;
}

function reconstructPath(previous: Map<string, string>, startId: string, goalId: string): string[] {
  const path: string[] = [goalId];
  let node = goalId;
  while (node !== startId) {
    const prev = previous.get(node);
    if (prev === undefined) throw new Error("routing: broken predecessor chain");
    path.push(prev);
    node = prev;
  }
  path.reverse();
  return path;
}

const DEFAULT_GRAPH = new WalkGraph(WALK_NODES, WALK_EDGES, false);
const ACCESSIBLE_GRAPH = new WalkGraph(WALK_NODES, WALK_EDGES, true);

export interface RouteOptions {
  /** When true, excludes edges with is_accessible = false (stairs, barriers). */
  readonly accessibleOnly?: boolean;
}

/**
 * Solves the `Traseu` between two walk-node ids on the Costinesti bundle and
 * returns the Z-2 polyline, distance, and estimated walk time. Throws when the
 * destination is unreachable so callers surface a clear routing error.
 */
export function routeBetween(startId: string, goalId: string, options: RouteOptions = {}): RouteResult {
  const graph = options.accessibleOnly ? ACCESSIBLE_GRAPH : DEFAULT_GRAPH;
  const result = shortestPath(graph, startId, goalId);
  if (result === null) {
    throw new Error(`routing: no walkable path from "${startId}" to "${goalId}"`);
  }

  const polyline = result.nodeIds.map((id) => {
    const position = nodePosition(id);
    return [position.lng, position.lat] as readonly [number, number];
  });

  // Snap to 2 decimals so distance is stable across platforms.
  const distanceM = Math.round(result.distanceM * 100) / 100;

  return {
    nodeIds: result.nodeIds,
    polyline,
    distanceM,
    walkTimeMin: Math.max(1, Math.ceil(distanceM / WALK_SPEED_MPS / 60)),
  };
}

/** Straight-line fallback distance between two coordinates (meters). */
export function directDistanceM(a: GeoPoint, b: GeoPoint): number {
  return Math.round(
    Math.hypot((b.lat - a.lat) * 111_320, (b.lng - a.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180)) *
      100,
  ) / 100;
}
