import { createHash, timingSafeEqual } from "node:crypto";
import { resolveRuntimeEnvConfig } from "./studioApi.ts";
import { APP_ROLES, type AppRole } from "./types.ts";

/**
 * Server-only role resolution for the Ops console and `/api/ops`.
 *
 * - Sandbox mode (no Supabase service credentials): the demo role switcher is
 *   honoured so judges can explore every role without accounts.
 * - Live mode (Supabase service role configured): client-supplied roles are
 *   NEVER trusted on their own, because `loadOpsConsoleState` reads with the
 *   service-role key (bypassing RLS). A caller must present the shared
 *   `STUDIO_OPS_TOKEN` (header `x-stagebuddy-ops-token`, `Authorization:
 *   Bearer`, or the `stagebuddy_ops_token` cookie). Without a configured or
 *   matching token the caller is treated as `attendee` (fail closed).
 */
export const OPS_TOKEN_HEADER = "x-stagebuddy-ops-token";
export const OPS_TOKEN_COOKIE = "stagebuddy_ops_token";

export function parseAppRole(value: string | null | undefined): AppRole | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return (APP_ROLES as readonly string[]).includes(trimmed) ? (trimmed as AppRole) : null;
}

function tokensMatch(presented: string, expected: string): boolean {
  const a = createHash("sha256").update(presented, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

export interface ResolveTrustedOpsRoleInput {
  readonly requestedRole?: string | null;
  readonly presentedToken?: string | null;
  /** Role used when no (valid) role was requested. */
  readonly fallbackRole: AppRole;
  readonly env?: Readonly<Record<string, string | undefined>>;
}

export function resolveTrustedOpsRole(input: ResolveTrustedOpsRoleInput): AppRole {
  const env = input.env ?? process.env;
  const config = resolveRuntimeEnvConfig(env);
  const requested = parseAppRole(input.requestedRole);

  if (config.mode === "sandbox") {
    return requested ?? input.fallbackRole;
  }

  const expected = (env.STUDIO_OPS_TOKEN ?? "").trim();
  const presented = (input.presentedToken ?? "").trim();
  if (expected.length < 16 || presented.length === 0 || !tokensMatch(presented, expected)) {
    return "attendee";
  }
  return requested ?? "wbt_ops";
}

export function extractOpsToken(headers: Headers): string | null {
  const direct = headers.get(OPS_TOKEN_HEADER);
  if (direct && direct.trim().length > 0) return direct.trim();
  const auth = headers.get("authorization");
  if (auth && /^Bearer\s+/i.test(auth)) {
    const token = auth.replace(/^Bearer\s+/i, "").trim();
    if (token.length > 0) return token;
  }
  const cookieHeader = headers.get("cookie");
  if (cookieHeader) {
    for (const part of cookieHeader.split(";")) {
      const [rawKey, ...rest] = part.split("=");
      if (rawKey?.trim() === OPS_TOKEN_COOKIE) {
        const value = decodeURIComponent(rest.join("=").trim());
        if (value.length > 0) return value;
      }
    }
  }
  return null;
}
