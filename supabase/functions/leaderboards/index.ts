/**
 * GET /functions/v1/leaderboards
 * Returns Page 3 Overview Top-3 cards + 10-board drill-down (In-App, TikTok, IG Pro,
 * YouTube, FB Pro x Vizualizări|Aprecieri) + Map Exploration + Primii 100 Verificați,
 * enforcing server-side <18 alcohol exclusion and QUARANTINED_REVIEW gating.
 */

import { checkMethod, jsonResponse, mapErrorToResponse, serveInDeno } from "../_shared/http.ts";
import { resolveRanksBackend } from "./backend.ts";
import { parseLeaderboardsQuery } from "./scoring.ts";
import type { RanksHandlerDependencies } from "./types.ts";

export function createLeaderboardsHandler(
  deps: RanksHandlerDependencies = {},
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "GET");
    if (methodError) {
      return methodError;
    }

    try {
      const url = new URL(request.url);
      const query = parseLeaderboardsQuery(url);
      const backend = resolveRanksBackend(deps);
      const viewer = await backend.resolveViewer(request, { required: false });
      const result = await backend.getLeaderboards({
        viewer,
        query,
        runtime: { env: deps.env, fetchImpl: deps.fetchImpl, now: deps.now },
      });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createLeaderboardsHandler();
export default handler;

serveInDeno(handler);
