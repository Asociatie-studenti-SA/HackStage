import React, { useMemo } from "react";
import { Redirect, useLocalSearchParams } from "expo-router";
import { evaluateDeepLinkGuard } from "../../src/state/navigation.mjs";
import { RanksContainer } from "../../src/features/ranks/RanksContainer";
import { useRanksAppBridge } from "../../src/features/ranks/S7Bridge";
import { ALL_BOARD_IDS, type LeaderboardBoardId } from "../../src/features/ranks/types";

function parseInitialBoard(raw: string | undefined): LeaderboardBoardId | null {
  if (!raw) return null;
  return (ALL_BOARD_IDS as readonly string[]).includes(raw)
    ? (raw as LeaderboardBoardId)
    : null;
}

export default function RanksScreen(): React.ReactElement {
  const params = useLocalSearchParams<{ board?: string }>();
  const { enabledTiers } = useRanksAppBridge();

  const guard = useMemo(
    () => evaluateDeepLinkGuard("/ranks", enabledTiers),
    [enabledTiers],
  );

  if (!guard.allowed && guard.redirectTo) {
    return <Redirect href={guard.redirectTo} />;
  }

  return <RanksContainer initialBoardId={parseInitialBoard(params.board)} />;
}
