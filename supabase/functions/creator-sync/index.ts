/**
 * POST /functions/v1/creator-sync
 * Validates YouTube / TikTok / IG Pro / FB Pro creator handles, enforces Creator Pro /
 * FB Page rules, runs the 5-layer anti-fraud gate, and publishes verified clips or
 * routes anomalous entries calmly to QUARANTINED_REVIEW.
 */

import { checkMethod, jsonResponse, mapErrorToResponse, readJsonObject, serveInDeno } from "../_shared/http.ts";
import { EdgeHttpError } from "../_shared/types.ts";
import { validateCreatorSyncBody } from "../leaderboards/anti-fraud.ts";
import { resolveRanksBackend } from "../leaderboards/backend.ts";
import type { RanksHandlerDependencies } from "../leaderboards/types.ts";

export function createCreatorSyncHandler(
  deps: RanksHandlerDependencies = {},
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "POST");
    if (methodError) {
      return methodError;
    }

    try {
      const body = await readJsonObject(request);
      const input = validateCreatorSyncBody(body);
      const backend = resolveRanksBackend(deps);
      const viewer = await backend.resolveViewer(request, { required: true });
      if (!viewer.userId) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }

      const result = await backend.syncCreator({
        viewer,
        input,
        runtime: { env: deps.env, fetchImpl: deps.fetchImpl, now: deps.now },
      });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createCreatorSyncHandler();
export default handler;

serveInDeno(handler);
