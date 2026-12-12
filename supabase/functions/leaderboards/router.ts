/**
 * Unified Tier 4 Web Fetch router and test barrel for /functions/v1/leaderboards
 * and /functions/v1/creator-sync.
 */

import { corsPreflightResponse, errorResponse } from "../_shared/http.ts";
import { createCreatorSyncHandler } from "../creator-sync/index.ts";
import { createLeaderboardsHandler } from "./index.ts";
import type { RanksHandlerDependencies } from "./types.ts";

export { resolveRanksBackend } from "./backend.ts";
export {
  assertCreatorAccountEligible,
  normalizeAndValidateHandle,
  resolveFestivalWindow,
  runFiveLayerAntiFraud,
  validateCreatorSyncBody,
} from "./anti-fraud.ts";
export {
  BOARD_CATALOG,
  classifyPollTier,
  computeLeaderboardScore,
  getBoardCatalog,
  parseLeaderboardsQuery,
  PODIUM_MEDAL_TOKENS,
  VIDEO_BOARD_IDS,
  VIDEO_PLATFORMS,
} from "./scoring.ts";
export {
  createRanksSandboxStore,
  getDefaultRanksSandboxStore,
  resetDefaultRanksSandboxStore,
  type RanksSandboxStore,
  type RanksSandboxStoreOptions,
} from "./sandbox-store.ts";
export { createRanksSupabaseAdapter, type RanksSupabaseAdapterConfig } from "./supabase-adapter.ts";
export * from "./types.ts";

function normalizeFunctionPath(pathname: string): string {
  const withoutPrefix = pathname.replace(/^\/functions\/v1(?=\/|$)/, "");
  const trimmed = withoutPrefix.replace(/\/+$/g, "");
  return trimmed || "/";
}

export function createRanksFunctionsRouter(
  deps: RanksHandlerDependencies = {},
): (request: Request) => Promise<Response> {
  const handleLeaderboards = createLeaderboardsHandler(deps);
  const handleCreatorSync = createCreatorSyncHandler(deps);

  return async (request: Request): Promise<Response> => {
    if (request.method.toUpperCase() === "OPTIONS") {
      return corsPreflightResponse();
    }

    const path = normalizeFunctionPath(new URL(request.url).pathname);

    if (path === "/leaderboards") {
      return handleLeaderboards(request);
    }
    if (path === "/creator-sync") {
      return handleCreatorSync(request);
    }

    return errorResponse(404, "ROUTE_NOT_FOUND");
  };
}
