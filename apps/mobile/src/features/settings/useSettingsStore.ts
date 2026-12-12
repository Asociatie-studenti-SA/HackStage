import { useCallback, useEffect, useState } from "react";

import {
  deleteAccountApi,
  getSharedSandboxStore,
  markNotificationsReadApi,
  patchUserSettingsApi,
} from "./api";
import {
  createDemoWalkState,
  DEFAULT_ENABLED_TIERS,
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
  enabledTiers: readonly number[] = DEFAULT_ENABLED_TIERS,
): UseSettingsStoreResult {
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

  const store = getSharedSandboxStore();

  const updateSettings = useCallback(async (patch: UserSettingsPatch): Promise<void> => {
    await patchUserSettingsApi(patch, { sandboxStore: getSharedSandboxStore() });
    notifyListeners();
  }, []);

  const updateProfile = useCallback((displayName: string, handle: string): boolean => {
    const result = validateProfileDraft(displayName, handle);
    if (!result.ok) {
      return false;
    }
    const current = getSharedSandboxStore();
    current.profile = {
      ...current.profile,
      display_name: result.display_name,
      handle: result.handle,
      initials: result.initials,
      updated_at: new Date().toISOString(),
    };
    notifyListeners();
    return true;
  }, []);

  const markNotificationsRead = useCallback(
    async (payload: { notification_ids?: string[]; all?: boolean }): Promise<number> => {
      const response = await markNotificationsReadApi(payload, {
        sandboxStore: getSharedSandboxStore(),
      });
      notifyListeners();
      return response.updated_count;
    },
    [],
  );

  const signOut = useCallback((): void => {
    isSignedOutState = true;
    notifyListeners();
  }, []);

  const deleteAccount = useCallback(async (): Promise<void> => {
    await deleteAccountApi({ sandboxStore: getSharedSandboxStore() });
    isSignedOutState = true;
    notifyListeners();
  }, []);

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
    profile: store.profile,
    settings: store.settings,
    notifications: store.notifications,
    enabledTiers,
    demoWalkEnabled: demoWalkState.demoWalkEnabled,
    isSignedOut: isSignedOutState,
    isDeleted: store.deletedAt !== null,
    updateSettings,
    updateProfile,
    markNotificationsRead,
    signOut,
    deleteAccount,
    tapVersion,
  };
}
