import { headers } from "next/headers";
import { OpsConsole } from "../../src/components/OpsConsole.tsx";
import { canAccessOps, createInitialOpsState, loadOpsConsoleState } from "../../src/lib/opsStore.ts";
import { extractOpsToken, resolveTrustedOpsRole } from "../../src/lib/opsAuth.ts";
import { resolveRuntimeEnvConfig } from "../../src/lib/studioApi.ts";
import type { AppRole } from "../../src/lib/types.ts";

export const dynamic = "force-dynamic";

export default async function OpsConsolePage({
  searchParams,
}: {
  readonly searchParams?: Promise<{ readonly role?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const envConfig = resolveRuntimeEnvConfig();
  const requestHeaders = await headers();

  // Sandbox: demo role switcher (defaults to wbt_ops). Live: ?role is ignored
  // unless STUDIO_OPS_TOKEN is presented; otherwise fail closed to attendee.
  const initialRole: AppRole = resolveTrustedOpsRole({
    requestedRole: params.role,
    presentedToken: extractOpsToken(requestHeaders),
    fallbackRole: envConfig.mode === "sandbox" ? "wbt_ops" : "attendee",
  });

  // Never ship live (service-role) Ops data to an unauthorized client.
  const initialState =
    envConfig.mode === "live" && !canAccessOps(initialRole)
      ? createInitialOpsState("live")
      : await loadOpsConsoleState();

  return (
    <OpsConsole
      initialState={initialState}
      initialRole={initialRole}
      roleSwitcherEnabled={envConfig.mode === "sandbox"}
    />
  );
}
