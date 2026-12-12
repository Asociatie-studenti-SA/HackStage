import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

import {
  DEFAULT_LOCALE,
  EN_COPY,
  LOCALES,
  RO_COPY,
  containsTurkishCedilla,
  formatCompactCount,
  isLocale,
  resolveI18nText,
  t,
  toCommaBelow,
} from "../src/i18n/index.ts";

const PACKAGE_ROOT = fileURLToPath(new URL("..", import.meta.url));
const TURKISH_CEDILLAS = /[\u015E\u015F\u0162\u0163]/;
const MISSPELLED_NEXT_UP = ["Urmeaz", "a:"].join("");

function listPackageFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "node_modules") return [];
    const path = join(dir, entry.name);
    return entry.isDirectory() ? listPackageFiles(path) : [path];
  });
}

describe("RO/EN dictionary", () => {
  it("defaults to Romanian and supports exactly ro | en", () => {
    assert.equal(DEFAULT_LOCALE, "ro");
    assert.deepEqual(LOCALES, ["ro", "en"]);
    assert.equal(isLocale("en"), true);
    assert.equal(isLocale("tr"), false);
  });

  it("has identical key sets in both languages with no empty strings", () => {
    assert.deepEqual(Object.keys(EN_COPY).sort(), Object.keys(RO_COPY).sort());
    for (const value of [...Object.values(RO_COPY), ...Object.values(EN_COPY)]) {
      assert.ok(value.trim().length > 0);
    }
  });

  it("uses the same placeholders in both languages", () => {
    const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const key of Object.keys(RO_COPY) as Array<keyof typeof RO_COPY>) {
      assert.deepEqual(placeholders(EN_COPY[key]), placeholders(RO_COPY[key]), key);
    }
  });

  it("uses comma-below letters for Romanian dock and settings labels", () => {
    assert.equal(t("ro", "dock.home"), "Acasă");
    assert.equal(t("ro", "dock.partners"), "Colaborări");
    assert.equal(t("ro", "settings.shareLocation"), "Locația mea pe hartă");
    assert.ok(t("ro", "settings.deleteAccount").startsWith("\u0218"));
    assert.ok(t("ro", "settings.terms").includes("\u021B"));
  });

  it("always renders Urmează: with ă", () => {
    assert.equal(t("ro", "stage.nextUp", { artist: "ALBERT NBN" }), "Urmează: ALBERT NBN");
    assert.equal(t("en", "stage.nextUp", { artist: "ALBERT NBN" }), "Up next: ALBERT NBN");
  });

  it("interpolates params and rejects missing ones", () => {
    assert.equal(t("ro", "export.publishStep", { step: 2 }), "Publică pasul 2/3");
    assert.equal(t("en", "home.usedCount", { count: "12.4K" }), "Used 12.4K times");
    assert.throws(() => t("ro", "export.publishStep"), /Missing copy param "step"/);
  });
});

describe("Romanian typography guard", () => {
  it("dictionary values contain zero Turkish cedillas", () => {
    for (const value of [...Object.values(RO_COPY), ...Object.values(EN_COPY)]) {
      assert.equal(TURKISH_CEDILLAS.test(value), false, value);
    }
  });

  it("no file in packages/shared contains a Turkish cedilla or the Urmeaza typo", () => {
    const files = listPackageFiles(PACKAGE_ROOT).filter((path) => /\.(ts|json|md)$/.test(path));
    assert.ok(files.length > 0);
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      assert.equal(TURKISH_CEDILLAS.test(text), false, `cedilla in ${file}`);
      assert.equal(text.includes(MISSPELLED_NEXT_UP), false, `typo in ${file}`);
    }
  });

  it("toCommaBelow rewrites every cedilla letter and leaves other text intact", () => {
    const legacy = "\u015Eapte \u0163ări, \u015Fi \u0162ara";
    const fixed = toCommaBelow(legacy);
    assert.equal(fixed, "\u0218apte \u021Bări, \u0219i \u021Aara");
    assert.equal(containsTurkishCedilla(legacy), true);
    assert.equal(containsTurkishCedilla(fixed), false);
    assert.equal(toCommaBelow("Mâncare"), "Mâncare");
  });
});

describe("i18n helpers", () => {
  it("resolveI18nText picks the locale and falls back to Romanian", () => {
    assert.equal(resolveI18nText({ ro: "Squad la festival", en: "Festival squad" }, "en"), "Festival squad");
    assert.equal(resolveI18nText({ ro: "Squad la festival", en: "" }, "en"), "Squad la festival");
  });

  it("formatCompactCount uses locale decimal separators and never rounds up", () => {
    assert.equal(formatCompactCount(342, "ro"), "342");
    assert.equal(formatCompactCount(12_400, "ro"), "12,4K");
    assert.equal(formatCompactCount(12_400, "en"), "12.4K");
    assert.equal(formatCompactCount(1_200, "ro"), "1,2K");
    assert.equal(formatCompactCount(10_000, "ro"), "10K");
    assert.equal(formatCompactCount(1_999, "en"), "1.9K");
    assert.equal(formatCompactCount(2_500_000, "ro"), "2,5M");
  });

  it("formatCompactCount rejects invalid counts", () => {
    assert.throws(() => formatCompactCount(-1, "ro"), RangeError);
    assert.throws(() => formatCompactCount(Number.NaN, "en"), RangeError);
  });
});
