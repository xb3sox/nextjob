import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Forms that hold credentials, one-time codes or an account address must
 * post. A form submitted before its JavaScript loads (a slow network, a
 * failed chunk) otherwise falls back to the browser default, GET, and puts
 * every field, the password included, in the URL, the history and server
 * logs.
 */
const SRC = fileURLToPath(new URL("../..", import.meta.url));
const CREDENTIAL_FORM_DIRS = [
  "modules/auth",
  "modules/user/settings/security",
  "modules/admin/users/user/accounts",
];

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".tsx") ? [path] : [];
  });

/** Opening <form …> and <motion.form …> tags, attributes included. */
const formTags = (source: string): string[] =>
  [...source.matchAll(/<(?:motion\.)?form\b[^>]*>/g)].map((match) => match[0]);

describe("credential forms", () => {
  const files = CREDENTIAL_FORM_DIRS.flatMap((dir) =>
    sourceFiles(join(SRC, dir)),
  );

  it("finds the forms it guards", () => {
    expect(
      files.filter((file) => formTags(readFileSync(file, "utf8")).length > 0)
        .length,
    ).toBeGreaterThanOrEqual(10);
  });

  it("post, so a submit before hydration keeps fields out of the URL", () => {
    const unsafe = files.flatMap((file) =>
      formTags(readFileSync(file, "utf8"))
        .filter((tag) => !/\bmethod="post"/.test(tag))
        .map(() => relative(SRC, file)),
    );
    expect(unsafe).toEqual([]);
  });
});
