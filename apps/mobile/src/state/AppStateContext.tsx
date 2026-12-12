import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from "react";
import * as SecureStore from "expo-secure-store";
import {
  COPY_DICTIONARY,
  type AppNotification,
  type CopyLocaleBundle,
  type LinkTicketRequest,
  type Locale,
  type ThemeMode,
  type ThemeTokens,
  type TicketJwtClaims,
  type UserSettings,
} from "./sharedFallback.mjs";
import {
  getVisibleDockTabs,
  shouldRenderFloatingDock,
  type DockTabConfig,
} from "./navigation.mjs";
import {
  linkTicketWithTransport,
  type LinkTicketResult,
} from "./ticketValidation.mjs";
import {
  appStateReducer,
  createInitialAppState,
  getUnreadNotificationCount,
  getVisibleNotifications,
  resolveStateThemeTokens,
  type AppState,
  type CreateInitialAppStateOverrides,
  type UserProfile,
} from "./appStateStore.mjs";

const STORAGE_KEY = "stagebuddy_app_state_v1";

export interface AppStateContextValue {
  readonly state: AppState;
  readonly themeMode: ThemeMode;
  readonly tokens: ThemeTokens;
  readonly locale: Locale;
  readonly copy: CopyLocaleBundle;
  readonly enabledTiers: readonly number[];
  readonly ticketClaims: TicketJwtClaims;
  readonly isTicketLinked: boolean;
  readonly userProfile: UserProfile;
  readonly userSettings: UserSettings;
  readonly notifications: readonly AppNotification[];
  readonly visibleNotifications: readonly AppNotification[];
  readonly unreadNotificationCount: number;
  readonly visibleDockTabs: readonly DockTabConfig[];
  readonly shouldShowDock: boolean;
  readonly jitSheetVisible: boolean;
  readonly jitPendingActionLabel: string | null;
  readonly setThemeMode: (mode: ThemeMode) => void;
  readonly setLocale: (locale: Locale) => void;
  readonly setEnabledTiers: (tiers: readonly number[]) => void;
  readonly updateUserSettings: (patch: Partial<UserSettings>) => void;
  readonly setTicketClaims: (claims: TicketJwtClaims) => void;
  readonly clearTicketClaims: () => void;
  readonly linkTicket: (request: LinkTicketRequest) => Promise<LinkTicketResult>;
  readonly markNotificationsRead: (opts: {
    readonly notification_ids?: readonly string[];
    readonly all?: boolean;
  }) => void;
  readonly addNotification: (notification: AppNotification) => void;
  readonly openJitTicketSheet: (actionContext?: string | null) => void;
  readonly closeJitTicketSheet: () => void;
  readonly requireLinkedTicket: (
    onAuthorized: (claims: TicketJwtClaims) => void,
    actionContext?: string | null,
  ) => boolean;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

export interface AppStateProviderProps {
  readonly children: React.ReactNode;
  readonly initialOverrides?: CreateInitialAppStateOverrides;
  readonly linkTicketEndpointUrl?: string;
}

async function readPersistedState(): Promise<Partial<AppState> | null> {
  try {
    if (typeof SecureStore.getItemAsync !== "function") {
      return null;
    }
    const raw = await SecureStore.getItemAsync(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as Partial<AppState>;
  } catch {
    return null;
  }
}

async function writePersistedState(state: AppState): Promise<void> {
  try {
    if (typeof SecureStore.setItemAsync !== "function") {
      return;
    }
    const snapshot = {
      themeMode: state.themeMode,
      locale: state.locale,
      ticketClaims: state.ticketClaims,
      userSettings: state.userSettings,
    };
    await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Persistence is best-effort so Guest Mode and tests never block.
  }
}

export function AppStateProvider({
  children,
  initialOverrides,
  linkTicketEndpointUrl,
}: AppStateProviderProps): React.ReactElement {
  const [state, dispatch] = useReducer(
    appStateReducer,
    initialOverrides,
    (overrides) => createInitialAppState(overrides),
  );

  const pendingActionRef = useRef<((claims: TicketJwtClaims) => void) | null>(null);
  const didHydrateRef = useRef(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const saved = await readPersistedState();
      if (active && saved) {
        dispatch({ type: "HYDRATE_STATE", payload: saved });
      }
      didHydrateRef.current = true;
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!didHydrateRef.current) {
      return;
    }
    void writePersistedState(state);
  }, [state.themeMode, state.locale, state.ticketClaims, state.userSettings]);

  const setThemeMode = useCallback((mode: ThemeMode) => {
    dispatch({ type: "SET_THEME_MODE", themeMode: mode });
  }, []);

  const setLocale = useCallback((locale: Locale) => {
    dispatch({ type: "SET_LOCALE", locale });
  }, []);

  const setEnabledTiers = useCallback((tiers: readonly number[]) => {
    dispatch({ type: "SET_ENABLED_TIERS", enabledTiers: tiers });
  }, []);

  const updateUserSettings = useCallback((patch: Partial<UserSettings>) => {
    dispatch({ type: "UPDATE_USER_SETTINGS", patch });
  }, []);

  const setTicketClaims = useCallback((claims: TicketJwtClaims) => {
    dispatch({ type: "SET_TICKET_CLAIMS", claims });
    const pending = pendingActionRef.current;
    pendingActionRef.current = null;
    if (pending) {
      pending(claims);
    }
  }, []);

  const clearTicketClaims = useCallback(() => {
    pendingActionRef.current = null;
    dispatch({ type: "CLEAR_TICKET_CLAIMS" });
  }, []);

  const linkTicket = useCallback(
    async (request: LinkTicketRequest): Promise<LinkTicketResult> => {
      const result = await linkTicketWithTransport(request, {
        endpointUrl: linkTicketEndpointUrl,
      });
      if (result.ok) {
        setTicketClaims(result.claims);
      }
      return result;
    },
    [linkTicketEndpointUrl, setTicketClaims],
  );

  const markNotificationsRead = useCallback(
    (opts: { readonly notification_ids?: readonly string[]; readonly all?: boolean }) => {
      dispatch({
        type: "MARK_NOTIFICATIONS_READ",
        notification_ids: opts.notification_ids,
        all: opts.all,
      });
    },
    [],
  );

  const addNotification = useCallback((notification: AppNotification) => {
    dispatch({ type: "ADD_NOTIFICATION", notification });
  }, []);

  const openJitTicketSheet = useCallback((actionContext?: string | null) => {
    dispatch({ type: "OPEN_JIT_SHEET", actionContext });
  }, []);

  const closeJitTicketSheet = useCallback(() => {
    pendingActionRef.current = null;
    dispatch({ type: "CLOSE_JIT_SHEET" });
  }, []);

  const isTicketLinked = state.ticketClaims.ticket_id !== null;

  const requireLinkedTicket = useCallback(
    (onAuthorized: (claims: TicketJwtClaims) => void, actionContext?: string | null): boolean => {
      if (state.ticketClaims.ticket_id !== null) {
        onAuthorized(state.ticketClaims);
        return true;
      }
      pendingActionRef.current = onAuthorized;
      dispatch({ type: "OPEN_JIT_SHEET", actionContext });
      return false;
    },
    [state.ticketClaims],
  );

  const tokens = useMemo(() => resolveStateThemeTokens(state.themeMode), [state.themeMode]);
  const copy = useMemo(() => COPY_DICTIONARY[state.locale] ?? COPY_DICTIONARY.ro, [state.locale]);
  const visibleNotifications = useMemo(() => getVisibleNotifications(state), [state]);
  const unreadNotificationCount = useMemo(() => getUnreadNotificationCount(state), [state]);
  const visibleDockTabs = useMemo(
    () => getVisibleDockTabs(state.enabledTiers),
    [state.enabledTiers],
  );
  const shouldShowDock = useMemo(
    () => shouldRenderFloatingDock(state.enabledTiers),
    [state.enabledTiers],
  );

  const value = useMemo<AppStateContextValue>(
    () => ({
      state,
      themeMode: state.themeMode,
      tokens,
      locale: state.locale,
      copy,
      enabledTiers: state.enabledTiers,
      ticketClaims: state.ticketClaims,
      isTicketLinked,
      userProfile: state.userProfile,
      userSettings: state.userSettings,
      notifications: state.notifications,
      visibleNotifications,
      unreadNotificationCount,
      visibleDockTabs,
      shouldShowDock,
      jitSheetVisible: state.jitSheetVisible,
      jitPendingActionLabel: state.jitPendingActionLabel,
      setThemeMode,
      setLocale,
      setEnabledTiers,
      updateUserSettings,
      setTicketClaims,
      clearTicketClaims,
      linkTicket,
      markNotificationsRead,
      addNotification,
      openJitTicketSheet,
      closeJitTicketSheet,
      requireLinkedTicket,
    }),
    [
      state,
      tokens,
      copy,
      isTicketLinked,
      visibleNotifications,
      unreadNotificationCount,
      visibleDockTabs,
      shouldShowDock,
      setThemeMode,
      setLocale,
      setEnabledTiers,
      updateUserSettings,
      setTicketClaims,
      clearTicketClaims,
      linkTicket,
      markNotificationsRead,
      addNotification,
      openJitTicketSheet,
      closeJitTicketSheet,
      requireLinkedTicket,
    ],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error("useAppState must be used inside AppStateProvider");
  }
  return ctx;
}
