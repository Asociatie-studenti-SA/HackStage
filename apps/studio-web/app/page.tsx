import { loadStudioQueue, resolveRuntimeEnvConfig } from "../src/lib/studioApi.ts";
import { canAccessStudio } from "../src/lib/swipeEngine.ts";
import { ENABLED_TIERS, type AppRole } from "../src/lib/types.ts";
import { SwipeDeckWorkspace } from "../src/components/SwipeDeckWorkspace.tsx";

export const dynamic = "force-dynamic";

export default async function StudioHomePage({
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

  const queueResult = canAccessStudio(initialRole)
    ? await loadStudioQueue({ actorRole: initialRole })
    : null;

  const initialSnapshot =
    queueResult && queueResult.ok
      ? queueResult.data
      : {
          mode: envConfig.mode,
          enabledTiers: [...ENABLED_TIERS],
          pendingDeck: [],
          approvedQueue: [],
          recutQueue: [],
          archivedQueue: [],
          excludedDiagnostics: [],
          templates: [],
          historyCount: 0,
          lastAction: null,
        };

  return <SwipeDeckWorkspace initialSnapshot={initialSnapshot} initialRole={initialRole} />;
}
