/**
 * GET /functions/v1/food-menu
 * Returns Tier 5 "Mâncare" vendors and their 11%/21% VAT-tagged SKUs with the
 * 3-layer 18+ lock applied at the menu-render layer: alcohol AND energy-drink
 * tiles are flagged age_locked for minors & unverified Guests (docs: 10.1).
 * Optional ?vendor=<slug> and ?cuisine=oferte|chinezesc|traditional|vegan.
 * Works 100% offline via the deterministic sandbox store.
 */

import { resolveFoodBackend } from "./backend.ts";
import {
  checkMethod,
  getQueryParam,
  jsonResponse,
  mapErrorToResponse,
  serveInDeno,
} from "./http.ts";
import type { FoodDependencies } from "./contract.ts";

export function createFoodMenuHandler(
  deps: FoodDependencies = {},
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "GET");
    if (methodError) {
      return methodError;
    }
    try {
      const backend = resolveFoodBackend(deps);
      const auth = backend.resolveAuth(request, { required: false });
      const result = await backend.getMenu({
        auth,
        vendorSlug: getQueryParam(request, "vendor"),
        cuisine: getQueryParam(request, "cuisine"),
      });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createFoodMenuHandler();
export default handler;

serveInDeno(handler);
