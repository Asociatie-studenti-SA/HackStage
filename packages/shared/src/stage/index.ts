/**
 * Tier 3 Pe scenă shared barrel (docs/SPEC.md Section 8).
 *
 * Re-exports the live stage catalog, the numberless sentiment bar rules, the
 * epilepsy-safe lightshow clamp, and the SET ANULAT / weather helpers. The
 * monorepo root `packages/shared/src/index.ts` is intentionally NOT edited for
 * this tier; consumers import from "@stagebuddy/shared/stage" via this file.
 */

export * from "./catalog.ts";
export * from "./sentiment.ts";
export * from "./lightshow.ts";
export * from "./weather.ts";
