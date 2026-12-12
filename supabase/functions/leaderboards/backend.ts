/**
 * Environment-driven backend selection for Tier 4 Clasament & Creator Sync:
 * uses Supabase REST/PostgREST when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
 * (or SERVICE_ROLE_KEY) are set, otherwise falls back cleanly to the deterministic
 * in-memory offline sandbox store.
 */

import { readEnvVar } from "../_shared/backend.ts";
import { getDefaultRanksSandboxStore } from "./sandbox-store.ts";
import { createRanksSupabaseAdapter } from "./supabase-adapter.ts";
import type { RanksBackendAdapter, RanksHandlerDependencies } from "./types.ts";

function isRanksBackendAdapter(candidate: unknown): candidate is RanksBackendAdapter {
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    "resolveViewer" in candidate &&
    "getLeaderboards" in candidate &&
    "syncCreator" in candidate
  );
}

export function resolveRanksBackend(deps: RanksHandlerDependencies = {}): RanksBackendAdapter {
  if (deps.ranksAdapter) {
    return deps.ranksAdapter;
  }
  if (isRanksBackendAdapter(deps.adapter)) {
    return deps.adapter;
  }

  const supabaseUrl = readEnvVar("SUPABASE_URL", deps.env);
  const serviceRoleKey =
    readEnvVar("SUPABASE_SERVICE_ROLE_KEY", deps.env) ?? readEnvVar("SERVICE_ROLE_KEY", deps.env);
  const anonKey = readEnvVar("SUPABASE_ANON_KEY", deps.env);

  if (supabaseUrl && serviceRoleKey) {
    return createRanksSupabaseAdapter({
      supabaseUrl,
      serviceRoleKey,
      anonKey,
      fetchImpl: deps.fetchImpl,
      now: deps.now,
      env: deps.env,
    });
  }

  return getDefaultRanksSandboxStore();
}
