import React, { useMemo } from "react";
import { Redirect } from "expo-router";
import { FoodScreen } from "../../src/features/food/FoodScreen";
import { useFoodAppBridge } from "../../src/features/food/S7Bridge";
import { evaluateDeepLinkGuard } from "../../src/state/navigation.mjs";

/**
 * Tab Mâncare (Tier 5) — Page 1 discovery, 1-order=1-vendor cart, Dual Pay,
 * 118B White Island QR Pass, and +1h/+6h food safety funnel.
 * Enforces the ENABLED_TIERS deep-link entry guard when Tier 5 is disabled.
 */
export default function FoodTabScreen(): React.ReactElement {
  const { enabledTiers } = useFoodAppBridge();

  const guard = useMemo(
    () => evaluateDeepLinkGuard("/food", enabledTiers),
    [enabledTiers],
  );

  if (!guard.allowed && guard.redirectTo) {
    return <Redirect href={guard.redirectTo} />;
  }

  return <FoodScreen />;
}
