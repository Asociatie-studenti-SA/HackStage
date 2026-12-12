/**
 * POST /functions/v1/location-heartbeat
 * Enforces GDPR share_location_on_map opt-in, velocity <= 12 m/s, accuracy <= 35 m,
 * unlocks 15m Fog-of-War scoring cells (>=95% -> 100%), invokes ACID claim_map_finisher
 * (ranks 1..100), and returns visible friend pins strictly filtered to < 10 minutes.
 */

import { checkMethod, jsonResponse, mapErrorToResponse, readJsonObject, serveInDeno } from "../_shared/http.ts";
import { EdgeHttpError } from "../_shared/types.ts";
import { resolveMapBackend } from "../venue-bundle/backend.ts";
import { validateLocationHeartbeatBody } from "../venue-bundle/validation.ts";
import type { MapHandlerDependencies } from "../venue-bundle/types.ts";

export function createLocationHeartbeatHandler(
  deps: MapHandlerDependencies = {},
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "POST");
    if (methodError) {
      return methodError;
    }

    try {
      const body = await readJsonObject(request);
      const input = validateLocationHeartbeatBody(body);
      const backend = resolveMapBackend(deps);
      const auth = await backend.resolveAuth(request, { required: true });
      if (!auth) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }

      const result = await backend.postLocationHeartbeat({
        viewerId: auth.userId,
        input,
      });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createLocationHeartbeatHandler();
export default handler;

serveInDeno(handler);
