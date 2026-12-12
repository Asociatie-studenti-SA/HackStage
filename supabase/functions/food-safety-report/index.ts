/**
 * POST /functions/v1/food-safety-report
 * The +1h biological surveillance funnel: accepts exactly 1 structured report
 * per QR_SCANNED_COMPLETED order (zero free-text; only the 5 issue pills).
 * Stomach-pain/nausea reveals the Zero-Consent Medical CTA and carries the
 * unchecked-by-default GDPR Art. 9 consent, then feeds the 3-signal outbreak
 * engine. Works 100% offline via the deterministic sandbox store.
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
import { validateSafetyBody } from "../food-menu/validation.ts";
import type { FoodDependencies } from "../food-menu/contract.ts";

export function createFoodSafetyReportHandler(
  deps: FoodDependencies = {},
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "POST");
    if (methodError) {
      return methodError;
    }
    try {
      const body = await readJsonObject(request);
      const { orderId, issueTags, medicalConsent, hasPhoto } = validateSafetyBody(body);
      const backend = resolveFoodBackend(deps);
      const auth = backend.resolveAuth(request, { required: true });
      if (!auth) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      const result = await backend.submitSafetyReport({
        auth,
        orderId,
        issueTags,
        medicalConsent,
        hasPhoto,
      });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createFoodSafetyReportHandler();
export default handler;

serveInDeno(handler);
