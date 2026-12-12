// StageBuddy Tier 2 · Harta shared module barrel (docs/SPEC.md Section 7.2).
// Re-exports the offline Costinesti bundle, the Dijkstra Traseu router, and the
// dual-layer Fog-of-War engine. The shared package root (src/index.ts) is owned
// by another task and is not edited here; consumers import "@stagebuddy/shared"
// map pieces from this submodule path.

export * from "./venueData.ts";
export * from "./routing.ts";
export * from "./fogEngine.ts";
