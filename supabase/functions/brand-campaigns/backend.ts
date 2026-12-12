/**
 * Environment-driven Tier 6 backend selection (docs/SPEC.md Section 6 & 11.2).
 *
 * Selects Supabase REST adapter when SUPABASE_URL and a service-role key are
 * set; otherwise uses the deterministic offline PartnersSandboxStore.
 * Never reads or exposes EXPO_PUBLIC_* secret variables.
 */

import type { PartnersBackend, PartnersDependencies } from "./contract.ts";
import { PartnersSandboxStore, getDefaultPartnersSandboxStore } from "./store.ts";
import { createPartnersSupabaseAdapter } from "./supabase-adapter.ts";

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

export function resolvePartnersBackend(deps: PartnersDependencies = {}): PartnersBackend {
  if (deps.backend) {
    return deps.backend;
  }

  const supabaseUrl = readEnvVar("SUPABASE_URL", deps.env);
  const serviceRoleKey =
    readEnvVar("SUPABASE_SERVICE_ROLE_KEY", deps.env) ?? readEnvVar("SERVICE_ROLE_KEY", deps.env);
  const anonKey = readEnvVar("SUPABASE_ANON_KEY", deps.env);
  const youtubeApiKey =
    readEnvVar("YOUTUBE_API_KEY", deps.env) ?? readEnvVar("YOUTUBE_DATA_API_KEY", deps.env);

  if (supabaseUrl && serviceRoleKey) {
    return createPartnersSupabaseAdapter({
      supabaseUrl,
      serviceRoleKey,
      anonKey,
      youtubeApiKey,
      fetchImpl: deps.fetchImpl,
      now: deps.now,
    });
  }

  if (deps.env || deps.fetchImpl || deps.now) {
    return new PartnersSandboxStore({
      now: deps.now,
      youtubeApiKey,
      fetchImpl: deps.fetchImpl,
    });
  }

  return getDefaultPartnersSandboxStore();
}
