import React, { useMemo } from "react";
import { Redirect } from "expo-router";
import { PartnersScreen } from "../../src/features/partners/PartnersScreen";
import { usePartnersAppBridge } from "../../src/features/partners/S7Bridge";
import { evaluateDeepLinkGuard } from "../../src/state/navigation.mjs";

/**
 * Tab Colaborări (Tier 6) — Page 4 Brand Partner Offer Cards, CERINȚE well,
 * 306 px Aplică și filmează -> Acasă CTA, useLayoutState Escrow/Vision drawer,
 * EU DSA Art. 28 age gate, and <500 ms YouTube Bio-Code verification sheet.
 * Enforces the ENABLED_TIERS deep-link entry guard when Tier 6 is disabled.
 */
export default function PartnersTabScreen(): React.ReactElement {
  const { enabledTiers } = usePartnersAppBridge();

  const guard = useMemo(
    () => evaluateDeepLinkGuard("/partners", enabledTiers),
    [enabledTiers],
  );

  if (!guard.allowed && guard.redirectTo) {
    return <Redirect href={guard.redirectTo} />;
  }

  return <PartnersScreen />;
}
