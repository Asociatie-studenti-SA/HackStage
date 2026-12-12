/**
 * PATCH /functions/v1/user-settings
 * Updates caller's writable settings and hides public clips when is_public_account turns false.
 */

import { resolveBackend } from "../_shared/backend.ts";
import { checkMethod, jsonResponse, mapErrorToResponse, readJsonObject, serveInDeno } from "../_shared/http.ts";
import { EdgeHttpError, type HandlerDependencies } from "../_shared/types.ts";
import { validateUserSettingsPatch } from "../_shared/validation.ts";

export function createUserSettingsHandler(deps: HandlerDependencies = {}): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "PATCH");
    if (methodError) {
      return methodError;
    }

    try {
      const body = await readJsonObject(request);
      const patch = validateUserSettingsPatch(body);
      const backend = resolveBackend(deps);
      const auth = await backend.resolveAuth(request, { required: true });
      if (!auth) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }

      const result = await backend.updateUserSettings({
        viewerId: auth.userId,
        patch,
      });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createUserSettingsHandler();
export default handler;

serveInDeno(handler);
