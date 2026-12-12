/**
 * GET /functions/v1/venue-bundle
 * Returns the seeded Costinești offline venue bundle:
 * { venue_center, zones, pois, walk_edges, walk_nodes }.
 */

import { checkMethod, jsonResponse, mapErrorToResponse, serveInDeno } from "../_shared/http.ts";
import { resolveMapBackend } from "./backend.ts";
import type { MapHandlerDependencies } from "./types.ts";

export function createVenueBundleHandler(
  deps: MapHandlerDependencies = {},
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "GET");
    if (methodError) {
      return methodError;
    }

    try {
      const backend = resolveMapBackend(deps);
      const bundle = await backend.getVenueBundle();
      return jsonResponse(200, bundle);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createVenueBundleHandler();
export default handler;

serveInDeno(handler);
