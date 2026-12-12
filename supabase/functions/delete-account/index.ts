/**
 * DELETE /functions/v1/delete-account
 * Performs GDPR Art. 17 erasure of user data, cascading profile/settings/videos/engagement
 * and scrubbing PII on linked tickets.
 */

import { resolveBackend } from "../_shared/backend.ts";
import { checkMethod, jsonResponse, mapErrorToResponse, serveInDeno } from "../_shared/http.ts";
import { EdgeHttpError, type HandlerDependencies } from "../_shared/types.ts";

export function createDeleteAccountHandler(
  deps: HandlerDependencies = {},
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "DELETE");
    if (methodError) {
      return methodError;
    }

    try {
      const backend = resolveBackend(deps);
      const auth = await backend.resolveAuth(request, { required: true });
      if (!auth) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }

      const result = await backend.deleteAccount({ viewerId: auth.userId });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createDeleteAccountHandler();
export default handler;

serveInDeno(handler);
