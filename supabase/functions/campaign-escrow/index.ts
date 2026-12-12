/**
 * GET / POST /functions/v1/campaign-escrow
 *
 * Manages T+0h deliverable submission (Legea 363/2007 #publicitate, OUG 18/2026
 * anti-greenwashing, Vision competitor-exclusion guard, SHA-256 tag snapshot),
 * T+24h / T+48h / T+72h escrow ledger transitions, and payout settlement
 * (wristband 0-RON-fee vs Stripe/IBAN w/ Romanian Fiscal Code Art. 114 10% tax).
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
import { requireEntityId, validateEscrowBody } from "../brand-campaigns/validation.ts";

export function createCampaignEscrowHandler(
  deps: PartnersDependencies = {},
): (request: Request) => Promise<Response> {
  const hasExplicitDeps = Boolean(deps.backend || deps.env || deps.fetchImpl || deps.now);
  const fixedBackend = hasExplicitDeps ? resolvePartnersBackend(deps) : null;

  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, ["GET", "POST"]);
    if (methodError) {
      return methodError;
    }

    try {
      const backend = fixedBackend ?? resolvePartnersBackend(deps);
      const auth = await backend.resolveAuth(request, { required: true });
      if (!auth) {
        throw new EdgeHttpError(401, "UNAUTHORIZED");
      }

      if (request.method.toUpperCase() === "GET") {
        const url = new URL(request.url);
        const rawClaimId = url.searchParams.get("claim_id");
        const claimId = rawClaimId ? requireEntityId(rawClaimId, "claim_id") : undefined;
        const result = await backend.getEscrowLedger({ auth, claimId });
        return jsonResponse(200, result);
      }

      const body = await readJsonObject(request);
      const input = validateEscrowBody(body);
      const result = await backend.transitionEscrow({ auth, input });
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createCampaignEscrowHandler();
export default handler;

serveInDeno(handler);
