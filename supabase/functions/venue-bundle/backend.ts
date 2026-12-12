/**
 * Environment-driven Tier 2 backend selection (docs/SPEC.md Section 6 & 7.5).
 * Uses Supabase PostgREST when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
 * (or SERVICE_ROLE_KEY) are set; otherwise falls back cleanly to the offline
 * deterministic sandbox store.
 */

import { readEnvVar } from "../_shared/backend.ts";
import { getDefaultMapSandboxStore } from "./sandbox-store.ts";
import { createMapSupabaseAdapter } from "./supabase-adapter.ts";
import type { MapBackendAdapter, MapHandlerDependencies } from "./types.ts";

export function resolveMapBackend(deps: MapHandlerDependencies = {}): MapBackendAdapter {
  if (deps.adapter) {
    return deps.adapter;
  }

  const supabaseUrl = readEnvVar("SUPABASE_URL", deps.env);
  const serviceRoleKey =
    readEnvVar("SUPABASE_SERVICE_ROLE_KEY", deps.env) ?? readEnvVar("SERVICE_ROLE_KEY", deps.env);
  const anonKey = readEnvVar("SUPABASE_ANON_KEY", deps.env);

  if (supabaseUrl && serviceRoleKey) {
    return createMapSupabaseAdapter({
      supabaseUrl,
      serviceRoleKey,
      anonKey,
      fetchImpl: deps.fetchImpl,
      now: deps.now,
    });
  }

  return getDefaultMapSandboxStore();
}
