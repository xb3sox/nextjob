// Translation parity check: every locale has every key English has, in every
// namespace file. A missing key does not crash anything: i18next falls back to
// English, so a Spanish or Arabic page quietly shows English text. This makes
// that visible. Zero dependencies.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export const BASE_LOCALE = "en";

// Languages have different plural forms (English one and other, Arabic six),
// so a plural key is checked by form, not by its exact suffix.
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

/** Every leaf of a translation object as a dotted path. */
export function flattenKeys(object, prefix = "") {
  const keys = [];
  for (const [key, value] of Object.entries(object)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object") {
      keys.push(...flattenKeys(value, path));
    } else {
      keys.push(path);
    }
  }
  return keys;
}

const readKeys = (path) =>
  existsSync(path) ? flattenKeys(JSON.parse(readFileSync(path, "utf8"))) : [];

/** The plural categories a language has (`other` always), from the runtime. */
const pluralCategories = (locale) => {
  try {
    return new Set(
      new Intl.PluralRules(locale).resolvedOptions().pluralCategories,
    );
  } catch {
    return new Set(["one", "other"]);
  }
};

/**
 * The keys a locale must have for one English key: the key itself, or for a
 * plural key the same form, when the language has that form, and always
 * `other` (every language has it, and it is what the others fall back to).
 */
function requiredKeys(englishKey, categories) {
  const match = englishKey.match(PLURAL_SUFFIX);
  if (!match) return [englishKey];
  const base = englishKey.slice(0, -match[0].length);
  const form = match[1];
  return categories.has(form) ? [englishKey] : [`${base}_other`];
}

/**
 * Keys English has that another locale lacks, as `{ locale, file, key }`.
 * `expectedLocales` names the locales that must exist, so a deleted locale
 * folder reports every key; without it, the folders present are compared.
 * Keys a locale has beyond English are not a problem here.
 */
export function findMissingTranslations(translationsDir, expectedLocales) {
  const present = readdirSync(translationsDir).filter((name) =>
    statSync(join(translationsDir, name)).isDirectory(),
  );
  if (!present.includes(BASE_LOCALE)) return [];

  const locales = (expectedLocales ?? present)
    .filter((locale) => locale !== BASE_LOCALE)
    .sort((a, b) => a.localeCompare(b));

  const files = readdirSync(join(translationsDir, BASE_LOCALE))
    .filter((name) => name.endsWith(".json"))
    .sort((a, b) => a.localeCompare(b));

  const missing = [];
  for (const locale of locales) {
    const categories = pluralCategories(locale);
    for (const file of files) {
      const english = readKeys(join(translationsDir, BASE_LOCALE, file));
      const have = new Set(readKeys(join(translationsDir, locale, file)));
      const reported = new Set();
      for (const key of english) {
        for (const required of requiredKeys(key, categories)) {
          if (!have.has(required) && !reported.has(required)) {
            reported.add(required);
            missing.push({ locale, file, key: required });
          }
        }
      }
    }
  }
  return missing;
}
