// Shared by the governance checks. Zero dependencies.
import { readdirSync } from "node:fs";
import { join } from "node:path";

/** Directories that hold dependencies, build output or generated files. */
export const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  ".turbo",
  ".wxt",
  ".output",
  "dist",
  "build",
]);

/** Every file under `dir`, skipping SKIP_DIRS. */
export function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

/** Forward slashes, so patterns work the same on every platform. */
export const posix = (path) => path.replace(/\\/g, "/");
