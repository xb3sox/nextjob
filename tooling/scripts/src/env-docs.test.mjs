import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import {
  declaredVars,
  documentedVars,
  findUndocumentedEnvVars,
} from "./env-docs.mjs";

let root;

const write = (rel, text) => {
  const path = join(root, rel);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
};

const schema = (...keys) =>
  `export const env = defineEnv({\n  server: {\n${keys
    .map((key) => `    ${key}: z.string(),`)
    .join("\n")}\n  },\n});\n`;

void describe("documentedVars", () => {
  void it("reads KEY= lines and commented-out KEY= lines", () => {
    const keys = documentedVars(
      'FIRST_KEY="1"\n# SECOND_KEY=2\n  THIRD_KEY = 3\n# just a comment\nlower_case=1\n',
    );
    assert.deepEqual(
      [...keys].sort((a, b) => a.localeCompare(b)),
      ["FIRST_KEY", "SECOND_KEY", "THIRD_KEY"],
    );
  });
});

void describe("declaredVars", () => {
  void it("reads keys declared inside the schema blocks", () => {
    const keys = declaredVars(schema("FIRST_KEY", "SECOND_KEY"));
    assert.deepEqual(
      [...keys].sort((a, b) => a.localeCompare(b)),
      ["FIRST_KEY", "SECOND_KEY"],
    );
  });

  void it("ignores keys that are not at the schema indent", () => {
    assert.equal(declaredVars("const X = {\n  NOT_A_VAR: 1,\n};\n").size, 0);
  });
});

void describe("findUndocumentedEnvVars", () => {
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "env-docs-"));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  void it("reports nothing when every declared variable is documented", () => {
    write("apps/web/env.config.ts", schema("DATABASE_URL", "AUTH_SECRET"));
    write(".env.example", 'DATABASE_URL="x"\nAUTH_SECRET="y"\n');
    assert.deepEqual(findUndocumentedEnvVars(root), []);
  });

  void it("reports a declared variable that no .env.example documents, with its file", () => {
    write("apps/web/env.config.ts", schema("DATABASE_URL", "NEW_API_KEY"));
    write(".env.example", 'DATABASE_URL="x"\n');
    assert.deepEqual(findUndocumentedEnvVars(root), [
      { key: "NEW_API_KEY", file: "apps/web/env.config.ts" },
    ]);
  });

  void it("accepts documentation in any .env.example, including a commented-out line", () => {
    write("packages/billing/env.ts", schema("STRIPE_KEY"));
    write("apps/mobile/.env.example", '# STRIPE_KEY="optional"\n');
    assert.deepEqual(findUndocumentedEnvVars(root), []);
  });

  void it("exempts platform variables such as NODE_ENV", () => {
    write("apps/web/env.config.ts", schema("NODE_ENV"));
    assert.deepEqual(findUndocumentedEnvVars(root), []);
  });

  void it("reports a variable once even if several schemas declare it", () => {
    write("packages/a/env.ts", schema("SHARED_KEY"));
    write("packages/b/env.ts", schema("SHARED_KEY"));
    assert.equal(findUndocumentedEnvVars(root).length, 1);
  });

  void it("does not look inside node_modules or build output", () => {
    write("node_modules/pkg/env.ts", schema("VENDORED_KEY"));
    write("apps/web/.next/env.ts", schema("BUILT_KEY"));
    assert.deepEqual(findUndocumentedEnvVars(root), []);
  });
});
