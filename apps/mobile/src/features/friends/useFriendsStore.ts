import { useCallback, useMemo, useState } from "react";

import { useAppState } from "../../state/AppStateContext";
import {
  countIncomingRequests,
  createSeedFriends,
  groupFriendsByState,
  reduceFriends,
  selectVisibleFriendPins,
} from "./friendsStore.mjs";
import type {
  Friend,
  FriendPin,
  FriendshipAction,
  FriendsGroups,
} from "./friendsStore.mjs";

export interface UseFriendsStoreResult {
  readonly friends: readonly Friend[];
  readonly groups: FriendsGroups;
  readonly visiblePins: readonly FriendPin[];
  readonly incomingRequestCount: number;
  readonly shareLocationOnMap: boolean;
  readonly applyAction: (friendshipId: string, action: FriendshipAction) => boolean;
  readonly setShareLocation: (shareLocationOnMap: boolean) => void;
}

/**
 * Bridges the pure friends store to React + S7 AppStateContext. The GDPR
 * `Locatia mea pe harta` opt-in is the single source of truth and lives in
 * AppStateContext (`user_settings.share_location_on_map`, default false), so
 * toggling it here immediately hides or reveals every friend pin.
 */
export function useFriendsStore(
  seedNowMs?: number,
): UseFriendsStoreResult {
  const appState = useAppState();
  const [friends, setFriends] = useState<readonly Friend[]>(() =>
    createSeedFriends(seedNowMs),
  );

  const shareLocationOnMap = appState.userSettings.share_location_on_map;

  const applyAction = useCallback(
    (friendshipId: string, action: FriendshipAction): boolean => {
      const result = reduceFriends(friends, friendshipId, action, Date.now());
      if (!result.ok) {
        return false;
      }
      setFriends(result.friends);
      return true;
    },
    [friends],
  );

  const setShareLocation = useCallback(
    (nextValue: boolean): void => {
      appState.updateUserSettings({ share_location_on_map: nextValue });
    },
    [appState],
  );

  const groups = useMemo(() => groupFriendsByState(friends), [friends]);
  const visiblePins = useMemo(
    () => selectVisibleFriendPins(friends, shareLocationOnMap, Date.now()),
    [friends, shareLocationOnMap],
  );
  const incomingRequestCount = useMemo(
    () => countIncomingRequests(friends),
    [friends],
  );

  return {
    friends,
    groups,
    visiblePins,
    incomingRequestCount,
    shareLocationOnMap,
    applyAction,
    setShareLocation,
  };
}
