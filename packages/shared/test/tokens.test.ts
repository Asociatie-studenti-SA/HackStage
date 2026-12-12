import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  DEFAULT_THEME_MODE,
  THEME_MODES,
  THEMES,
  getThemeTokens,
  isThemeMode,
  type ThemeMode,
  type ThemeTokens,
} from "../src/theme/tokens.ts";

const SPEC_PATH = new URL("../../../docs/SPEC.md", import.meta.url);

/** Reads the `Token Key | light_plum | night_oled | sunlight_hbm` table from SPEC Section 3.2. */
function readSpecTokenTable(): Record<ThemeMode, Record<string, string>> {
  const spec = readFileSync(SPEC_PATH, "utf8");
  const section = spec.split("### 3.2")[1]?.split("### 3.3")[0];
  assert.ok(section, "docs/SPEC.md must contain Section 3.2");
  const table: Record<ThemeMode, Record<string, string>> = {
    light_plum: {},
    night_oled: {},
    sunlight_hbm: {},
  };
  const rowPattern = /^\|\s*`([a-zA-Z.]+)`\s*\|\s*`([^`]+)`\s*\|\s*`([^`]+)`\s*\|\s*`([^`]+)`\s*\|$/;
  for (const line of section.split("\n")) {
    const match = rowPattern.exec(line.trim());
    if (!match) continue;
    const [, key, light, night, sunlight] = match as unknown as [string, string, string, string, string];
    table.light_plum[key] = light;
    table.night_oled[key] = night;
    table.sunlight_hbm[key] = sunlight;
  }
  return table;
}

function flatten(tokens: ThemeTokens): Record<string, string> {
  const flat: Record<string, string> = {};
  for (const [group, values] of Object.entries(tokens)) {
    for (const [name, value] of Object.entries(values as Record<string, string>)) {
      flat[`${group}.${name}`] = value;
    }
  }
  return flat;
}

describe("theme tokens", () => {
  const specTable = readSpecTokenTable();

  it("parses all 24 token rows from docs/SPEC.md Section 3.2", () => {
    assert.equal(Object.keys(specTable.light_plum).length, 24);
  });

  for (const mode of THEME_MODES) {
    it(`${mode} matches every key and value in docs/SPEC.md Section 3.2 exactly`, () => {
      assert.deepEqual(flatten(THEMES[mode]), specTable[mode]);
    });
  }

  it("spot-checks the anchor colours of each mode", () => {
    assert.equal(THEMES.light_plum.bg.canvas, "#FFFFFF");
    assert.equal(THEMES.light_plum.brand.plum, "#4A2552");
    assert.equal(THEMES.light_plum.brand.dockEnd, "#A82291");
    assert.equal(THEMES.night_oled.bg.canvas, "#090B0E");
    assert.equal(THEMES.night_oled.border.hairline, "rgba(255,255,255,0.08)");
    assert.equal(THEMES.sunlight_hbm.bg.surface, "#0D1117");
    assert.equal(THEMES.sunlight_hbm.status.positive, "#4ADE80");
  });

  it("defaults to light_plum", () => {
    assert.equal(DEFAULT_THEME_MODE, "light_plum");
    assert.deepEqual(THEME_MODES, ["light_plum", "night_oled", "sunlight_hbm"]);
  });

  it("getThemeTokens resolves known modes and falls back to light_plum", () => {
    assert.equal(getThemeTokens("night_oled"), THEMES.night_oled);
    assert.equal(getThemeTokens("sepia"), THEMES.light_plum);
    assert.equal(getThemeTokens(undefined), THEMES.light_plum);
  });

  it("isThemeMode only accepts the three canonical modes", () => {
    assert.equal(isThemeMode("sunlight_hbm"), true);
    assert.equal(isThemeMode("dark"), false);
    assert.equal(isThemeMode(1), false);
  });

  it("token objects are deeply frozen", () => {
    assert.ok(Object.isFrozen(THEMES));
    assert.ok(Object.isFrozen(THEMES.light_plum));
    assert.ok(Object.isFrozen(THEMES.light_plum.brand));
    assert.throws(() => {
      (THEMES.light_plum.brand as { plum: string }).plum = "#000000";
    }, TypeError);
  });
});
