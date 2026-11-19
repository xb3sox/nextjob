import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Components must not be wrapped in React `memo`.
 *
 * A server component renders a client component through a lazy reference
 * that is new in every RSC payload. React resolves it to the `memo` object
 * but compares that with the old fiber's type, which for a simple memo is
 * the inner function, so the two never match. Every router.refresh() then
 * remounted the component and everything inside it: ThemeProvider sits
 * around the whole app, so each refresh after a save wiped all client
 * state on the page, including the "saved" messages (#355).
 *
 * The React Compiler already memoizes components, so `memo` adds nothing.
 * The rule covers every module of the web app and the UI packages, not
 * only "use client" ones: any route to memo (a local shim that re-exports
 * it under another name included) has to import or re-export it, or read
 * `.memo`, somewhere in here.
 */
const SELF = fileURLToPath(import.meta.url);
const ROOTS = [
  fileURLToPath(new URL("../..", import.meta.url)),
  fileURLToPath(new URL("../../../../../packages/ui/web/src", import.meta.url)),
  fileURLToPath(
    new URL("../../../../../packages/ui/shared/src", import.meta.url),
  ),
];
const REPO = fileURLToPath(new URL("../../../../..", import.meta.url));

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });

/**
 * Importing or re-exporting a `memo` binding from any module (aliased or
 * not), or reading `.memo` on an object (`React.memo(…)`, `const k =
 * R.memo`). A source scan, not binding analysis: a tripwire with the reason
 * attached.
 */
const usesMemo = (source: string): boolean =>
  /(?:import|export)\s*(?:type\s+)?\{[^}]*\bmemo\b[^}]*\}\s*from\s*["'][^"']+["']/.test(
    source,
  ) || /\.\s*memo\b/.test(source);

describe("components", () => {
  const modules = ROOTS.flatMap(sourceFiles).filter((file) => file !== SELF);

  it("finds the modules it guards", () => {
    expect(modules.length).toBeGreaterThan(300);
  });

  it("are not wrapped in memo, and memo is not re-exported", () => {
    const offenders = modules
      .filter((file) => usesMemo(readFileSync(file, "utf8")))
      .map((file) => relative(REPO, file).replaceAll("\\", "/"));
    expect(offenders).toEqual([]);
  });

  it("would catch each route to memo", () => {
    expect(usesMemo('import { memo } from "react";')).toBe(true);
    expect(usesMemo('import { useState, memo as keep } from "react";')).toBe(
      true,
    );
    expect(usesMemo("const B = React.memo(() => null);")).toBe(true);
    expect(usesMemo("const C = R.memo<Props>(() => null);")).toBe(true);
    expect(usesMemo('import { memo as keep } from "~/lib/react";')).toBe(true);
    expect(usesMemo("const keep = React.memo;")).toBe(true);
    // A shim renaming it: caught where it re-exports from React.
    expect(usesMemo('export { memo as keep } from "react";')).toBe(true);
    expect(usesMemo('  "use no memo";')).toBe(false);
    expect(usesMemo('import { useMemo } from "react";')).toBe(false);
  });
});
