import React, { useMemo } from "react";
import { Redirect } from "expo-router";
import { useAppState, type AppStateContextValue } from "../src/state/AppStateContext";
import { ENABLED_TIERS } from "../../../packages/shared/src/index.ts";
import { resolveKdsAccess, type KdsLocale } from "../src/features/vendor/kdsEngine";
import { VendorScanScreen } from "../src/features/vendor/VendorScanScreen";

/** Sandbox KDS tablet sits at Window A (lane 1), the lane the sandbox food store assigns. */
const KDS_LANE_ID = 1;

function useOptionalAppState(): AppStateContextValue | null {
  try {
    return useAppState();
  } catch {
    return null;
  }
}

/**
 * Vendor KDS route (Tier 5, docs/SPEC.md Section 10.2).
 * Tier gate (ENABLED_TIERS) first, then the role guard: only vendor, wbt_ops and admin.
 */
export default function VendorScanRoute(): React.ReactElement {
  const s7 = useOptionalAppState();
  const enabledTiers = s7?.enabledTiers ?? ENABLED_TIERS;
  const role = s7?.ticketClaims.app_role ?? null;
  const locale: KdsLocale = s7?.locale === "en" ? "en" : "ro";

  const access = useMemo(() => resolveKdsAccess(role, enabledTiers), [role, enabledTiers]);

  if (!access.allowed) {
    return <Redirect href={access.redirectTo} />;
  }

  return <VendorScanScreen locale={locale} laneId={KDS_LANE_ID} />;
}
