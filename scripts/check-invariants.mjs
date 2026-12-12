#!/usr/bin/env node
// Static StageBuddy invariant checker. Zero dependencies (Node built-ins only).
//
// Usage: node scripts/check-invariants.mjs [repoRoot]
// Exit codes: 0 = all invariants hold, 1 = violations found, 2 = checker failure.
//
// Invariants (docs/SPEC.md sections 3.1 and 3.3):
//   no-turkish-cedilla      Romanian text uses comma-below glyphs only.
//   no-urmeaza-label        The label is always written with diacritics.
//   no-expo-public-secret   EXPO_PUBLIC_* variables are bundled into the app, so none may hold a secret.
//   no-expo-av              expo-av is deprecated; use expo-video / expo-audio.
//   no-classname            NativeWind is banned; style with StyleSheet.create.
//   no-raw-hex              Colors come from packages/shared/src/theme/tokens.ts.
//
// This file is excluded from its own scan because it names every banned pattern.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SELF_PATH = "scripts/check-invariants.mjs";

const IGNORED_DIRECTORIES = new Set([
  ".git",
  ".agents",
  ".kiro",
  ".expo",
  ".next",
  ".venv",
  "__pycache__",
  "build",
  "coverage",
  "dist",
  "docs",
  "graphify-out",
  "node_modules",
]);

const TEXT_EXTENSIONS = new Set([
  ".cjs", ".css", ".html", ".js", ".json", ".jsx", ".md", ".mjs", ".py",
  ".sh", ".sql", ".toml", ".ts", ".tsx", ".txt", ".yaml", ".yml",
]);

const MAX_FILE_BYTES = 1024 * 1024;

const MOBILE_SOURCE_PREFIXES = ["apps/mobile/app/", "apps/mobile/src/"];
const MOBILE_SOURCE_EXTENSIONS = new Set([".js", ".jsx", ".ts", ".tsx"]);

const SECRET_NAME_PATTERN = /SECRET|PRIVATE|SERVICE_ROLE|PASSWORD|TOKEN|SIGNING|CREDENTIAL/;
const KEY_NAME_PATTERN = /(^|_)KEY(_|$)/;
const PUBLIC_KEY_NAME_PATTERN = /(ANON|PUBLISHABLE)_KEY/;

function isMobileSource(relativePath) {
  return (
    MOBILE_SOURCE_PREFIXES.some((prefix) => relativePath.startsWith(prefix)) &&
    MOBILE_SOURCE_EXTENSIONS.has(extname(relativePath))
  );
}

function isSecretVariableName(name) {
  if (SECRET_NAME_PATTERN.test(name)) return true;
  return KEY_NAME_PATTERN.test(name) && !PUBLIC_KEY_NAME_PATTERN.test(name);
}

export const RULES = [
  {
    id: "no-turkish-cedilla",
    message: "Turkish cedilla glyph found; use Romanian comma-below (U+0218/U+0219/U+021A/U+021B)",
    pattern: /[\u015E\u015F\u0162\u0163]/g,
    appliesTo: () => true,
  },
  {
    id: "no-urmeaza-label",
    message: "Label written without diacritics; use the Romanian form with comma-below and breve",
    pattern: /Urmeaza:/g,
    appliesTo: () => true,
  },
  {
    id: "no-expo-public-secret",
    message: "EXPO_PUBLIC_* variable looks like a secret; EXPO_PUBLIC_* values ship inside the app bundle",
    pattern: /EXPO_PUBLIC_[A-Z0-9_]+/g,
    accepts: (match) => isSecretVariableName(match[0].slice("EXPO_PUBLIC_".length)),
    appliesTo: () => true,
  },
  {
    id: "no-expo-av",
    message: "expo-av is deprecated; use expo-video or expo-audio",
    pattern: /["'`]expo-av(?:\/[^"'`]*)?["'`]/g,
    appliesTo: () => true,
  },
  {
    id: "no-classname",
    message: "className= prop found; NativeWind is banned, use typed StyleSheet.create",
    pattern: /\bclassName\s*=/g,
    appliesTo: isMobileSource,
  },
  {
    id: "no-raw-hex",
    message: "Raw hex color literal found; import colors from packages/shared/src/theme/tokens.ts",
    pattern: /(?<![\w&])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?!\w)/gi,
    appliesTo: isMobileSource,
  },
];

function isScannableFile(fileName) {
  return TEXT_EXTENSIONS.has(extname(fileName)) || basename(fileName).startsWith(".env");
}

function toPosixPath(path) {
  return path.split(sep).join("/");
}

function* walkFiles(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!IGNORED_DIRECTORIES.has(entry.name)) yield* walkFiles(fullPath);
    } else if (entry.isFile() && isScannableFile(entry.name)) {
      yield fullPath;
    }
  }
}

function findingsForLine(rules, line) {
  const findings = [];
  for (const rule of rules) {
    for (const match of line.matchAll(rule.pattern)) {
      if (rule.accepts && !rule.accepts(match)) continue;
      findings.push({ rule: rule.id, message: rule.message, column: match.index + 1, snippet: match[0] });
    }
  }
  return findings;
}

export function scanFile(root, filePath) {
  const relativePath = toPosixPath(relative(root, filePath));
  if (relativePath === SELF_PATH || statSync(filePath).size > MAX_FILE_BYTES) return [];

  const rules = RULES.filter((rule) => rule.appliesTo(relativePath));
  const lines = readFileSync(filePath, "utf8").split(/\r?\n/);
  return lines.flatMap((line, index) =>
    findingsForLine(rules, line).map((finding) => ({ ...finding, file: relativePath, line: index + 1 })),
  );
}

export function scanRepository(root) {
  const absoluteRoot = resolve(root);
  return [...walkFiles(absoluteRoot)].flatMap((filePath) => scanFile(absoluteRoot, filePath));
}

function formatFinding(finding) {
  return `${finding.file}:${finding.line}:${finding.column} [${finding.rule}] ${finding.message} (${finding.snippet})`;
}

function main(argv) {
  const defaultRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const root = argv[0] ? resolve(argv[0]) : defaultRoot;

  let findings;
  try {
    findings = scanRepository(root);
  } catch (error) {
    console.error(`check-invariants: cannot scan ${root}: ${error.message}`);
    return 2;
  }

  if (findings.length === 0) {
    console.log(`check-invariants: OK (${RULES.length} invariants hold in ${root})`);
    return 0;
  }
  for (const finding of findings) console.error(formatFinding(finding));
  console.error(`check-invariants: ${findings.length} violation(s) found`);
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
