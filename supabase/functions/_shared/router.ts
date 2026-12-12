/**
 * Unified Web Fetch router mapping all 8 docs/SPEC.md Section 5.1 Edge Function
 * endpoints to their respective handlers.
 */

import { createDeleteAccountHandler } from "../delete-account/index.ts";
import { createEngageHandler } from "../engage/index.ts";
import { createFeedHandler } from "../feed/index.ts";
import { createFollowHandler } from "../follow/index.ts";
import { createLinkTicketHandler } from "../link-ticket/index.ts";
import { createMarkNotificationsReadHandler } from "../mark-notifications-read/index.ts";
import { createTemplatesHandler } from "../templates/index.ts";
import { createUserSettingsHandler } from "../user-settings/index.ts";
import { corsPreflightResponse, errorResponse } from "./http.ts";
import type { HandlerDependencies } from "./types.ts";

function normalizeFunctionPath(pathname: string): string {
  const withoutPrefix = pathname.replace(/^\/functions\/v1(?=\/|$)/, "");
  const trimmed = withoutPrefix.replace(/\/+$/g, "");
  return trimmed || "/";
}

export function createFunctionsRouter(deps: HandlerDependencies = {}): (request: Request) => Promise<Response> {
  const handleFeed = createFeedHandler(deps);
  const handleTemplates = createTemplatesHandler(deps);
  const handleEngage = createEngageHandler(deps);
  const handleFollow = createFollowHandler(deps);
  const handleUserSettings = createUserSettingsHandler(deps);
  const handleMarkNotificationsRead = createMarkNotificationsReadHandler(deps);
  const handleDeleteAccount = createDeleteAccountHandler(deps);
  const handleLinkTicket = createLinkTicketHandler(deps);

  return async (request: Request): Promise<Response> => {
    if (request.method.toUpperCase() === "OPTIONS") {
      return corsPreflightResponse();
    }

    const path = normalizeFunctionPath(new URL(request.url).pathname);

    if (path === "/feed") {
      return handleFeed(request);
    }
    if (path === "/templates") {
      return handleTemplates(request);
    }
    if (path === "/engage" || /^\/engage\/[^/]+$/.test(path) || /^\/videos\/[^/]+\/engage$/.test(path)) {
      return handleEngage(request);
    }
    if (path === "/follow" || /^\/follow\/[^/]+$/.test(path) || /^\/users\/[^/]+\/follow$/.test(path)) {
      return handleFollow(request);
    }
    if (path === "/user-settings") {
      return handleUserSettings(request);
    }
    if (path === "/mark-notifications-read") {
      return handleMarkNotificationsRead(request);
    }
    if (path === "/delete-account") {
      return handleDeleteAccount(request);
    }
    if (path === "/link-ticket") {
      return handleLinkTicket(request);
    }

    return errorResponse(404, "ROUTE_NOT_FOUND");
  };
}
