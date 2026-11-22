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

/** A line that is only a `//` comment. */
const LINE_COMMENT = /^\s*\/\//;

/**
 * Blanks out block comments (`/* ... *\/`) but keeps every newline, so the
 * line numbers of the code around them stay right. Code on the same line as
 * a comment is kept.
 */
const blankBlockComments = (text) =>
  text.replace(/\/\*[\s\S]*?\*\//g, (comment) =>
    comment.replace(/[^\n]/g, " "),
  );

/**
 * Every palette color utility in scope, with its file and line.
 *
 * This is a text scan: it guards against drift, it does not prove the
 * absence of raw colors. A class assembled at runtime (`bg-${hue}-500`) is
 * not seen, and text inside comments is ignored (a trailing `//` comment
 * after code on the same line is not).
 */
export function findPaletteColorClasses(root) {
  const found = [];
  for (const file of walk(root)) {
    const rel = posix(relative(root, file));
    if (!SCOPE.test(rel) || TEST_FILE.test(rel)) continue;

    const lines = blankBlockComments(readFileSync(file, "utf8")).split("\n");
    lines.forEach((text, index) => {
      if (LINE_COMMENT.test(text)) return;
      for (const match of text.matchAll(PALETTE_CLASS)) {
        found.push({ file: rel, line: index + 1, match: match[0] });
      }
    });
  }
  return found;
}
