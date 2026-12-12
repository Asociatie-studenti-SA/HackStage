/**
 * GET /functions/v1/stage-schedule
 * Returns the Tier 3 "Pe scenă" schedule: stages, the LIVE artist (with its
 * numberless split bar + reveal/quorum state and PUBLIC_BAR | PRIVATE_FOH_PULSE
 * mode), the "Urmează" lineup, top tracks, and the 2-camera livestreams.
 * Works 100% offline via the deterministic sandbox store.
 */

import { resolveStageBackend } from "./backend.ts";
import { checkMethod, jsonResponse, mapErrorToResponse, serveInDeno } from "./http.ts";
import type { StageDependencies } from "./contract.ts";

export function createStageScheduleHandler(
  deps: StageDependencies = {},
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "GET");
    if (methodError) {
      return methodError;
    }
    try {
      const backend = resolveStageBackend(deps);
      const result = await backend.getSchedule();
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createStageScheduleHandler();
export default handler;

serveInDeno(handler);
