/**
 * GET / POST / PATCH /functions/v1/friends
 * Friend list (pending|accepted|blocked), invite/accept/decline/cancel/block/unblock/remove
 * transitions, and Romanian comma-below initials badge computation (AM/IO).
 */

import {
  corsPreflightResponse,
  errorResponse,
  jsonResponse,
  mapErrorToResponse,
  readJsonObject,
  serveInDeno,
} from "../_shared/http.ts";
import { EdgeHttpError } from "../_shared/types.ts";
import { resolveMapBackend } from "../venue-bundle/backend.ts";
import {
  validateFriendInviteBody,
  validateFriendPatchBody,
  validateFriendsStatusQuery,
} from "../venue-bundle/validation.ts";
import type { MapHandlerDependencies } from "../venue-bundle/types.ts";

export function createFriendsHandler(
  deps: MapHandlerDependencies = {},
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const method = request.method.toUpperCase();
    if (method === "OPTIONS") {
      return corsPreflightResponse();
    }
    if (method !== "GET" && method !== "POST" && method !== "PATCH") {
      return errorResponse(405, "METHOD_NOT_ALLOWED");
    }

    try {
      const backend = resolveMapBackend(deps);
      const auth = await backend.resolveAuth(request, { required: true });
      if (!auth) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }

      if (method === "GET") {
        const status = validateFriendsStatusQuery(new URL(request.url));
        const result = await backend.listFriends({ viewerId: auth.userId, status });
        return jsonResponse(200, result);
      }

      const body = await readJsonObject(request);
      if (method === "POST") {
        const { addresseeId, handle } = validateFriendInviteBody(body);
        const result = await backend.inviteFriend({
          viewerId: auth.userId,
          addresseeId,
          handle,
        });
        return jsonResponse(200, result);
      }

      const { friendshipId, targetUserId, action } = validateFriendPatchBody(body);
      const result = await backend.updateFriendship({
        viewerId: auth.userId,
        friendshipId,
        targetUserId,
        action,
      });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createFriendsHandler();
export default handler;

serveInDeno(handler);
