// Env documentation check: every variable an env schema declares must be
// documented in some `.env.example`. Zero dependencies.
import { readFileSync } from "node:fs";
import { relative } from "node:path";

import { posix, walk } from "./fs-walk.mjs";

/** Set by the platform or the runtime, never by a person editing a file. */
export const PLATFORM_VARS = new Set(["NODE_ENV"]);

/** Variable names an `.env.example` mentions, as `KEY=` or `# KEY=`. */
export function documentedVars(text) {
  const keys = new Set();
  for (const line of text.split("\n")) {
    const match = line.match(/^\s*#?\s*([A-Z][A-Z0-9_]+)\s*=/);
    if (match) keys.add(match[1]);
  }
  return keys;
}

/**
 * Variable names declared in an env schema file: object keys at the indent
 * the schemas use inside `server`, `client` and `shared` blocks.
 */
export function declaredVars(text) {
  const keys = new Set();
  for (const match of text.matchAll(/^ {4}([A-Z][A-Z0-9_]+)\s*:/gm)) {
    keys.add(match[1]);
  }
  return keys;
}

/**
 * Declared variables that no `.env.example` documents, with the schema file
 * that declares each. Platform variables are exempt.
 */
export function findUndocumentedEnvVars(root) {
  const files = walk(root).map((file) => ({
    file,
    rel: posix(relative(root, file)),
  }));

  const documented = new Set();
  for (const { file, rel } of files) {
    if (/(^|\/)\.env\.example$/.test(rel)) {
      for (const key of documentedVars(readFileSync(file, "utf8"))) {
        documented.add(key);
      }
    }
  }

  const undocumented = [];
  const seen = new Set();
  for (const { file, rel } of files) {
    if (!/(^|\/)env(\.config)?\.ts$/.test(rel)) continue;
    for (const key of declaredVars(readFileSync(file, "utf8"))) {
      if (seen.has(key) || PLATFORM_VARS.has(key) || documented.has(key)) {
        continue;
      }
      seen.add(key);
      undocumented.push({ key, file: rel });
    }
  }
  return undocumented;
}
