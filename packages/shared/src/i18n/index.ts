import { EN_COPY, RO_COPY, type CopyKey } from "./copy.ts";

export { EN_COPY, RO_COPY, type CopyKey } from "./copy.ts";

export const LOCALES = ["ro", "en"] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "ro";

/** Shape of every `*_i18n` jsonb column (`title_i18n`, `body_i18n`, `theme_i18n`). */
export interface I18nText {
  ro: string;
  en: string;
}

export type CopyParams = Readonly<Record<string, string | number>>;

const DICTIONARIES: Readonly<Record<Locale, Readonly<Record<CopyKey, string>>>> = {
  ro: RO_COPY,
  en: EN_COPY,
};

const PLACEHOLDER = /\{(\w+)\}/g;

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Resolves a UI string. Throws when a `{placeholder}` in the copy has no matching param. */
export function t(locale: Locale, key: CopyKey, params: CopyParams = {}): string {
  return DICTIONARIES[locale][key].replace(PLACEHOLDER, (_match, name: string) => {
    const value = params[name];
    if (value === undefined) {
      throw new Error(`Missing copy param "${name}" for key "${key}"`);
    }
    return String(value);
  });
}

/** Picks the active locale from a jsonb `{ ro, en }` value, falling back to Romanian when empty. */
export function resolveI18nText(text: I18nText, locale: Locale): string {
  return text[locale] || text[DEFAULT_LOCALE];
}

const CEDILLA_TO_COMMA_BELOW: Readonly<Record<string, string>> = {
  "\u015E": "\u0218",
  "\u015F": "\u0219",
  "\u0162": "\u021A",
  "\u0163": "\u021B",
};

const TURKISH_CEDILLA = /[\u015E\u015F\u0162\u0163]/g;

export function containsTurkishCedilla(text: string): boolean {
  return /[\u015E\u015F\u0162\u0163]/.test(text);
}

/** Rewrites legacy cedilla letters (U+015E, U+015F, U+0162, U+0163) to comma-below Ș ș Ț ț. */
export function toCommaBelow(text: string): string {
  return text.replace(TURKISH_CEDILLA, (letter) => CEDILLA_TO_COMMA_BELOW[letter] ?? letter);
}

const COMPACT_UNITS = [
  { threshold: 1_000_000, suffix: "M" },
  { threshold: 1_000, suffix: "K" },
] as const;

/**
 * Formats engagement counts like the Page 8 right rail: `12,4K` in RO, `12.4K` in EN.
 * Values are truncated (never rounded up) so a count is never overstated.
 */
export function formatCompactCount(count: number, locale: Locale): string {
  if (!Number.isFinite(count) || count < 0) {
    throw new RangeError(`Count must be a finite non-negative number, got ${count}`);
  }
  const whole = Math.floor(count);
  const unit = COMPACT_UNITS.find(({ threshold }) => whole >= threshold);
  if (!unit) return String(whole);
  const scaled = Math.floor((whole / unit.threshold) * 10) / 10;
  const decimalSeparator = locale === "ro" ? "," : ".";
  return `${String(scaled).replace(".", decimalSeparator)}${unit.suffix}`;
}
