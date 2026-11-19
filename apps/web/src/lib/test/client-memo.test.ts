import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Client modules must not wrap components in React `memo`.
 *
 * A server component renders a client component through a lazy reference
 * that is new in every RSC payload. React resolves it to the `memo` object
 * but compares that with the old fiber's type, which for a simple memo is
 * the inner function, so the two never match. Every router.refresh() then
 * remounted the component and everything inside it: ThemeProvider sits
 * around the whole app, so each refresh after a save wiped all client
 * state on the page, including the "saved" messages (#355).
 *
 * The React Compiler already memoizes these components, so `memo` adds
 * nothing.
 */
const ROOTS = [
  fileURLToPath(new URL("../..", import.meta.url)),
  fileURLToPath(new URL("../../../../../packages/ui/web/src", import.meta.url)),
];
const REPO = fileURLToPath(new URL("../../../../..", import.meta.url));

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });

const isClientModule = (source: string): boolean =>
  /^\s*["']use client["']/.test(source);

/**
 * Any way of reaching a memo: importing a `memo` binding from any module
 * (React or a local re-export, aliased or not), or touching `.memo` on an
 * object (`React.memo(…)`, `const keep = R.memo`). A bare `memo(…)` call
 * needs one of those first. A source scan, not binding analysis: it is a
 * tripwire with the reason attached, not a proof.
 */
const usesMemo = (source: string): boolean =>
  /import\s*(?:type\s+)?\{[^}]*\bmemo\b[^}]*\}\s*from\s*["'][^"']+["']/.test(
    source,
  ) || /\.\s*memo\b/.test(source);

describe("client components", () => {
  const clientModules = ROOTS.flatMap(sourceFiles).filter((file) =>
    isClientModule(readFileSync(file, "utf8")),
  );

  it("finds the client modules it guards", () => {
    expect(clientModules.length).toBeGreaterThan(100);
  });

  it("are not wrapped in memo", () => {
    const offenders = clientModules
      .filter((file) => usesMemo(readFileSync(file, "utf8")))
      .map((file) => relative(REPO, file).replaceAll("\\", "/"));
    expect(offenders).toEqual([]);
  });

  it("would catch a memo-wrapped component", () => {
    expect(usesMemo('import { memo } from "react";')).toBe(true);
    expect(usesMemo('import { useState, memo as keep } from "react";')).toBe(
      true,
    );
    expect(usesMemo("const B = React.memo(() => null);")).toBe(true);
    expect(usesMemo("const C = R.memo<Props>(() => null);")).toBe(true);
    expect(usesMemo('import { memo as keep } from "~/lib/react";')).toBe(true);
    expect(usesMemo("const keep = React.memo;")).toBe(true);
    expect(usesMemo('  "use no memo";')).toBe(false);
    expect(usesMemo('import { useMemo } from "react";')).toBe(false);
  });
});
