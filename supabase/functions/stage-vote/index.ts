/**
 * POST /functions/v1/stage-vote
 * Casts or toggles one linked-ticket vote on the numberless split bar.
 * Enforces the linked-ticket gate (403), the 5s toggle cooldown (429), and the
 * HTTP 409 "Live set ended — voting closed" window (+5s grace). The response
 * exposes split fractions only — never raw counts — and reveals the bar only
 * once quorum (>= 25 verified votes) is reached.
 */

import { resolveStageBackend } from "../stage-schedule/backend.ts";
import {
  checkMethod,
  EdgeHttpError,
  jsonResponse,
  mapErrorToResponse,
  readJsonObject,
  serveInDeno,
} from "../stage-schedule/http.ts";
import { validateVoteBody } from "../stage-schedule/validation.ts";
import type { StageDependencies } from "../stage-schedule/contract.ts";

export function createStageVoteHandler(
  deps: StageDependencies = {},
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "POST");
    if (methodError) {
      return methodError;
    }
    try {
      const body = await readJsonObject(request);
      const { artistId, direction } = validateVoteBody(body);
      const backend = resolveStageBackend(deps);
      const auth = backend.resolveAuth(request, { required: true });
      if (!auth) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      const result = await backend.castVote({ auth, artistId, direction });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createStageVoteHandler();
export default handler;

serveInDeno(handler);
