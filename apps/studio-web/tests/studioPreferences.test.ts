import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

import {
  DEFAULT_LOCALE,
  DEFAULT_THEME_MODE,
  LOCALE_STORAGE_KEY,
  THEME_STORAGE_KEY,
  isLocale,
  isThemeMode,
  readStoredLocale,
  readStoredThemeMode,
  resolvePreferencesStorageEvent,
  writeStoredLocale,
  writeStoredThemeMode,
} from "../src/lib/preferences.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = resolve(__dirname, "..");

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string): string | null {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      map.set(key, value);
    },
  };
}

describe("Web Studio persistent preferences helper (themeMode & locale)", () => {
  it("validates themeMode and locale values strictly", () => {
    assert.equal(isThemeMode("light_plum"), true);
    assert.equal(isThemeMode("night_oled"), true);
    assert.equal(isThemeMode("sunlight_hbm"), true);
    assert.equal(isThemeMode("dark_mode"), false);
    assert.equal(isThemeMode(null), false);

    assert.equal(isLocale("ro"), true);
    assert.equal(isLocale("en"), true);
    assert.equal(isLocale("fr"), false);
    assert.equal(isLocale(undefined), false);
  });

  it("is SSR-safe when window/storage is unavailable and falls back to defaults", () => {
    assert.equal(readStoredThemeMode(), DEFAULT_THEME_MODE);
    assert.equal(readStoredLocale(), DEFAULT_LOCALE);
    assert.equal(readStoredThemeMode(null), "light_plum");
    assert.equal(readStoredLocale(null), "ro");
    assert.equal(writeStoredThemeMode("night_oled", null), false);
    assert.equal(writeStoredLocale("en", null), false);
  });

  it("reads, writes, and rejects corrupt stored values safely", () => {
    const storage = createMemoryStorage();
    assert.equal(writeStoredThemeMode("night_oled", storage), true);
    assert.equal(writeStoredLocale("en", storage), true);
    assert.equal(readStoredThemeMode(storage), "night_oled");
    assert.equal(readStoredLocale(storage), "en");

    const corrupt = createMemoryStorage({
      [THEME_STORAGE_KEY]: "neon_invalid",
      [LOCALE_STORAGE_KEY]: "de",
    });
    assert.equal(readStoredThemeMode(corrupt), "light_plum");
    assert.equal(readStoredLocale(corrupt), "ro");

    const throwingStorage = {
      getItem(): string | null {
        throw new Error("SecurityError");
      },
      setItem(): void {
        throw new Error("QuotaExceededError");
      },
    };
    assert.equal(readStoredThemeMode(throwingStorage), "light_plum");
    assert.equal(readStoredLocale(throwingStorage), "ro");
    assert.equal(writeStoredThemeMode("sunlight_hbm", throwingStorage), false);
    assert.equal(writeStoredLocale("en", throwingStorage), false);
  });

  it("parses cross-tab storage events cleanly", () => {
    assert.deepEqual(
      resolvePreferencesStorageEvent({ key: THEME_STORAGE_KEY, newValue: "sunlight_hbm" }),
      { kind: "themeMode", value: "sunlight_hbm" },
    );
    assert.deepEqual(
      resolvePreferencesStorageEvent({ key: THEME_STORAGE_KEY, newValue: "invalid" }),
      { kind: "themeMode", value: "light_plum" },
    );
    assert.deepEqual(
      resolvePreferencesStorageEvent({ key: LOCALE_STORAGE_KEY, newValue: "en" }),
      { kind: "locale", value: "en" },
    );
    assert.equal(
      resolvePreferencesStorageEvent({ key: "other.key", newValue: "night_oled" }),
      null,
    );
  });
});

describe("Root layout & all 3 workspace views share StudioPreferencesContext", () => {
  it("mounts StudioPreferencesProvider in app/layout.tsx and consumes useStudioPreferences across /studio, /demo, and /ops", () => {
    const layoutSource = readFileSync(join(STUDIO_ROOT, "app", "layout.tsx"), "utf8");
    assert.match(layoutSource, /StudioPreferencesProvider/);
    assert.match(layoutSource, /<StudioPreferencesProvider>\{children\}<\/StudioPreferencesProvider>/);

    const workspaceFiles = [
      join(STUDIO_ROOT, "src", "components", "SwipeDeckWorkspace.tsx"),
      join(STUDIO_ROOT, "src", "components", "DemoJudgeMirror.tsx"),
      join(STUDIO_ROOT, "src", "components", "OpsConsole.tsx"),
    ];

    for (const filePath of workspaceFiles) {
      const source = readFileSync(filePath, "utf8");
      assert.match(source, /useStudioPreferences\(\)/, `Expected useStudioPreferences() in ${filePath}`);
      assert.doesNotMatch(
        source,
        /useState<ThemeMode>|useState\(["']light_plum["']\)/,
        `Found local ThemeMode reset state in ${filePath}`,
      );
      assert.doesNotMatch(
        source,
        /useState<Locale>|useState\(["']ro["']\)/,
        `Found local Locale reset state in ${filePath}`,
      );
    }

    const chromeSource = readFileSync(
      join(STUDIO_ROOT, "src", "components", "StudioChrome.tsx"),
      "utf8",
    );
    assert.match(chromeSource, /href="\/studio"/);
    assert.match(chromeSource, /href="\/demo"/);
    assert.match(chromeSource, /href="\/ops"/);
  });
});
