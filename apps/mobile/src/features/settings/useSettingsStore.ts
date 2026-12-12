import { useCallback, useEffect, useMemo, useState } from "react";

import { useAppState } from "../../state/AppStateContext";
import {
  deleteAccountApi,
  getSharedSandboxStore,
  markNotificationsReadApi,
  patchUserSettingsApi,
} from "./api";
import {
  createDemoWalkState,
  registerVersionTap,
  validateProfileDraft,
} from "./settingsFilter";
import type {
  DemoWalkTapState,
  NotificationItem,
  UserProfile,
  UserSettings,
  UserSettingsPatch,
} from "./types";

type StoreListener = () => void;

const listeners = new Set<StoreListener>();
let demoWalkState: DemoWalkTapState = createDemoWalkState(false);
let isSignedOutState = false;
let isDeletedState = false;
let profileOverride: Pick<UserProfile, "display_name" | "handle" | "initials" | "updated_at"> | null =
  null;

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

export interface UseSettingsStoreResult {
  profile: UserProfile;
  settings: UserSettings;
  notifications: NotificationItem[];
  enabledTiers: readonly number[];
  demoWalkEnabled: boolean;
  isSignedOut: boolean;
  isDeleted: boolean;
  updateSettings: (patch: UserSettingsPatch) => Promise<void>;
  updateProfile: (displayName: string, handle: string) => boolean;
  markNotificationsRead: (payload: { notification_ids?: string[]; all?: boolean }) => Promise<number>;
  signOut: () => void;
  deleteAccount: () => Promise<void>;
  tapVersion: (nowMs?: number) => boolean;
}

export function useSettingsStore(
  enabledTiersOverride?: readonly number[],
): UseSettingsStoreResult {
  const appState = useAppState();
  const [, setRevision] = useState(0);

  useEffect(() => {
    const listener = (): void => {
      setRevision((prev) => prev + 1);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const enabledTiers = enabledTiersOverride ?? appState.enabledTiers;

  const profile = useMemo<UserProfile>(
    () => ({
      user_id: appState.userProfile.user_id,
      display_name: profileOverride?.display_name ?? appState.userProfile.display_name,
      handle: profileOverride?.handle ?? appState.userProfile.handle,
      avatar_url: appState.userProfile.avatar_url,
      initials: profileOverride?.initials ?? appState.userProfile.initials,
      avatar_color: appState.userProfile.avatar_color_token,
      updated_at: profileOverride?.updated_at ?? appState.userSettings.updated_at,
    }),
    [appState.userProfile, appState.userSettings.updated_at],
  );

  const notifications = useMemo<NotificationItem[]>(
    () => (isDeletedState ? [] : [...appState.notifications]),
    [appState.notifications],
  );

  const updateSettings = useCallback(
    async (patch: UserSettingsPatch): Promise<void> => {
      appState.updateUserSettings(patch);
      await patchUserSettingsApi(patch, { sandboxStore: getSharedSandboxStore() });
      notifyListeners();
    },
    [appState],
  );

  const updateProfile = useCallback((displayName: string, handle: string): boolean => {
    const result = validateProfileDraft(displayName, handle);
    if (!result.ok) {
      return false;
    }
    const updatedAt = new Date().toISOString();
    profileOverride = {
      display_name: result.display_name,
      handle: result.handle,
      initials: result.initials,
      updated_at: updatedAt,
    };
    const current = getSharedSandboxStore();
    current.profile = {
      ...current.profile,
      display_name: result.display_name,
      handle: result.handle,
      initials: result.initials,
      updated_at: updatedAt,
    };
    notifyListeners();
    return true;
  }, []);

  const markNotificationsRead = useCallback(
    async (payload: { notification_ids?: string[]; all?: boolean }): Promise<number> => {
      appState.markNotificationsRead(payload);
      const response = await markNotificationsReadApi(payload, {
        sandboxStore: getSharedSandboxStore(),
      });
      notifyListeners();
      return response.updated_count;
    },
    [appState],
  );

  const signOut = useCallback((): void => {
    appState.clearTicketClaims();
    isSignedOutState = true;
    notifyListeners();
  }, [appState]);

  const deleteAccount = useCallback(async (): Promise<void> => {
    await deleteAccountApi({ sandboxStore: getSharedSandboxStore() });
    appState.clearTicketClaims();
    appState.updateUserSettings({
      share_location_on_map: false,
      is_public_account: false,
      expo_push_token: null,
    });
    appState.markNotificationsRead({ all: true });
    profileOverride = null;
    isDeletedState = true;
    isSignedOutState = true;
    notifyListeners();
  }, [appState]);

  const tapVersion = useCallback(
    (nowMs: number = Date.now()): boolean => {
      const result = registerVersionTap(demoWalkState, nowMs, enabledTiers);
      demoWalkState = result.nextState;
      notifyListeners();
      return result.toggled;
    },
    [enabledTiers],
  );

  return {
    profile,
    settings: appState.userSettings,
    notifications,
    enabledTiers,
    demoWalkEnabled: demoWalkState.demoWalkEnabled,
    isSignedOut: isSignedOutState,
    isDeleted: isDeletedState || getSharedSandboxStore().deletedAt !== null,
    updateSettings,
    updateProfile,
    markNotificationsRead,
    signOut,
    deleteAccount,
    tapVersion,
  };
}
