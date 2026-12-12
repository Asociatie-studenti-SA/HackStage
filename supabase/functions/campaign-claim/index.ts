/**
 * POST /functions/v1/campaign-claim
 *
 * Atomically decrements campaign slots & budget with a 24h claim TTL,
 * enforces EU DSA Art. 28 18+ age verification & 4 anti-fake baselines,
 * locks TIER_A_BRAND_AD / Original Mic + #publicitate disclosure, and
 * emits the stagebuddy://create?campaign_id={id} handoff deep link.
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
import { validateCampaignClaimBody } from "../brand-campaigns/validation.ts";

export function createCampaignClaimHandler(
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
      const input = validateCampaignClaimBody(body);
      const result = await backend.claimCampaign({
        auth,
        campaignId: input.campaignId,
        audioChoice: input.audioChoice,
        videoId: input.videoId,
      });
      return jsonResponse(201, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createCampaignClaimHandler();
export default handler;

serveInDeno(handler);
