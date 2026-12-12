/**
 * GET /functions/v1/stage-weather
 * Returns the cached Costinești forecast (ALARO-4 / Open-Meteo) the app maps
 * onto artist cards offline. The deterministic payload is ~23 KB (7-day hourly
 * + daily forecast). Works 100% offline via the sandbox store.
 */

import { resolveStageBackend } from "../stage-schedule/backend.ts";
import { checkMethod, jsonResponse, mapErrorToResponse, serveInDeno } from "../stage-schedule/http.ts";
import type { StageDependencies } from "../stage-schedule/contract.ts";

export function createStageWeatherHandler(
  deps: StageDependencies = {},
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const methodError = checkMethod(request, "GET");
    if (methodError) {
      return methodError;
    }
    try {
      const backend = resolveStageBackend(deps);
      const result = await backend.getWeather();
      return jsonResponse(200, result);
    } catch (error) {
      return mapErrorToResponse(error);
    }
  };
}

export const handler = createStageWeatherHandler();
export default handler;

serveInDeno(handler);
