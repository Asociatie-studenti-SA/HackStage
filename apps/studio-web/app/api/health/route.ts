import { resolveRuntimeEnvConfig } from "../../../src/lib/studioApi.ts";
import { ENABLED_TIERS } from "../../../src/lib/types.ts";

export async function GET(): Promise<Response> {
  const config = resolveRuntimeEnvConfig();
  return Response.json({
    ok: true,
    service: "stagebuddy-studio-web",
    mode: config.mode,
    hasSupabase: config.hasSupabase,
    hasModal: config.hasModal,
    enabledTiers: [...ENABLED_TIERS],
  });
}
