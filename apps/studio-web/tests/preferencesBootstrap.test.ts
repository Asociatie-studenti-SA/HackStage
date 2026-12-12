import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { describe, it } from "node:test";

import {
  LOCALE_STORAGE_KEY,
  THEME_STORAGE_KEY,
  applyPreferencesToElement,
  buildPreferencesBootstrapScript,
  resolvePreferencesStorageEvent,
} from "../src/lib/preferences.ts";
import { themeTokensToCssVars } from "../src/lib/tokens.ts";

function makeFakeDocument() {
  const attributes = new Map<string, string>();
  const styleProps = new Map<string, string>();
  const documentElement = {
    setAttribute: (name: string, value: string) => attributes.set(name, value),
    style: { setProperty: (name: string, value: string) => styleProps.set(name, value) },
  };
  return { attributes, styleProps, document: { documentElement } };
}

function runBootstrap(stored: Record<string, string>) {
  const fake = makeFakeDocument();
  const localStorage = { getItem: (key: string) => (key in stored ? stored[key] : null) };
  runInNewContext(buildPreferencesBootstrapScript(), {
    window: { localStorage },
    document: fake.document,
  });
  return fake;
}

describe("Pre-paint preferences bootstrap script", () => {
  it("applies the stored Night OLED theme variables, data-theme-mode and lang before hydration", () => {
    const fake = runBootstrap({ [THEME_STORAGE_KEY]: "night_oled", [LOCALE_STORAGE_KEY]: "en" });
    assert.equal(fake.attributes.get("data-theme-mode"), "night_oled");
    assert.equal(fake.attributes.get("lang"), "en");
    const expected = themeTokensToCssVars("night_oled");
    assert.equal(fake.styleProps.get("--bg-canvas"), expected["--bg-canvas"]);
    assert.equal(fake.styleProps.size, Object.keys(expected).length);
  });

  it("falls back to Light Plum and leaves lang untouched for corrupt or missing values", () => {
    const fake = runBootstrap({ [THEME_STORAGE_KEY]: "__proto__", [LOCALE_STORAGE_KEY]: "fr" });
    assert.equal(fake.attributes.get("data-theme-mode"), "light_plum");
    assert.equal(fake.attributes.has("lang"), false);
  });

  it("never throws when localStorage is unavailable", () => {
    const fake = makeFakeDocument();
    assert.doesNotThrow(() =>
      runInNewContext(buildPreferencesBootstrapScript(), {
        window: {
          get localStorage(): Storage {
            throw new Error("SecurityError");
          },
        },
        document: fake.document,
      }),
    );
  });
});

describe("Preference sync edge cases", () => {
  it("treats a cross-tab localStorage.clear() (key === null) as a reset to defaults", () => {
    assert.deepEqual(resolvePreferencesStorageEvent({ key: null, newValue: null }), {
      kind: "reset",
    });
  });

  it("applyPreferencesToElement writes dataset, lang and every theme variable", () => {
    const styleProps = new Map<string, string>();
    const element = {
      dataset: {} as DOMStringMap,
      lang: "ro",
      style: {
        setProperty: (name: string, value: string) => styleProps.set(name, value),
      } as unknown as CSSStyleDeclaration,
    };
    applyPreferencesToElement(element, "sunlight_hbm", "en");
    assert.equal(element.dataset.themeMode, "sunlight_hbm");
    assert.equal(element.lang, "en");
    assert.equal(styleProps.get("--bg-canvas"), themeTokensToCssVars("sunlight_hbm")["--bg-canvas"]);
  });
});
