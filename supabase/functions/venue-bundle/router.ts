/**
 * Unified Tier 2 Web Fetch router and test barrel for /functions/v1/venue-bundle,
 * /functions/v1/friends, and /functions/v1/location-heartbeat.
 */

import { corsPreflightResponse, errorResponse } from "../_shared/http.ts";
import { createFriendsHandler } from "../friends/index.ts";
import { createLocationHeartbeatHandler } from "../location-heartbeat/index.ts";
import { createVenueBundleHandler } from "./index.ts";
import type { MapHandlerDependencies } from "./types.ts";

export { resolveMapBackend } from "./backend.ts";
export {
  FRIEND_PIN_MAX_AGE_MS,
  MAX_FINISHER_RANK,
  computeInitials,
  evaluateFogSample,
  isFreshFriendPin,
  normalizeRomanianText,
  resolveFriendshipTransition,
} from "./fog-helper.ts";
export {
  SANDBOX_MAP_USER_1,
  SANDBOX_MAP_USER_2,
  SANDBOX_MAP_USER_3,
  SANDBOX_MAP_USER_4,
  SANDBOX_MAP_USER_5,
  SANDBOX_MAP_USER_6,
  SANDBOX_MAP_USER_7,
  SANDBOX_MAP_USER_8,
  createMapSandboxStore,
  getDefaultMapSandboxStore,
  resetDefaultMapSandboxStore,
  type MapSandboxStore,
  type MapSandboxStoreOptions,
} from "./sandbox-store.ts";
export { createMapSupabaseAdapter, type MapSupabaseAdapterConfig } from "./supabase-adapter.ts";
export * from "./types.ts";

function normalizeFunctionPath(pathname: string): string {
  const withoutPrefix = pathname.replace(/^\/functions\/v1(?=\/|$)/, "");
  const trimmed = withoutPrefix.replace(/\/+$/g, "");
  return trimmed || "/";
}

export function createMapFunctionsRouter(
  deps: MapHandlerDependencies = {},
): (request: Request) => Promise<Response> {
  const handleVenueBundle = createVenueBundleHandler(deps);
  const handleFriends = createFriendsHandler(deps);
  const handleLocationHeartbeat = createLocationHeartbeatHandler(deps);

  return async (request: Request): Promise<Response> => {
    if (request.method.toUpperCase() === "OPTIONS") {
      return corsPreflightResponse();
    }

    const path = normalizeFunctionPath(new URL(request.url).pathname);

    if (path === "/venue-bundle") {
      return handleVenueBundle(request);
    }
    if (path === "/friends") {
      return handleFriends(request);
    }
    if (path === "/location-heartbeat") {
      return handleLocationHeartbeat(request);
    }

    return errorResponse(404, "ROUTE_NOT_FOUND");
  };
}
