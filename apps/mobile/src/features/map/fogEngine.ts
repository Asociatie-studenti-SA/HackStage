/**
 * Dual-layer Fog-of-War engine (docs/SPEC.md Section 7.2 fogEngine.ts).
 *
 * Two grids over the same venue footprint:
 *   - Visual mist grid: 5 m cells (105 × 80 = 8,400 cells) that the Z-3 Skia
 *     layer feathers. Used only for display.
 *   - Authoritative scoring grid: 15 m cells (35 × 27 = 945 cells) synced with
 *     Postgres and used for exploration %. `>= 95%` rounds up to `100%`.
 *
 * An anti-cheat gate rejects GPS jumps `> 12 m/s`, `accuracy_m > 35`, and
 * non-contiguous teleportation before any cell unlocks.
 */

export const VISUAL_GRID = Object.freeze({ cellSizeM: 5, cols: 105, rows: 80 });
export const SCORING_GRID = Object.freeze({ cellSizeM: 15, cols: 35, rows: 27 });

export const SCORING_CELL_COUNT = SCORING_GRID.cols * SCORING_GRID.rows;
export const VISUAL_CELL_COUNT = VISUAL_GRID.cols * VISUAL_GRID.rows;

/** `>= 95%` explored rounds up to a shown `100%` (`Explorat 100%`). */
export const COMPLETION_THRESHOLD_PCT = 95;

/** Anti-cheat limits (Section 7.2). */
export const ANTI_CHEAT = Object.freeze({
  maxSpeedMps: 12,
  maxAccuracyM: 35,
});

export type FogRejectReason = "REJECTED_TELEPORT" | "LOW_ACCURACY" | "REJECTED_SPEED";

export interface ScoringCell {
  readonly x: number;
  readonly y: number;
}

export interface FogSample {
  readonly cell: ScoringCell;
  readonly accuracyM: number;
  readonly speedMps: number;
}

export interface FogUnlockResult {
  readonly accepted: boolean;
  readonly rejectReason: FogRejectReason | null;
  readonly unlockedCellsAdded: number;
}

function cellKey(cell: ScoringCell): string {
  return `${cell.x}:${cell.y}`;
}

function isInsideScoringGrid(cell: ScoringCell): boolean {
  return (
    Number.isInteger(cell.x) &&
    Number.isInteger(cell.y) &&
    cell.x >= 0 &&
    cell.y >= 0 &&
    cell.x < SCORING_GRID.cols &&
    cell.y < SCORING_GRID.rows
  );
}

function isContiguous(from: ScoringCell | null, to: ScoringCell): boolean {
  if (from === null) return true;
  return Math.abs(from.x - to.x) <= 1 && Math.abs(from.y - to.y) <= 1;
}

/**
 * In-memory authoritative scoring state for one explorer. A fresh instance
 * owns its own `Set`, so the production store and the Indoor Walk Simulator
 * never share unlocked cells.
 */
export class FogExplorationState {
  private readonly unlocked = new Set<string>();
  private lastCell: ScoringCell | null = null;

  constructor(initialCells: readonly ScoringCell[] = []) {
    for (const cell of initialCells) {
      if (isInsideScoringGrid(cell)) this.unlocked.add(cellKey(cell));
    }
  }

  get unlockedCount(): number {
    return this.unlocked.size;
  }

  isUnlocked(cell: ScoringCell): boolean {
    return this.unlocked.has(cellKey(cell));
  }

  /** Validates a sample through the anti-cheat gate and unlocks on success. */
  apply(sample: FogSample): FogUnlockResult {
    const reject = (reason: FogRejectReason): FogUnlockResult => ({
      accepted: false,
      rejectReason: reason,
      unlockedCellsAdded: 0,
    });

    if (sample.accuracyM > ANTI_CHEAT.maxAccuracyM) return reject("LOW_ACCURACY");
    if (sample.speedMps > ANTI_CHEAT.maxSpeedMps) return reject("REJECTED_SPEED");
    if (!isInsideScoringGrid(sample.cell)) return reject("REJECTED_TELEPORT");
    if (!isContiguous(this.lastCell, sample.cell)) return reject("REJECTED_TELEPORT");

    const key = cellKey(sample.cell);
    const before = this.unlocked.size;
    this.unlocked.add(key);
    this.lastCell = sample.cell;
    return {
      accepted: true,
      rejectReason: null,
      unlockedCellsAdded: this.unlocked.size - before,
    };
  }

  exploredPct(): number {
    return computeExploredPct(this.unlocked.size);
  }

  snapshot(): ScoringCell[] {
    return [...this.unlocked].map((key) => {
      const [x, y] = key.split(":").map(Number);
      return { x, y };
    });
  }
}

/**
 * Exploration percentage from the raw count of unlocked 15 m cells, applying
 * the `>= 95% -> 100%` completion rule. Returns an integer 0..100.
 */
export function computeExploredPct(unlockedCells: number): number {
  const clamped = Math.min(SCORING_CELL_COUNT, Math.max(0, unlockedCells));
  const raw = (clamped / SCORING_CELL_COUNT) * 100;
  if (raw >= COMPLETION_THRESHOLD_PCT) return 100;
  return Math.floor(raw);
}

export function isExplorationComplete(unlockedCells: number): boolean {
  return computeExploredPct(unlockedCells) >= 100;
}

/** Zones explored out of 8, shown as `6/8 Zone` on the share card and HUD. */
export function zonesExplored(unlockedCells: number, totalZones = 8): number {
  const pct = computeExploredPct(unlockedCells);
  return Math.min(totalZones, Math.round((pct / 100) * totalZones));
}

export interface FogRender {
  /** Effective mist opacity the Z-3 Skia layer uses right now. */
  readonly tintAlpha: number;
  readonly stormMode: boolean;
}

/**
 * Resolves the Z-3 mist opacity. Storm / Evacuation Mode drops it to 28% so
 * shelters and exits stay legible; normal exploration keeps the feathered 52%.
 */
export function resolveFogRender(normalAlpha: number, stormAlpha: number, stormMode: boolean): FogRender {
  return {
    tintAlpha: stormMode ? stormAlpha : normalAlpha,
    stormMode,
  };
}
