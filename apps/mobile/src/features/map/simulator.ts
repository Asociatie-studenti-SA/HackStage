/**
 * Indoor HALO Demo Walk Simulator (Skill Block 2, Z-7 control).
 *
 * Gated strictly behind `__DEV__ || DEMO_SIMULATOR_ENABLED` and unlocked by
 * tapping `Versiunea 1.0.0` five times in Setări. The simulator drives a
 * SEPARATE `FogExplorationState`, so simulated walking NEVER pollutes the
 * production `map_first_100_finishers` scoring state.
 */

import { FogExplorationState, SCORING_GRID, type FogSample, type ScoringCell } from "./fogEngine.ts";

/** Taps on `Versiunea 1.0.0` required to toggle the simulator. */
export const SIMULATOR_UNLOCK_TAPS = 5;

export interface SimulatorGate {
  readonly isDev: boolean;
  readonly demoEnabled: boolean;
}

/** The simulator may run only in dev builds or when the demo flag is on. */
export function isSimulatorAvailable(gate: SimulatorGate): boolean {
  return gate.isDev || gate.demoEnabled;
}

export interface VersionTapState {
  readonly taps: number;
  readonly simulatorUnlocked: boolean;
}

export function createVersionTapState(): VersionTapState {
  return { taps: 0, simulatorUnlocked: false };
}

/** Registers one tap on the version label; unlocks at the 5th tap, then resets. */
export function registerVersionTap(state: VersionTapState): VersionTapState {
  const taps = state.taps + 1;
  if (taps >= SIMULATOR_UNLOCK_TAPS) {
    return { taps: 0, simulatorUnlocked: !state.simulatorUnlocked };
  }
  return { taps, simulatorUnlocked: state.simulatorUnlocked };
}

/**
 * A self-contained simulator session. It owns its own fog state and exposes
 * the production state only for a read-only comparison; it can never mutate it.
 */
export class IndoorWalkSimulator {
  private readonly demoState = new FogExplorationState();
  private readonly gate: SimulatorGate;
  private cursor: ScoringCell = { x: 0, y: 0 };

  constructor(gate: SimulatorGate) {
    if (!isSimulatorAvailable(gate)) {
      throw new Error("Indoor Walk Simulator is gated behind __DEV__ || DEMO_SIMULATOR_ENABLED");
    }
    this.gate = gate;
  }

  get available(): boolean {
    return isSimulatorAvailable(this.gate);
  }

  /** Simulated unlocked cells — never the production count. */
  get demoUnlockedCount(): number {
    return this.demoState.unlockedCount;
  }

  demoExploredPct(): number {
    return this.demoState.exploredPct();
  }

  /** Walks one contiguous step inside the scoring grid using clean samples. */
  step(direction: "up" | "down" | "left" | "right"): void {
    const next = this.nextCell(direction);
    const sample: FogSample = { cell: next, accuracyM: 5, speedMps: 1.2 };
    const result = this.demoState.apply(sample);
    if (result.accepted) this.cursor = next;
  }

  private nextCell(direction: "up" | "down" | "left" | "right"): ScoringCell {
    const deltas = {
      up: { x: 0, y: -1 },
      down: { x: 0, y: 1 },
      left: { x: -1, y: 0 },
      right: { x: 1, y: 0 },
    } as const;
    const delta = deltas[direction];
    return {
      x: Math.min(SCORING_GRID.cols - 1, Math.max(0, this.cursor.x + delta.x)),
      y: Math.min(SCORING_GRID.rows - 1, Math.max(0, this.cursor.y + delta.y)),
    };
  }
}

/**
 * Proves isolation: a simulator session shares no unlocked cells with the
 * production state. Returns `true` when the two states are fully independent.
 */
export function simulatorIsolatedFrom(
  production: FogExplorationState,
  simulator: IndoorWalkSimulator,
): boolean {
  const productionBefore = production.unlockedCount;
  simulator.step("right");
  simulator.step("down");
  return production.unlockedCount === productionBefore;
}
