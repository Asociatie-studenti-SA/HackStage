/**
 * Environment-driven Tier 3 backend selection (docs/SPEC.md Section 6).
 *
 * When SUPABASE_URL and a service-role key are present the Supabase REST
 * adapter is used; otherwise every "Pe scenă" function falls back cleanly to
 * the deterministic in-memory sandbox store so CI passes 100% offline.
 */

import { StageSandboxStore } from "./store.ts";
import { createStageSupabaseAdapter } from "./supabase-adapter.ts";
import type { StageBackend, StageDependencies } from "./contract.ts";

interface RuntimeGlobalsLike {
  Deno?: { env?: { get(key: string): string | undefined } };
  process?: { env?: Record<string, string | undefined> };
}

export function readEnvVar(name: string, override?: Record<string, string | undefined>): string | undefined {
  if (override && name in override) {
    return override[name]?.trim() || undefined;
  }
  const globals = globalThis as RuntimeGlobalsLike;
  const denoVal = globals.Deno?.env?.get(name);
  if (typeof denoVal === "string" && denoVal.trim()) {
    return denoVal.trim();
  }
  const nodeVal = globals.process?.env?.[name];
  if (typeof nodeVal === "string" && nodeVal.trim()) {
    return nodeVal.trim();
  }
  return undefined;
}

export function resolveStageBackend(deps: StageDependencies = {}): StageBackend {
  if (deps.backend) {
    return deps.backend;
  }

  const supabaseUrl = readEnvVar("SUPABASE_URL", deps.env);
  const serviceRoleKey =
    readEnvVar("SUPABASE_SERVICE_ROLE_KEY", deps.env) ?? readEnvVar("SERVICE_ROLE_KEY", deps.env);

  if (supabaseUrl && serviceRoleKey) {
    return createStageSupabaseAdapter({
      supabaseUrl,
      serviceRoleKey,
      fetchImpl: deps.fetchImpl,
      now: deps.now,
    });
  }

  return new StageSandboxStore({ now: deps.now });
}
