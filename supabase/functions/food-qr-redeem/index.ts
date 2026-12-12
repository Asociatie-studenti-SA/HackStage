/**
 * POST /functions/v1/food-qr-redeem
 * Vendor KDS redemption: verifies the 118-byte Ed25519 White Island QR and
 * burns the single-use nonce, rejecting any offline lane_id double-scan or
 * nonce double-pickup (409). Alcohol/energy orders return an AMBER
 * "VERIFICĂ BRĂȚARA 18+" flood that blocks auto-dismiss until the wristband
 * 18+ check clears. Works 100% offline via the deterministic sandbox store.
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
import { validateRedeemBody } from "../food-menu/validation.ts";
import type { FoodDependencies } from "../food-menu/contract.ts";

export function createFoodQrRedeemHandler(
  deps: FoodDependencies = {},
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "POST");
    if (methodError) {
      return methodError;
    }
    try {
      const body = await readJsonObject(request);
      const { qrPayload, laneId, wristbandVerified18Plus } = validateRedeemBody(body);
      const backend = resolveFoodBackend(deps);
      const auth = backend.resolveAuth(request, { required: true });
      if (!auth) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      const result = await backend.redeemQr({
        auth,
        qrPayload,
        laneId,
        wristbandVerified18Plus,
      });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createFoodQrRedeemHandler();
export default handler;

serveInDeno(handler);
