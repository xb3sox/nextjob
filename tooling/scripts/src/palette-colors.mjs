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
const UTILITIES =
  "bg|text|border|ring|fill|stroke|from|to|via|divide|outline|decoration|shadow|accent|caret";

/** A palette color utility: `bg-red-500`, `dark:text-emerald-300`, ... */
export const PALETTE_CLASS = new RegExp(
  `\\b(?:${UTILITIES})-(?:${PALETTES})-\\d{2,3}\\b`,
  "g",
);

/** App and UI source that renders pages and components. */
const SCOPE =
  /^(apps\/(web|mobile|extension)\/src|packages\/(ui|email|cms)\/(?:[^/]+\/)*src)\/.*\.tsx?$/;
const TEST_FILE = /\.(test|spec)\.tsx?$/;

/** Every palette color utility in scope, with its file and line. */
export function findPaletteColorClasses(root) {
  const found = [];
  for (const file of walk(root)) {
    const rel = posix(relative(root, file));
    if (!SCOPE.test(rel) || TEST_FILE.test(rel)) continue;

    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((text, index) => {
      for (const match of text.matchAll(PALETTE_CLASS)) {
        found.push({ file: rel, line: index + 1, match: match[0] });
      }
    });
  }
  return found;
}
