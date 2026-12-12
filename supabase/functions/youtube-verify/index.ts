/**
 * POST /functions/v1/youtube-verify
 *
 * <500ms YouTube Bio-Code Challenge ("SB-XXXX") & Verification via
 * YouTube Data API v3 channels.list?forHandle when YOUTUBE_API_KEY is set,
 * or deterministic offline sandbox lookup when unset.
 * Never reads EXPO_PUBLIC_* secrets or leaks server API keys.
 */

import { resolvePartnersBackend } from "../brand-campaigns/backend.ts";
import type { PartnersDependencies } from "../brand-campaigns/contract.ts";
import {
  EdgeHttpError,
  checkMethod,
  jsonResponse,
  mapErrorToResponse,
  readJsonObject,
  serveInDeno,
} from "../brand-campaigns/http.ts";
import { validateYouTubeVerifyBody } from "../brand-campaigns/validation.ts";

export function createYouTubeVerifyHandler(
  deps: PartnersDependencies = {},
): (request: Request) => Promise<Response> {
  const hasExplicitDeps = Boolean(deps.backend || deps.env || deps.fetchImpl || deps.now);
  const fixedBackend = hasExplicitDeps ? resolvePartnersBackend(deps) : null;

  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, ["POST"]);
    if (methodError) {
      return methodError;
    }

    try {
      const backend = fixedBackend ?? resolvePartnersBackend(deps);
      const auth = await backend.resolveAuth(request, { required: true });
      if (!auth) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      const body = await readJsonObject(request);
      const input = validateYouTubeVerifyBody(body);
      const result = await backend.handleYouTubeVerify({
        auth,
        action: input.action,
        handle: input.handle,
        bioCode: input.bioCode,
        challengeId: input.challengeId,
      });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createYouTubeVerifyHandler();
export default handler;

serveInDeno(handler);
