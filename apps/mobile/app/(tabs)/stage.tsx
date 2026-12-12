import React from "react";
import { useRouter } from "expo-router";
import { StageScreen } from "../../src/features/stage/StageScreen";
import { useAppState } from "../../src/state/AppStateContext";

/** Tab Pe scenă (Tier 3) — Page 2 LIVE ACUM hero, 2 camere, Urmează:, Lightshow. */
export default function StageTabScreen(): React.ReactElement {
  const router = useRouter();
  const { locale, themeMode, tokens } = useAppState();

  return (
    <StageScreen
      locale={locale}
      themeMode={themeMode}
      tokens={tokens}
      onOpenSettings={() => router.push("/settings")}
      onOpenNotifications={() => router.push("/notifications")}
    />
  );
}
