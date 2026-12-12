/**
 * POST /functions/v1/users/:id/follow (or /functions/v1/follow with target_user_id)
 * Follows or unfollows another user while preventing self-follows.
 */

import { resolveBackend } from "../_shared/backend.ts";
import {
  checkMethod,
  extractSegmentParam,
  jsonResponse,
  mapErrorToResponse,
  readJsonObject,
  serveInDeno,
} from "../_shared/http.ts";
import { EdgeHttpError, type HandlerDependencies } from "../_shared/types.ts";
import { validateFollowBody } from "../_shared/validation.ts";

const USER_ID_PATTERNS = [/\/users\/([^/]+)\/follow\/?$/, /\/follow\/([^/]+)\/?$/] as const;

export function createFollowHandler(deps: HandlerDependencies = {}): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "POST");
    if (methodError) {
      return methodError;
    }

    try {
      const url = new URL(request.url);
      const pathUserId = extractSegmentParam(url.pathname, USER_ID_PATTERNS);
      const queryUserId =
        (url.searchParams.get("target_user_id") ?? url.searchParams.get("user_id"))?.trim() || null;
      const body = await readJsonObject(request);
      const { targetUserId, action } = validateFollowBody(body, pathUserId, queryUserId);

      const backend = resolveBackend(deps);
      const auth = await backend.resolveAuth(request, { required: true });
      if (!auth) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }

      const result = await backend.followUser({
        viewerId: auth.userId,
        targetUserId,
        action,
      });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createFollowHandler();
export default handler;

serveInDeno(handler);
