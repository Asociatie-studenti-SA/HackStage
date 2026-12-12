/**
 * POST /functions/v1/videos/:id/engage (or /functions/v1/engage with video_id)
 * Applies like/unlike/save/unsave/share/comment and returns refreshed engagement state.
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
import { validateEngageBody } from "../_shared/validation.ts";

const VIDEO_ID_PATTERNS = [/\/videos\/([^/]+)\/engage\/?$/, /\/engage\/([^/]+)\/?$/] as const;

export function createEngageHandler(deps: HandlerDependencies = {}): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "POST");
    if (methodError) {
      return methodError;
    }

    try {
      const url = new URL(request.url);
      const pathVideoId = extractSegmentParam(url.pathname, VIDEO_ID_PATTERNS);
      const queryVideoId = url.searchParams.get("video_id")?.trim() || null;
      const body = await readJsonObject(request);
      const { videoId, action, commentText } = validateEngageBody(body, pathVideoId, queryVideoId);

      const backend = resolveBackend(deps);
      const auth = await backend.resolveAuth(request, { required: true });
      if (!auth) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }

      const result = await backend.engageVideo({
        viewerId: auth.userId,
        videoId,
        action,
        commentText,
      });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createEngageHandler();
export default handler;

serveInDeno(handler);
