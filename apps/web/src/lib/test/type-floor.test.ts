import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * DESIGN.md: 12px is the floor. Nothing a person reads may use `text-2xs`
 * (11px) or an arbitrary size under 12px. Only `aria-hidden` marketing
 * illustrations (`modules/marketing/home/illustrations/`) may use `text-2xs`.
 */
const ROOT = fileURLToPath(new URL("../../../../../", import.meta.url));
const SCANNED = ["apps/web/src", "packages/ui/web/src"];
const DECORATIVE = "apps/web/src/modules/marketing/home/illustrations/";
// `text-2xs` and its token, `text-[11px]`, `text-[0.7rem]`, and inline
// `fontSize: 11` (chart ticks) or `font-size: 11px`.
const SUB_FLOOR = new RegExp(
  [
    String.raw`\btext-2xs\b`,
    String.raw`\btext-\[(?:length:)?(?:[0-9]|1[01])(?:\.\d+)?px\]`,
    String.raw`\btext-\[(?:length:)?0?\.(?:[0-6]\d*|7[0-4]\d*)rem\]`,
    String.raw`\bfontSize:\s*["']?(?:[0-9]|1[01])(?:\.\d+)?(?:px)?\b(?!\.)`,
    String.raw`font-size:\s*(?:[0-9]|1[01])(?:\.\d+)?px`,
  ].join("|"),
);

const listFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === "node_modules" ? [] : listFiles(path);
    }
    return /\.(tsx?|css)$/.test(entry.name) ? [path] : [];
  });

describe("type floor", () => {
  it("keeps readable text at 12px or larger", () => {
    const offenders = SCANNED.flatMap((dir) => listFiles(join(ROOT, dir)))
      .map((path) => relative(ROOT, path))
      .filter((path) => !path.startsWith(DECORATIVE))
      .filter((path) => !/\.test\.tsx?$/.test(path))
      .flatMap((path) =>
        readFileSync(join(ROOT, path), "utf8")
          .split("\n")
          .flatMap((line, index) =>
            SUB_FLOOR.test(line) ? [`${path}:${index + 1}`] : [],
          ),
      );

    expect(offenders).toEqual([]);
  });
});

describe("review states", () => {
  it("paints pending review with --warning, not a palette colour", () => {
    const chart = readFileSync(
      join(ROOT, "apps/web/src/modules/nextjob/charts/claims-chart.tsx"),
      "utf8",
    );

    expect(chart).toMatch(/pending_review: "var\(--color-warning\)"/);
  });
});
