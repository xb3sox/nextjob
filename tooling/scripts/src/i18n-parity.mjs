// Translation parity check: every locale has every key English has, in every
// namespace file. A missing key does not crash anything: i18next falls back to
// English, so a Spanish or Arabic page quietly shows English text. This makes
// that visible. Zero dependencies.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export const BASE_LOCALE = "en";

// Languages have different plural forms (English one/other, Arabic six), so
// plural keys are compared by their base name.
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;
const baseKey = (key) => key.replace(PLURAL_SUFFIX, "");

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

/**
 * Keys English has that another locale lacks, as `{ locale, file, key }`.
 * Keys a locale has beyond English are not a problem here.
 */
export function findMissingTranslations(translationsDir) {
  const locales = readdirSync(translationsDir).filter((name) =>
    statSync(join(translationsDir, name)).isDirectory(),
  );
  const others = locales
    .filter((locale) => locale !== BASE_LOCALE)
    .sort((a, b) => a.localeCompare(b));
  if (!locales.includes(BASE_LOCALE)) return [];

  const files = readdirSync(join(translationsDir, BASE_LOCALE))
    .filter((name) => name.endsWith(".json"))
    .sort((a, b) => a.localeCompare(b));

  const missing = [];
  for (const locale of others) {
    for (const file of files) {
      const english = readKeys(join(translationsDir, BASE_LOCALE, file));
      const have = new Set(
        readKeys(join(translationsDir, locale, file)).map(baseKey),
      );
      for (const key of english) {
        if (!have.has(baseKey(key))) missing.push({ locale, file, key });
      }
    }
  }
  return missing;
}
