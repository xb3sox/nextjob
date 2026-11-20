import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The shared web components must mirror on Arabic pages, so they use
 * logical spacing and insets (ps/pe, ms/me, start/end), never physical
 * ones (pl/pr, ml/mr, left/right). A physical class left beside a logical
 * one silently cancels it in right-to-left (a "left-auto" override once
 * unpositioned the checked mark of data-table menus).
 *
 * Allowed: centering (left-1/2), classes tied to the physical side a popup
 * opened on (slide animations, tooltip arrows), and symmetric pairs
 * (left-0 with right-0 on the same element).
 */
const COMPONENTS = fileURLToPath(
  new URL("../../../../../packages/ui/web/src/components", import.meta.url),
);

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".tsx") ? [path] : [];
  });

/** A physical utility, after any variants (`hover:`, `data-[x]:`, …). */
const PHYSICAL_UTILITY =
  /^-?(?:pl|pr|ml|mr|left|right)-(?:\d|\[|px$|auto$|full$)/;

const physicalClasses = (line: string): string[] =>
  line.split(/[\s"'`]+/).filter((token) => {
    const utility = token.split(":").at(-1) ?? "";
    if (!PHYSICAL_UTILITY.test(utility)) return false;
    // Centering is direction-neutral.
    if (/^-?(?:left|right)-1\/2/.test(utility)) return false;
    // Tied to the physical side a popup was placed on (tooltip arrows).
    if (/data-\[side=(?:left|right)\]/.test(token)) return false;
    // A symmetric pair spans both sides, so it mirrors by itself.
    const pair = utility.replace(/^(-?)(left|right)-/, (_, sign, side) =>
      side === "left" ? `${sign}right-` : `${sign}left-`,
    );
    return !(utility.endsWith("-0") && line.includes(pair));
  });

describe("shared components use logical direction", () => {
  const files = sourceFiles(COMPONENTS);

  it("scans the components", () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it("have no physical padding, margin or inset classes", () => {
    const found = files.flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, index) =>
          physicalClasses(line).map(
            (token) => `${relative(COMPONENTS, file)}:${index + 1} ${token}`,
          ),
        ),
    );
    expect(found).toEqual([]);
  });
});
