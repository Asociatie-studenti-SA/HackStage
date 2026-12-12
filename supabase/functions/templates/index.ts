/**
 * GET /functions/v1/templates?category=toate|prietenie|dans|mancare|noapte
 * Returns active video templates ordered by trend_rank plus latest playbook_version.
 */

import { resolveBackend } from "../_shared/backend.ts";
import { checkMethod, jsonResponse, mapErrorToResponse, serveInDeno } from "../_shared/http.ts";
import type { HandlerDependencies } from "../_shared/types.ts";
import { validateTemplatesCategory } from "../_shared/validation.ts";

export function createTemplatesHandler(deps: HandlerDependencies = {}): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "GET");
    if (methodError) {
      return methodError;
    }

    try {
      const url = new URL(request.url);
      const category = validateTemplatesCategory(url);
      const backend = resolveBackend(deps);
      const result = await backend.getTemplates({ category });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createTemplatesHandler();
export default handler;

serveInDeno(handler);
