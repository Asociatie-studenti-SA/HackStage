import { OpsConsole } from "../../src/components/OpsConsole.tsx";
import { loadOpsConsoleState } from "../../src/lib/opsStore.ts";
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
  const requestedRole = params.role;

  const initialRole: AppRole =
    requestedRole === "attendee" ||
    requestedRole === "artist_manager" ||
    requestedRole === "wbt_ops" ||
    requestedRole === "admin"
      ? requestedRole
      : envConfig.mode === "sandbox"
        ? "wbt_ops"
        : "attendee";

  const initialState = await loadOpsConsoleState();

  return <OpsConsole initialState={initialState} initialRole={initialRole} />;
}
