// Design-token check: app source must not use Tailwind's raw palette colors
// (bg-red-500, text-emerald-300, ...). Status and brand colors come from the
// theme tokens (success, warning, destructive, primary, ...), which carry
// their own light and dark values and keep one meaning per color. Zero
// dependencies.
import { readFileSync } from "node:fs";
import { relative } from "node:path";

import { posix, walk } from "./fs-walk.mjs";

const PALETTES =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
// Includes the directional and modifier forms: border-t-red-500,
// ring-offset-red-500, inset-ring-red-500, drop-shadow-red-500.
const UTILITIES =
  "bg|text|fill|stroke|from|to|via|divide|outline|decoration|shadow|drop-shadow|accent|caret|placeholder|border(?:-[xytrblse])?|ring(?:-offset)?|inset-ring";

/** A palette color utility: `bg-red-500`, `dark:text-emerald-300`, ... */
export const PALETTE_CLASS = new RegExp(
  `\\b(?:${UTILITIES})-(?:${PALETTES})-\\d{2,3}\\b`,
  "g",
);

/** App and UI source that renders pages and components. */
const SCOPE =
  /^(apps\/(web|mobile|extension)\/src|packages\/(ui|email|cms)\/(?:[^/]+\/)*src)\/.*\.tsx?$/;
const TEST_FILE = /\.(test|spec)\.tsx?$/;

const blank = (text) => text.replace(/[^\n]/g, " ");

/** Whether only whitespace precedes the current position on its line. */
const startsLine = (out) => out.slice(out.lastIndexOf("\n") + 1).trim() === "";

/**
 * Replaces comments with spaces, keeping every newline so line numbers stay
 * right. A small state machine rather than a regex: a comment marker inside
 * a string is not a comment, and a block-comment opener inside a line
 * comment does not start a block comment.
 *
 * It errs toward reporting. A missed violation defeats the guard, while a
 * reported comment is fixed by rewording it, so a `//` only starts a comment
 * when it begins the line (a `//` in JSX text or after code is code), and a
 * palette class named in a trailing comment is reported. Other limits: a
 * regex literal containing a quote can confuse it, and a comment inside a
 * template-literal interpolation is scanned as text (reported).
 */
export function blankComments(text) {
  const length = text.length;
  let out = "";
  let i = 0;
  while (i < length) {
    const char = text[i];
    const next = text[i + 1];

    if (char === "/" && next === "/" && startsLine(out)) {
      const end = text.indexOf("\n", i);
      const stop = end === -1 ? length : end;
      out += blank(text.slice(i, stop));
      i = stop;
    } else if (char === "/" && next === "*") {
      const end = text.indexOf("*/", i + 2);
      const stop = end === -1 ? length : end + 2;
      out += blank(text.slice(i, stop));
      i = stop;
    } else if (char === '"' || char === "'" || char === "`") {
      // A string, kept as is. Quotes and apostrophes end at a newline: only
      // template literals span lines.
      let j = i + 1;
      while (j < length && text[j] !== char) {
        if (text[j] === "\\") j++;
        if (char !== "`" && text[j] === "\n") break;
        j++;
      }
      out += text.slice(i, j + 1);
      i = j + 1;
    } else {
      out += char;
      i++;
    }
  }
  return out;
}

/**
 * Every palette color utility in scope, with its file and line.
 *
 * This is a text scan: it guards against drift, it does not prove the
 * absence of raw colors. A class assembled at runtime (`bg-${hue}-500`) is
 * not seen, and text inside comments is ignored.
 */
export function findPaletteColorClasses(root) {
  const found = [];
  for (const file of walk(root)) {
    const rel = posix(relative(root, file));
    if (!SCOPE.test(rel) || TEST_FILE.test(rel)) continue;

    const lines = blankComments(readFileSync(file, "utf8")).split("\n");
    lines.forEach((text, index) => {
      for (const match of text.matchAll(PALETTE_CLASS)) {
        found.push({ file: rel, line: index + 1, match: match[0] });
      }
    });
  }
  return found;
}
