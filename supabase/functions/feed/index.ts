/**
 * GET /functions/v1/feed?cursor=<str>&limit=<int>
 * Returns public READY FeedVideo items ordered newest-first with opaque keyset cursor.
 */

import { resolveBackend } from "../_shared/backend.ts";
import { checkMethod, jsonResponse, mapErrorToResponse, serveInDeno } from "../_shared/http.ts";
import type { HandlerDependencies } from "../_shared/types.ts";
import { validateFeedQuery } from "../_shared/validation.ts";

export function createFeedHandler(deps: HandlerDependencies = {}): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "GET");
    if (methodError) {
      return methodError;
    }

    try {
      const url = new URL(request.url);
      const { cursor, limit } = validateFeedQuery(url);
      const backend = resolveBackend(deps);
      const auth = await backend.resolveAuth(request, { required: false });
      const result = await backend.getFeed({
        viewerId: auth?.userId ?? null,
        cursor,
        limit,
      });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createFeedHandler();
export default handler;

serveInDeno(handler);
