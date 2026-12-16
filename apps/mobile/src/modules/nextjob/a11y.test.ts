import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as z from "zod";

// Guards #517: every NextJob screen exposes screen-reader labels, and the
// labels it uses exist in every locale.
const MODULE_DIR = __dirname;
const TRANSLATIONS_DIR = join(
  __dirname,
  "../../../../../packages/i18n/src/translations",
);
const LOCALES = ["en", "ar", "es"] as const;

const SCREENS = [
  "applications/applications-list.tsx",
  "career/claims-tab.tsx",
  "career/import-tab.tsx",
  "career/interview-prep-screen.tsx",
  "career/network-screen.tsx",
] as const;

const A11Y_KEYS = ["status", "actionForJob", "actionFor", "untitled"] as const;

const readSource = (file: string): string =>
  readFileSync(join(MODULE_DIR, file), "utf8");

const dashboardSchema = z.object({
  nextjob: z.object({
    mobile: z.object({
      a11y: z.record(z.string(), z.string()).optional(),
    }),
  }),
});

const readA11yTranslations = (locale: string): Record<string, string> => {
  const json: unknown = JSON.parse(
    readFileSync(join(TRANSLATIONS_DIR, locale, "dashboard.json"), "utf8"),
  );
  return dashboardSchema.parse(json).nextjob.mobile.a11y ?? {};
};

describe("NextJob mobile accessibility", () => {
  it.each(SCREENS)("%s sets accessibility labels", (file) => {
    expect(readSource(file)).toMatch(/accessibilityLabel=/);
  });

  it("swipe deck offers pass and stage as labelled buttons", () => {
    const source = readSource("feed/swipe-deck.tsx");
    for (const key of ["pass", "stageDraft"]) {
      expect(source).toContain(
        `accessibilityLabel={t("nextjob.dashboard.${key}")}`,
      );
    }
    // The ✕ / ✓ glyphs are decorative; the labels above speak for them.
    expect(source.match(/importantForAccessibility="no"/g)).toHaveLength(2);
  });

  it.each(LOCALES)("%s has every a11y label", (locale) => {
    const missing = A11Y_KEYS.filter(
      (key) => typeof readA11yTranslations(locale)[key] !== "string",
    );
    expect(missing).toEqual([]);
  });
});
