/**
 * Persistent Web Studio themeMode & locale preferences helper.
 * Pure TypeScript, SSR-safe when `window` / `localStorage` are unavailable.
 */

import { DEFAULT_LOCALE } from "./i18n.ts";
import { DEFAULT_THEME_MODE, THEME_MODES, themeTokensToCssVars, type ThemeMode } from "./tokens.ts";
import { LOCALES, type Locale } from "./types.ts";

export const THEME_STORAGE_KEY = "stagebuddy.studio.themeMode";
export const LOCALE_STORAGE_KEY = "stagebuddy.studio.locale";

export { DEFAULT_LOCALE, DEFAULT_THEME_MODE };

export type StorageReader = Pick<Storage, "getItem">;
export type StorageWriter = Pick<Storage, "setItem">;

export function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === "string" && (THEME_MODES as readonly string[]).includes(value);
}

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

function getDefaultStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readStoredThemeMode(storage?: StorageReader | null): ThemeMode {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return DEFAULT_THEME_MODE;
  try {
    const raw = target.getItem(THEME_STORAGE_KEY);
    return isThemeMode(raw) ? raw : DEFAULT_THEME_MODE;
  } catch {
    return DEFAULT_THEME_MODE;
  }
}

export function writeStoredThemeMode(
  mode: ThemeMode,
  storage?: StorageWriter | null,
): boolean {
  if (!isThemeMode(mode)) return false;
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return false;
  try {
    target.setItem(THEME_STORAGE_KEY, mode);
    return true;
  } catch {
    return false;
  }
}

export function readStoredLocale(storage?: StorageReader | null): Locale {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return DEFAULT_LOCALE;
  try {
    const raw = target.getItem(LOCALE_STORAGE_KEY);
    return isLocale(raw) ? raw : DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
}

export function writeStoredLocale(
  locale: Locale,
  storage?: StorageWriter | null,
): boolean {
  if (!isLocale(locale)) return false;
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return false;
  try {
    target.setItem(LOCALE_STORAGE_KEY, locale);
    return true;
  } catch {
    return false;
  }
}

export type PreferencesStorageChange =
  | { readonly kind: "themeMode"; readonly value: ThemeMode }
  | { readonly kind: "locale"; readonly value: Locale }
  | { readonly kind: "reset" }
  | null;

/** Parses a cross-tab `storage` event into a validated preference update. */
export function resolvePreferencesStorageEvent(event: {
  readonly key: string | null;
  readonly newValue: string | null;
}): PreferencesStorageChange {
  // Browsers emit key === null when another tab calls localStorage.clear().
  if (event.key === null) {
    return { kind: "reset" };
  }
  if (event.key === THEME_STORAGE_KEY) {
    return isThemeMode(event.newValue)
      ? { kind: "themeMode", value: event.newValue }
      : { kind: "themeMode", value: DEFAULT_THEME_MODE };
  }
  if (event.key === LOCALE_STORAGE_KEY) {
    return isLocale(event.newValue)
      ? { kind: "locale", value: event.newValue }
      : { kind: "locale", value: DEFAULT_LOCALE };
  }
  return null;
}

/** Applies theme CSS variables, data-theme-mode and lang to <html>. */
export function applyPreferencesToElement(
  element: { readonly dataset: DOMStringMap; lang: string; readonly style: CSSStyleDeclaration },
  themeMode: ThemeMode,
  locale: Locale,
): void {
  element.dataset.themeMode = themeMode;
  element.lang = locale;
  const vars = themeTokensToCssVars(themeMode);
  for (const [name, value] of Object.entries(vars)) {
    element.style.setProperty(name, value);
  }
}

/**
 * Blocking inline <head> script: applies the stored theme (CSS variables on
 * <html>), data-theme-mode and lang BEFORE first paint, so reloads and new
 * tabs never flash the default Light Plum theme before React hydrates.
 */
export function buildPreferencesBootstrapScript(): string {
  const varsByMode: Record<string, Record<string, string>> = {};
  for (const mode of THEME_MODES) {
    varsByMode[mode] = themeTokensToCssVars(mode);
  }
  return [
    "(function(){try{",
    `var V=${JSON.stringify(varsByMode)};`,
    `var t=window.localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});`,
    `if(!Object.prototype.hasOwnProperty.call(V,t)){t=${JSON.stringify(DEFAULT_THEME_MODE)};}`,
    `var l=window.localStorage.getItem(${JSON.stringify(LOCALE_STORAGE_KEY)});`,
    "var d=document.documentElement;d.setAttribute('data-theme-mode',t);",
    `if(${JSON.stringify(LOCALES)}.indexOf(l)!==-1){d.setAttribute('lang',l);}`,
    "var s=V[t];for(var k in s){d.style.setProperty(k,s[k]);}",
    "}catch(e){}})();",
  ].join("");
}
