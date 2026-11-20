import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * i18next picks a plural key by the category `Intl.PluralRules` gives for
 * the count (`title_zero`, `title_two`, …). A key family missing one of its
 * language's categories shows the raw key, or the wrong language, for those
 * counts: Arabic needs zero, one, two, few, many and other, so a blocker
 * defined without `_zero` broke at a count of 0 (#351).
 */
const TRANSLATIONS = fileURLToPath(
  new URL("../../../../../packages/i18n/src/translations", import.meta.url),
);
const SUFFIX = /_(zero|one|two|few|many|other)$/;

type Messages = { [key: string]: string | Messages };

const flatKeys = (messages: Messages, prefix = ""): string[] =>
  Object.entries(messages).flatMap(([key, value]) =>
    typeof value === "string"
      ? [`${prefix}${key}`]
      : flatKeys(value, `${prefix}${key}.`),
  );

const locales = readdirSync(TRANSLATIONS, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

describe.each(locales)("%s plural keys", (locale) => {
  const categories = new Intl.PluralRules(locale).resolvedOptions()
    .pluralCategories;
  const namespaces = readdirSync(join(TRANSLATIONS, locale)).filter((file) =>
    file.endsWith(".json"),
  );

  it.each(namespaces)("%s defines every plural category", (namespace) => {
    const keys = flatKeys(
      JSON.parse(
        readFileSync(join(TRANSLATIONS, locale, namespace), "utf8"),
      ) as Messages,
    );
    const families = new Set(
      keys
        .filter((key) => SUFFIX.test(key))
        .map((key) => key.replace(SUFFIX, "")),
    );
    const missing = [...families].flatMap((family) =>
      categories
        .filter((category) => !keys.includes(`${family}_${category}`))
        .map((category) => `${family}_${category}`),
    );
    expect(missing).toEqual([]);
  });
});
