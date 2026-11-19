import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Translation values are copy, not JSON. A value carrying a quoted key
 * (`"label": "Entry 06: Questions"`) showed on the homepage as is.
 */
const TRANSLATIONS = fileURLToPath(
  new URL("../../../../../packages/i18n/src/translations", import.meta.url),
);
// A JSON fragment: a quoted key (any script), a colon, then a JSON value.
// Quoted prose followed by a colon and words ("Select "Features": then")
// is copy and does not match.
const LEAKED_KEY = /"[^"\\\n]+"\s*:\s*(?:"|[{[]|-?\d|true\b|false\b|null\b)/u;

type Messages = { [key: string]: string | Messages };

const values = (messages: Messages, prefix = ""): [string, string][] =>
  Object.entries(messages).flatMap(([key, value]) =>
    typeof value === "string"
      ? [[`${prefix}${key}`, value] as [string, string]]
      : values(value, `${prefix}${key}.`),
  );

describe("translation values", () => {
  const files = readdirSync(TRANSLATIONS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((locale) =>
      readdirSync(join(TRANSLATIONS, locale.name))
        .filter((file) => file.endsWith(".json"))
        .map((file) => join(TRANSLATIONS, locale.name, file)),
    );

  it("carry no leaked JSON keys", () => {
    const offenders = files.flatMap((file) =>
      values(JSON.parse(readFileSync(file, "utf8")) as Messages)
        .filter(([, value]) => LEAKED_KEY.test(value))
        .map(([key]) => `${file.split(/[\\/]/).slice(-2).join("/")}: ${key}`),
    );
    expect(offenders).toEqual([]);
  });

  it("would catch one", () => {
    expect(LEAKED_KEY.test('"label": "Entry 06: Questions"')).toBe(true);
    expect(LEAKED_KEY.test('"عنوان": "السجل 06"')).toBe(true);
    expect(LEAKED_KEY.test('{"count": 3}')).toBe(true);
    expect(LEAKED_KEY.test("Entry 06: Questions")).toBe(false);
    expect(LEAKED_KEY.test('Select "Features": then pick a plan')).toBe(false);
    expect(LEAKED_KEY.test("Open “Settings”: Privacy")).toBe(false);
  });
});
