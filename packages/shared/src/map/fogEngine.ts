// StageBuddy Tier 2 · Dual-layer Fog-of-War engine (docs/SPEC.md Section 7.2).
//
// Two aligned grids cover the same Costinesti bounding box:
//   - Visual mist   : 5 m cells, 105 x 80  = 8 400 cells (Skia render only).
//   - Scoring grid  : 15 m cells, 35 x 27  =   945 cells (Postgres authority).
// The scoring grid drives exploration %, with >= 95% rounding up to 100%.
//
// Every location sample runs the anti-cheat gate first: GPS jumps faster than
// 12 m/s, accuracy worse than 35 m, or a teleport that skips non-adjacent
// scoring cells are rejected (REJECTED_TELEPORT / LOW_ACCURACY) and unlock
// nothing. Pure functions + an explicit session object keep it deterministic
// and offline; location-heartbeat (S15) reuses the same math server-side.

import { VENUE_CENTER, type GeoPoint } from "./venueData.ts";

export const VISUAL_CELL_SIZE_M = 5;
export const VISUAL_GRID_COLS = 105;
export const VISUAL_GRID_ROWS = 80;
export const VISUAL_CELL_COUNT = VISUAL_GRID_COLS * VISUAL_GRID_ROWS; // 8 400

export const SCORING_CELL_SIZE_M = 15;
export const SCORING_GRID_COLS = 35;
export const SCORING_GRID_ROWS = 27;
export const SCORING_CELL_COUNT = SCORING_GRID_COLS * SCORING_GRID_ROWS; // 945

/** Rounds up to Explorat 100% once this fraction of scoring cells is unlocked. */
export const COMPLETION_THRESHOLD = 0.95;

/** Anti-cheat ceilings from SPEC Section 7.2. */
export const MAX_SPEED_MPS = 12;
export const MAX_ACCURACY_M = 35;

const METERS_PER_DEG_LAT = 111_320;

// The bounding box is centered on VENUE_CENTER. Both grids share this origin,
// so a visual cell always nests exactly inside one scoring cell (15 = 3 x 5).
const GRID_WIDTH_M = SCORING_GRID_COLS * SCORING_CELL_SIZE_M; // 525
const GRID_HEIGHT_M = SCORING_GRID_ROWS * SCORING_CELL_SIZE_M; // 405
const METERS_PER_DEG_LNG = METERS_PER_DEG_LAT * Math.cos((VENUE_CENTER.lat * Math.PI) / 180);

const ORIGIN = Object.freeze({
  lat: VENUE_CENTER.lat - GRID_HEIGHT_M / 2 / METERS_PER_DEG_LAT,
  lng: VENUE_CENTER.lng - GRID_WIDTH_M / 2 / METERS_PER_DEG_LNG,
});

export interface Cell {
  readonly x: number;
  readonly y: number;
}

export type RejectionReason = "LOW_ACCURACY" | "REJECTED_TELEPORT" | "OUT_OF_BOUNDS";

export interface LocationSample extends GeoPoint {
  readonly accuracyM: number;
  /** Epoch milliseconds the fix was taken; required to compute speed. */
  readonly timestampMs: number;
  /** Optional device-reported speed; clamps against the derived speed. */
  readonly speedMps?: number;
}

export interface FogUpdateResult {
  readonly accepted: boolean;
  readonly reason: RejectionReason | null;
  /** Scoring cells newly unlocked by this sample (empty when rejected). */
  readonly unlockedCells: ReadonlyArray<Cell>;
  readonly unlockedCellsAdded: number;
  /** Explored percentage after this sample, 0..100 (>= 95% snaps to 100). */
  readonly exploredPct: number;
}

/** Local east/north meters of a point relative to the shared grid origin. */
function toLocalMeters(point: GeoPoint): { east: number; north: number } {
  return {
    east: (point.lng - ORIGIN.lng) * METERS_PER_DEG_LNG,
    north: (point.lat - ORIGIN.lat) * METERS_PER_DEG_LAT,
  };
}

function cellForSize(point: GeoPoint, sizeM: number): Cell {
  const { east, north } = toLocalMeters(point);
  return { x: Math.floor(east / sizeM), y: Math.floor(north / sizeM) };
}

function inBounds(cell: Cell, cols: number, rows: number): boolean {
  return cell.x >= 0 && cell.x < cols && cell.y >= 0 && cell.y < rows;
}

/** Scoring-grid (15 m) cell covering a coordinate. */
export function scoringCell(point: GeoPoint): Cell {
  return cellForSize(point, SCORING_CELL_SIZE_M);
}

/** Visual-grid (5 m) cell covering a coordinate. */
export function visualCell(point: GeoPoint): Cell {
  return cellForSize(point, VISUAL_CELL_SIZE_M);
}

/** The three-by-three block of visual cells nested inside one scoring cell. */
export function visualCellsForScoringCell(cell: Cell): Cell[] {
  const ratio = SCORING_CELL_SIZE_M / VISUAL_CELL_SIZE_M; // 3
  const cells: Cell[] = [];
  for (let dy = 0; dy < ratio; dy += 1) {
    for (let dx = 0; dx < ratio; dx += 1) {
      cells.push({ x: cell.x * ratio + dx, y: cell.y * ratio + dy });
    }
  }
  return cells;
}

const cellKey = (cell: Cell): string => `${cell.x},${cell.y}`;

/** Chebyshev distance: two scoring cells are contiguous when this is <= 1. */
function chebyshev(a: Cell, b: Cell): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

function roundedPct(unlocked: number): number {
  const fraction = unlocked / SCORING_CELL_COUNT;
  if (fraction >= COMPLETION_THRESHOLD) return 100;
  return Math.round(fraction * 1000) / 10;
}

/**
 * Stateful exploration session. Holds the set of unlocked scoring cells plus
 * the last accepted sample, so each new sample can be velocity- and
 * contiguity-checked against the previous one.
 */
export class FogSession {
  private readonly unlocked = new Set<string>();
  private lastSample: LocationSample | null = null;
  private lastCell: Cell | null = null;

  constructor(unlockedCells: Iterable<Cell> = []) {
    for (const cell of unlockedCells) {
      if (inBounds(cell, SCORING_GRID_COLS, SCORING_GRID_ROWS)) this.unlocked.add(cellKey(cell));
    }
  }

  get unlockedCount(): number {
    return this.unlocked.size;
  }

  get exploredPct(): number {
    return roundedPct(this.unlocked.size);
  }

  get isComplete(): boolean {
    return this.unlocked.size / SCORING_CELL_COUNT >= COMPLETION_THRESHOLD;
  }

  hasUnlocked(cell: Cell): boolean {
    return this.unlocked.has(cellKey(cell));
  }

  /** Runs the anti-cheat gate and, if the sample passes, unlocks its cell. */
  ingest(sample: LocationSample): FogUpdateResult {
    const rejection = this.rejectionFor(sample);
    if (rejection !== null) {
      return { accepted: false, reason: rejection, unlockedCells: [], unlockedCellsAdded: 0, exploredPct: this.exploredPct };
    }

    const cell = scoringCell(sample);
    const unlockedCells: Cell[] = [];
    const key = cellKey(cell);
    if (!this.unlocked.has(key)) {
      this.unlocked.add(key);
      unlockedCells.push(cell);
    }

    this.lastSample = sample;
    this.lastCell = cell;

    return {
      accepted: true,
      reason: null,
      unlockedCells,
      unlockedCellsAdded: unlockedCells.length,
      exploredPct: this.exploredPct,
    };
  }

  private rejectionFor(sample: LocationSample): RejectionReason | null {
    if (sample.accuracyM > MAX_ACCURACY_M) return "LOW_ACCURACY";

    const cell = scoringCell(sample);
    if (!inBounds(cell, SCORING_GRID_COLS, SCORING_GRID_ROWS)) return "OUT_OF_BOUNDS";

    const previous = this.lastSample;
    if (previous !== null) {
      const speed = derivedSpeedMps(previous, sample);
      if (speed > MAX_SPEED_MPS) return "REJECTED_TELEPORT";
      if (sample.speedMps !== undefined && sample.speedMps > MAX_SPEED_MPS) return "REJECTED_TELEPORT";
      // A jump to a non-adjacent new scoring cell is a teleport even if the
      // elapsed time makes the average speed look plausible.
      if (this.lastCell !== null && !this.unlocked.has(cellKey(cell)) && chebyshev(this.lastCell, cell) > 1) {
        return "REJECTED_TELEPORT";
      }
    }
    return null;
  }
}

/** Derived ground speed (m/s) between two samples; 0 when time does not advance. */
export function derivedSpeedMps(from: LocationSample, to: LocationSample): number {
  const dtMs = to.timestampMs - from.timestampMs;
  if (dtMs <= 0) {
    // Same or earlier timestamp with any real displacement is a teleport.
    return haversineBetween(from, to) > 0 ? Number.POSITIVE_INFINITY : 0;
  }
  return haversineBetween(from, to) / (dtMs / 1000);
}

function haversineBetween(a: GeoPoint, b: GeoPoint): number {
  const dEast = (b.lng - a.lng) * METERS_PER_DEG_LNG;
  const dNorth = (b.lat - a.lat) * METERS_PER_DEG_LAT;
  return Math.hypot(dEast, dNorth);
}

/** Exploration percentage for a raw unlocked-cell count (>= 95% -> 100). */
export function exploredPercentage(unlockedCount: number): number {
  return roundedPct(Math.min(unlockedCount, SCORING_CELL_COUNT));
}
