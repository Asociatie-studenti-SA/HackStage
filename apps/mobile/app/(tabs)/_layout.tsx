import React, { useEffect, useMemo } from "react";
import { Redirect, Tabs, usePathname, useRouter, useSegments } from "expo-router";
import { FloatingPillDock } from "../../src/components/ui/FloatingPillDock";
import { useAppState } from "../../src/state/AppStateContext";
import {
  INITIAL_TAB_ROUTE,
  TAB_SCREEN_DEFINITIONS,
  evaluateDeepLinkGuard,
  getTabLabel,
  isTierEnabled,
} from "../../src/state/navigation.mjs";

// Expo Router 58 <Tabs> has no initialRouteName prop; the route-level setting replaces it.
export const unstable_settings = { initialRouteName: INITIAL_TAB_ROUTE };

function resolveActiveTabTarget(pathname: string, segments: readonly string[]): string {
  const tabsGroupIndex = segments.indexOf("(tabs)");
  if (tabsGroupIndex >= 0) {
    const childSegment = segments[tabsGroupIndex + 1];
    if (!childSegment || childSegment === "index") {
      return "/";
    }
    return `/${childSegment}`;
  }
  return pathname || "/";
}

export default function TabsLayout(): React.ReactElement {
  const router = useRouter();
  const pathname = usePathname();
  const segments = useSegments();
  const { enabledTiers, locale } = useAppState();

  const activeTarget = useMemo(
    () => resolveActiveTabTarget(pathname, segments),
    [pathname, segments],
  );

  const guard = useMemo(
    () => evaluateDeepLinkGuard(activeTarget, enabledTiers),
    [activeTarget, enabledTiers],
  );

  useEffect(() => {
    if (!guard.allowed && guard.redirectTo) {
      router.replace(guard.redirectTo);
    }
  }, [guard, router]);

  const orderedTabs = useMemo(
    () => [
      ...TAB_SCREEN_DEFINITIONS.filter((tab) => tab.routeName === INITIAL_TAB_ROUTE),
      ...TAB_SCREEN_DEFINITIONS.filter((tab) => tab.routeName !== INITIAL_TAB_ROUTE),
    ],
    [],
  );

  if (!guard.allowed && guard.redirectTo) {
    return <Redirect href={guard.redirectTo} />;
  }

  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <FloatingPillDock {...props} />}
    >
      {orderedTabs.map((tab) => (
        <Tabs.Screen
          key={tab.routeName}
          name={tab.routeName}
          options={{
            title: getTabLabel(tab, locale),
            href: isTierEnabled(tab.tier, enabledTiers) ? undefined : null,
          }}
        />
      ))}
    </Tabs>
  );
}
