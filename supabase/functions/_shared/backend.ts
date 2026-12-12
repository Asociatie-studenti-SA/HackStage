/**
 * Environment-driven backend selection: uses Supabase REST/PostgREST when
 * SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SERVICE_ROLE_KEY) are set,
 * otherwise falls back cleanly to the deterministic in-memory sandbox store.
 */

import { getDefaultSandboxStore } from "./sandbox-store.ts";
import { createSupabaseRestAdapter } from "./supabase-adapter.ts";
import type { BackendAdapter, HandlerDependencies } from "./types.ts";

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

export function resolveBackend(deps: HandlerDependencies = {}): BackendAdapter {
  if (deps.adapter) {
    return deps.adapter;
  }

  const supabaseUrl = readEnvVar("SUPABASE_URL", deps.env);
  const serviceRoleKey =
    readEnvVar("SUPABASE_SERVICE_ROLE_KEY", deps.env) ?? readEnvVar("SERVICE_ROLE_KEY", deps.env);
  const anonKey = readEnvVar("SUPABASE_ANON_KEY", deps.env);

  if (supabaseUrl && serviceRoleKey) {
    return createSupabaseRestAdapter({
      supabaseUrl,
      serviceRoleKey,
      anonKey,
      fetchImpl: deps.fetchImpl,
      now: deps.now,
    });
  }

  return getDefaultSandboxStore();
}
