import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import { findMissingTranslations, flattenKeys } from "./i18n-parity.mjs";

let root;

const write = (locale, file, object) => {
  mkdirSync(join(root, locale), { recursive: true });
  writeFileSync(join(root, locale, file), JSON.stringify(object));
};

void describe("flattenKeys", () => {
  void it("lists every leaf as a dotted path", () => {
    assert.deepEqual(
      flattenKeys({ a: "x", b: { c: "y", d: { e: "z" } } }).sort((a, b) =>
        a.localeCompare(b),
      ),
      ["a", "b.c", "b.d.e"],
    );
  });
});

void describe("findMissingTranslations", () => {
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "i18n-parity-"));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  void it("reports nothing when every locale has every English key", () => {
    write("en", "common.json", { a: "1", b: { c: "2" } });
    write("es", "common.json", { a: "uno", b: { c: "dos" } });
    write("ar", "common.json", { a: "1", b: { c: "2" } });
    assert.deepEqual(findMissingTranslations(root), []);
  });

  void it("reports a key a locale lacks, with its locale and file", () => {
    write("en", "common.json", { a: "1", b: { c: "2" } });
    write("es", "common.json", { a: "uno" });
    write("ar", "common.json", { a: "1", b: { c: "2" } });
    assert.deepEqual(findMissingTranslations(root), [
      { locale: "es", file: "common.json", key: "b.c" },
    ]);
  });

  void it("does not mind keys a locale has beyond English", () => {
    write("en", "common.json", { a: "1" });
    write("es", "common.json", { a: "uno", extra: "x" });
    assert.deepEqual(findMissingTranslations(root), []);
  });

  void it("compares plural keys by their base, since languages have different forms", () => {
    write("en", "common.json", {
      item_one: "1 item",
      item_other: "{{count}} items",
    });
    write("ar", "common.json", {
      item_zero: "z",
      item_one: "o",
      item_two: "t",
      item_few: "f",
      item_many: "m",
      item_other: "x",
    });
    write("es", "common.json", {
      item_one: "1 elemento",
      item_other: "{{count}} elementos",
    });
    assert.deepEqual(findMissingTranslations(root), []);
    write("es", "common.json", { other_key: "x" });
    assert.deepEqual(findMissingTranslations(root), [
      { locale: "es", file: "common.json", key: "item_one" },
      { locale: "es", file: "common.json", key: "item_other" },
    ]);
  });

  void it("reports a missing plural form, not only a missing key", () => {
    write("en", "common.json", {
      item_one: "1 item",
      item_other: "{{count}} items",
    });
    // Spanish has the singular but not the plural: it would fall back to English.
    write("es", "common.json", { item_one: "1 elemento" });
    assert.deepEqual(findMissingTranslations(root), [
      { locale: "es", file: "common.json", key: "item_other" },
    ]);
  });

  void it("asks only for the plural forms a language actually has", () => {
    // English one and other; Arabic has more forms, but needs no more than these.
    write("en", "common.json", { item_one: "1", item_other: "n" });
    write("ar", "common.json", { item_one: "1", item_other: "n" });
    assert.deepEqual(findMissingTranslations(root), []);
  });

  void it("reports every key when a locale that should exist has no folder", () => {
    write("en", "common.json", { a: "1", b: "2" });
    assert.deepEqual(findMissingTranslations(root, ["en", "es"]), [
      { locale: "es", file: "common.json", key: "a" },
      { locale: "es", file: "common.json", key: "b" },
    ]);
  });

  void it("reports every key of a file a locale does not have at all", () => {
    write("en", "billing.json", { a: "1", b: "2" });
    write("es", "common.json", { z: "z" });
    write("en", "common.json", { z: "z" });
    assert.deepEqual(findMissingTranslations(root), [
      { locale: "es", file: "billing.json", key: "a" },
      { locale: "es", file: "billing.json", key: "b" },
    ]);
  });

  void it("ignores files that are not locale folders", () => {
    write("en", "common.json", { a: "1" });
    writeFileSync(join(root, "index.ts"), "export {};\n");
    assert.deepEqual(findMissingTranslations(root), []);
  });
});
