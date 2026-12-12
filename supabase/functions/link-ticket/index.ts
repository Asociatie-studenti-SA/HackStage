/**
 * POST /functions/v1/link-ticket
 * Validates festival ticket + DOB + under-16 parental consent and returns TicketJwtClaims.
 */

import { resolveBackend } from "../_shared/backend.ts";
import { checkMethod, jsonResponse, mapErrorToResponse, readJsonObject, serveInDeno } from "../_shared/http.ts";
import { EdgeHttpError, type HandlerDependencies } from "../_shared/types.ts";
import { validateLinkTicketBody } from "../_shared/validation.ts";

export function createLinkTicketHandler(deps: HandlerDependencies = {}): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "POST");
    if (methodError) {
      return methodError;
    }

    try {
      const body = await readJsonObject(request);
      const referenceDate = deps.now ? deps.now() : new Date();
      const { ticketCode, dob, parentalConsentToken } = validateLinkTicketBody(body, referenceDate);

      const backend = resolveBackend(deps);
      const auth = await backend.resolveAuth(request, { required: true });
      if (!auth) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }

      const result = await backend.linkTicket({
        viewerId: auth.userId,
        appRole: auth.appRole,
        ticketCode,
        dob,
        parentalConsentToken,
        referenceDate,
      });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createLinkTicketHandler();
export default handler;

serveInDeno(handler);
