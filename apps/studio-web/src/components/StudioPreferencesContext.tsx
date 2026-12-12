"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_LOCALE,
  DEFAULT_THEME_MODE,
  applyPreferencesToElement,
  isLocale,
  isThemeMode,
  readStoredLocale,
  readStoredThemeMode,
  resolvePreferencesStorageEvent,
  writeStoredLocale,
  writeStoredThemeMode,
} from "../lib/preferences.ts";
import type { ThemeMode } from "../lib/tokens.ts";
import type { Locale } from "../lib/types.ts";

export interface StudioPreferencesContextValue {
  readonly themeMode: ThemeMode;
  readonly locale: Locale;
  /**
   * False during SSR and the first client render. Until then, theme CSS
   * variables come from <html> (set pre-paint by the bootstrap script), so
   * components must not override them with default inline vars.
   */
  readonly hydrated: boolean;
  readonly setThemeMode: (next: ThemeMode) => void;
  readonly setLocale: (next: Locale) => void;
}

const StudioPreferencesContext = createContext<StudioPreferencesContextValue | null>(null);

function applyDocumentPreferences(themeMode: ThemeMode, locale: Locale): void {
  if (typeof document === "undefined") return;
  applyPreferencesToElement(document.documentElement, themeMode, locale);
}

/**
 * Root-level preferences provider mounted in `app/layout.tsx` so themeMode and
 * locale persist across `/studio`, `/demo`, and `/ops` route switches as well
 * as page reloads and cross-tab `storage` updates.
 */
export function StudioPreferencesProvider({ children }: { readonly children: ReactNode }) {
  const [themeMode, setThemeModeState] = useState<ThemeMode>(DEFAULT_THEME_MODE);
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const storedTheme = readStoredThemeMode();
    const storedLocale = readStoredLocale();
    setThemeModeState(storedTheme);
    setLocaleState(storedLocale);
    setHydrated(true);

    const handleStorage = (event: StorageEvent) => {
      const change = resolvePreferencesStorageEvent({
        key: event.key,
        newValue: event.newValue,
      });
      if (!change) return;
      if (change.kind === "reset") {
        setThemeModeState(DEFAULT_THEME_MODE);
        setLocaleState(DEFAULT_LOCALE);
      } else if (change.kind === "themeMode") {
        setThemeModeState(change.value);
      } else {
        setLocaleState(change.value);
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  useEffect(() => {
    // Skip the initial (pre-hydration) default render so we never clobber the
    // stored theme the bootstrap script already applied to <html>.
    if (!hydrated) return;
    applyDocumentPreferences(themeMode, locale);
  }, [hydrated, themeMode, locale]);

  const setThemeMode = useCallback((next: ThemeMode) => {
    if (!isThemeMode(next)) return;
    setThemeModeState(next);
    writeStoredThemeMode(next);
  }, []);

  const setLocale = useCallback((next: Locale) => {
    if (!isLocale(next)) return;
    setLocaleState(next);
    writeStoredLocale(next);
  }, []);

  const value = useMemo<StudioPreferencesContextValue>(
    () => ({
      themeMode,
      locale,
      hydrated,
      setThemeMode,
      setLocale,
    }),
    [themeMode, locale, hydrated, setThemeMode, setLocale],
  );

  return (
    <StudioPreferencesContext.Provider value={value}>
      {children}
    </StudioPreferencesContext.Provider>
  );
}

export function useStudioPreferences(): StudioPreferencesContextValue {
  const ctx = useContext(StudioPreferencesContext);
  if (!ctx) {
    throw new Error("useStudioPreferences must be used within StudioPreferencesProvider");
  }
  return ctx;
}
