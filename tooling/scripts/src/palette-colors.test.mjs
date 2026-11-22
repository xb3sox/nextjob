import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import { findPaletteColorClasses, PALETTE_CLASS } from "./palette-colors.mjs";

let root;

const write = (rel, text) => {
  const path = join(root, rel);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
};

const matches = (text) => text.match(PALETTE_CLASS) ?? [];

void describe("palette class pattern", () => {
  void it("matches raw palette utilities, with variants and opacity", () => {
    assert.deepEqual(matches("bg-red-500"), ["bg-red-500"]);
    assert.deepEqual(matches("dark:text-emerald-300"), ["text-emerald-300"]);
    assert.deepEqual(matches("border-amber-500/25"), ["border-amber-500"]);
    assert.deepEqual(matches("from-blue-50 to-indigo-900"), [
      "from-blue-50",
      "to-indigo-900",
    ]);
  });

  void it("does not match design tokens", () => {
    assert.deepEqual(
      matches("bg-success/10 text-destructive border-warning"),
      [],
    );
    assert.deepEqual(matches("text-muted-foreground bg-primary"), []);
  });

  void it("matches directional borders, ring offsets and other modifier utilities", () => {
    for (const cls of [
      "border-t-red-500",
      "border-b-emerald-300",
      "border-x-blue-200",
      "border-s-amber-400",
      "ring-offset-rose-500",
      "placeholder-gray-400",
      "divide-slate-200",
      "outline-sky-500",
      "inset-ring-red-500",
      "drop-shadow-indigo-500",
    ]) {
      assert.deepEqual(matches(cls), [cls], cls);
    }
  });

  void it("does not match white and black, which scrims and overlays use", () => {
    assert.deepEqual(matches("bg-black/10 text-white"), []);
  });

  void it("does not match inside a longer word", () => {
    assert.deepEqual(matches("context-red-500 subtext-blue-100"), []);
  });
});

void describe("findPaletteColorClasses", () => {
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "palette-colors-"));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  void it("reports a palette class with its file and line", () => {
    write(
      "apps/web/src/modules/badge.tsx",
      'export const A = () => <b className="p-2">x</b>;\nexport const B = () => <b className="bg-amber-500/10">x</b>;\n',
    );
    assert.deepEqual(findPaletteColorClasses(root), [
      {
        file: "apps/web/src/modules/badge.tsx",
        line: 2,
        match: "bg-amber-500",
      },
    ]);
  });

  void it("covers mobile, extension and the shared UI packages", () => {
    write("apps/mobile/src/a.tsx", 'const c = "text-red-500";');
    write("apps/extension/src/b.tsx", 'const c = "text-emerald-500";');
    write(
      "packages/ui/web/src/components/c.tsx",
      'const c = "text-neutral-400";',
    );
    assert.equal(findPaletteColorClasses(root).length, 3);
  });

  void it("reports nothing for token classes", () => {
    write(
      "apps/web/src/ok.tsx",
      'const c = "bg-success/10 text-warning border-destructive";',
    );
    assert.deepEqual(findPaletteColorClasses(root), []);
  });

  void it("ignores test files, other directories, node_modules and build output", () => {
    write("apps/web/src/x.test.tsx", 'const c = "bg-red-500";');
    write("docs/guide.tsx", 'const c = "bg-red-500";');
    write("apps/web/node_modules/pkg/src/y.tsx", 'const c = "bg-red-500";');
    write("apps/web/.next/src/z.tsx", 'const c = "bg-red-500";');
    assert.deepEqual(findPaletteColorClasses(root), []);
  });

  void it("ignores a palette class named in line and block comments", () => {
    write(
      "apps/web/src/doc.tsx",
      [
        "// was bg-red-500 before the tokens",
        "/* border-t-amber-500 too */",
        "/**",
        " * text-emerald-300 in a doc comment",
        " */",
        "/* migration notes",
        "bg-red-500 was removed",
        "   and so was text-blue-300",
        "*/",
        'const ok = "bg-success";',
      ].join("\n"),
    );
    assert.deepEqual(findPaletteColorClasses(root), []);
  });

  void it("reports code that follows a block comment on the same line", () => {
    write(
      "apps/web/src/after.tsx",
      '/* temporary note */ const c = "bg-red-500";',
    );
    assert.deepEqual(findPaletteColorClasses(root), [
      { file: "apps/web/src/after.tsx", line: 1, match: "bg-red-500" },
    ]);
  });

  void it("reports a class on a code line that also has a trailing comment", () => {
    write(
      "apps/web/src/mixed.tsx",
      'const c = "bg-red-500"; // should be bg-destructive',
    );
    assert.equal(findPaletteColorClasses(root).length, 1);
  });

  void it("keeps line numbers right after a multi-line block comment", () => {
    write(
      "apps/web/src/lines.tsx",
      ["/*", " note", " note", "*/", 'const c = "text-red-500";'].join("\n"),
    );
    assert.deepEqual(findPaletteColorClasses(root), [
      { file: "apps/web/src/lines.tsx", line: 5, match: "text-red-500" },
    ]);
  });

  void it("is not fooled by a block-comment opener inside a line comment", () => {
    write(
      "apps/web/src/lookalike.tsx",
      [
        "// legacy syntax: /*",
        'const c = "bg-red-500";',
        "/* later note */",
      ].join("\n"),
    );
    assert.deepEqual(findPaletteColorClasses(root), [
      { file: "apps/web/src/lookalike.tsx", line: 2, match: "bg-red-500" },
    ]);
  });

  void it("is not fooled by comment markers inside strings", () => {
    write(
      "apps/web/src/strings.tsx",
      [
        'const url = "https://example.test/a/*b"; const c = "text-blue-300";',
        "const t = `// not a comment ${x} bg-amber-500`;",
      ].join("\n"),
    );
    assert.deepEqual(
      findPaletteColorClasses(root).map(({ line, match }) => [line, match]),
      [
        [1, "text-blue-300"],
        [2, "bg-amber-500"],
      ],
    );
  });

  void it("handles an escaped quote inside a string", () => {
    write(
      "apps/web/src/escape.tsx",
      'const s = "say \\"hi\\" // x"; const c = "bg-red-500";',
    );
    assert.equal(findPaletteColorClasses(root).length, 1);
  });

  void it("does not let // in JSX text hide a real class later on the line", () => {
    write(
      "apps/web/src/jsx.tsx",
      '<p>// help</p><div className="bg-red-500" />',
    );
    assert.deepEqual(findPaletteColorClasses(root), [
      { file: "apps/web/src/jsx.tsx", line: 1, match: "bg-red-500" },
    ]);
  });

  void it("errs toward reporting: a class named only in a trailing // comment is reported", () => {
    // A missed violation defeats the guard; a reported comment is fixed by
    // rewording it. Only comments that start the line are skipped.
    write(
      "apps/web/src/trail.tsx",
      'const ok = "bg-success"; // was bg-red-500',
    );
    assert.equal(findPaletteColorClasses(root).length, 1);
  });
});
