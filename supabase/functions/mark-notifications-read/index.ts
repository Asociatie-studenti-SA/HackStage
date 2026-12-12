/**
 * POST /functions/v1/mark-notifications-read
 * Marks caller's notifications read by notification_ids or all: true.
 */

import { resolveBackend } from "../_shared/backend.ts";
import { checkMethod, jsonResponse, mapErrorToResponse, readJsonObject, serveInDeno } from "../_shared/http.ts";
import { EdgeHttpError, type HandlerDependencies } from "../_shared/types.ts";
import { validateMarkNotificationsReadBody } from "../_shared/validation.ts";

export function createMarkNotificationsReadHandler(
  deps: HandlerDependencies = {},
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "POST");
    if (methodError) {
      return methodError;
    }

    try {
      const body = await readJsonObject(request);
      const parsed = validateMarkNotificationsReadBody(body);
      const backend = resolveBackend(deps);
      const auth = await backend.resolveAuth(request, { required: true });
      if (!auth) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }

      const result = await backend.markNotificationsRead({
        viewerId: auth.userId,
        all: parsed.all,
        notificationIds: parsed.notificationIds,
      });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createMarkNotificationsReadHandler();
export default handler;

serveInDeno(handler);
