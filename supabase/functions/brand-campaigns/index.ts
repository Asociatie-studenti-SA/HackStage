/**
 * GET / POST / PATCH /functions/v1/brand-campaigns
 *
 * - GET: Returns 3-tier ranked brand partner offers for Tab "Colaborări" (Page 4),
 *   enforcing server-side <18 alcohol filtering (0 Ursus deals for minors) and
 *   4 anti-fake baselines.
 * - POST / PATCH: Toggles saved_brand_campaigns bookmarks ("Salvează").
 */

import { resolvePartnersBackend } from "./backend.ts";
import type { PartnersDependencies } from "./contract.ts";
import {
  EdgeHttpError,
  checkMethod,
  jsonResponse,
  mapErrorToResponse,
  readJsonObject,
  serveInDeno,
} from "./http.ts";
import { normalizePlatformFilter, validateBookmarkBody } from "./validation.ts";

export function createBrandCampaignsHandler(
  deps: PartnersDependencies = {},
): (request: Request) => Promise<Response> {
  const hasExplicitDeps = Boolean(deps.backend || deps.env || deps.fetchImpl || deps.now);
  const fixedBackend = hasExplicitDeps ? resolvePartnersBackend(deps) : null;

  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, ["GET", "POST", "PATCH"]);
    if (methodError) {
      return methodError;
    }

    try {
      const backend = fixedBackend ?? resolvePartnersBackend(deps);
      const method = request.method.toUpperCase();

      if (method === "GET") {
        const auth = await backend.resolveAuth(request, { required: false });
        const url = new URL(request.url);
        const platform = normalizePlatformFilter(url.searchParams.get("platform"));
        const savedOnly = url.searchParams.get("saved_only") === "true";
        const result = await backend.listBrandCampaigns({ auth, platform, savedOnly });
        return jsonResponse(200, result);
      }

      const auth = await backend.resolveAuth(request, { required: true });
      if (!auth) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }
      const body = await readJsonObject(request);
      const { campaignId, action } = validateBookmarkBody(body);
      const result = await backend.toggleBookmark({ auth, campaignId, action });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createBrandCampaignsHandler();
export default handler;

serveInDeno(handler);
