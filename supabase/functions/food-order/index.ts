/**
 * POST /functions/v1/food-order
 * Places one Tier 5 food order under the "1 order = 1 vendor" rule, enforces
 * the server-side 18+ lock (403 AGE_18_REQUIRED on alcohol OR energy drinks),
 * computes the dual 11%/21% VAT, runs the dual payment rail (Card 180s
 * auth/void hold or Wristband integer-bani double-entry debit), and issues the
 * 118-byte Ed25519 White Island QR. Works 100% offline (Stripe keys unset).
 */

import { resolveFoodBackend } from "../food-menu/backend.ts";
import {
  checkMethod,
  EdgeHttpError,
  jsonResponse,
  mapErrorToResponse,
  readJsonObject,
  serveInDeno,
} from "../food-menu/http.ts";
import { validateOrderBody } from "../food-menu/validation.ts";
import type { FoodDependencies } from "../food-menu/contract.ts";

export function createFoodOrderHandler(
  deps: FoodDependencies = {},
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "POST");
    if (methodError) {
      return methodError;
    }
    try {
      const body = await readJsonObject(request);
      const { vendorId, lines, paymentRail, printFiscalReceipt } = validateOrderBody(body);
      const backend = resolveFoodBackend(deps);
      const auth = backend.resolveAuth(request, { required: true });
      if (!auth) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      const result = await backend.placeOrder({
        auth,
        vendorId,
        lines,
        paymentRail,
        printFiscalReceipt,
      });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createFoodOrderHandler();
export default handler;

serveInDeno(handler);
