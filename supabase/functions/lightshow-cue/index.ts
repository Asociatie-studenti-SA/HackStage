/**
 * POST /functions/v1/lightshow-cue
 * Runs the 3-ping min-RTT clock-offset handshake and returns an epilepsy-safe
 * synchronized flash cue: start_at_utc = server_now + 2000ms, frequency hard
 * clamped to <= 2.5 Hz (<= 0.5 Hz Gentle Glow), and the Full-Screen Safe Mosaic
 * palette with saturated red banned. Works 100% offline via the sandbox store.
 */

import { resolveStageBackend } from "../stage-schedule/backend.ts";
import {
  checkMethod,
  jsonResponse,
  mapErrorToResponse,
  readJsonObject,
  serveInDeno,
} from "../stage-schedule/http.ts";
import { validateLightshowBody } from "../stage-schedule/validation.ts";
import type { StageDependencies } from "../stage-schedule/contract.ts";

export function createLightshowCueHandler(
  deps: StageDependencies = {},
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "POST");
    if (methodError) {
      return methodError;
    }
    try {
      const body = await readJsonObject(request);
      const { artistId, pings } = validateLightshowBody(body);
      const backend = resolveStageBackend(deps);
      const result = await backend.buildLightshowCue({ artistId, pings });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createLightshowCueHandler();
export default handler;

serveInDeno(handler);
