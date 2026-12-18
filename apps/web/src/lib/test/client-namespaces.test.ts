import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { config } from "@workspace/i18n";

import { clientNamespaces } from "../providers/client-namespaces";

import type { RouteGroup } from "../providers/client-namespaces";

/**
 * The client only receives the translation namespaces of the root plus the
 * route group it renders (#557). Any client component a route group reaches
 * (through its own files and the ones they import) must use namespaces in
 * that list, or its keys would not resolve on the first render.
 *
 * Namespaces are read from `useTranslation(...)` calls and from `"ns:key"`
 * literals, which cover keys passed through config (menu labels) to a
 * generic `t`. A bare `useTranslation()` would ask for every namespace, so
 * it is not allowed in client code.
 */
const SRC = fileURLToPath(new URL("../..", import.meta.url));
const APP = join(SRC, "app");
const LOCALE = join(APP, "[locale]");
const UI_WEB = fileURLToPath(
  new URL("../../../../../packages/ui/web/src", import.meta.url),
);
const TRANSLATIONS = fileURLToPath(
  new URL("../../../../../packages/i18n/src/translations/en", import.meta.url),
);

// Group 3 is the end of the key: a quote, or `${` for a template literal.
const NAMESPACE = new RegExp(
  `["'\`](${config.namespaces.join("|")}):([\\w.-]*)(["'\`]|\\$\\{)`,
  "g",
);
const USE_TRANSLATION = /useTranslation\(\s*(\[[^\]]*\]|["'][^"']*["'])?/g;
const IMPORT = /(?:from\s+|import\s*\(\s*|import\s+)["']([^"']+)["']/g;
const EXTENSIONS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

const GROUPS: Record<RouteGroup, string> = {
  marketing: "(marketing)",
  auth: "auth",
  dashboard: "dashboard",
  admin: "admin",
};

const ROOT_ENTRIES = [
  join(LOCALE, "layout.tsx"),
  join(LOCALE, "error.tsx"),
  join(LOCALE, "not-found.tsx"),
  join(APP, "global-not-found.tsx"),
];

const read = (file: string) => readFileSync(file, "utf8");

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
      ? [path]
      : [];
  });

const UI_WEB_IMPORT = "@workspace/ui-web/";

const resolveImport = (from: string, specifier: string) => {
  const base = specifier.startsWith("~/")
    ? join(SRC, specifier.slice(2))
    : specifier.startsWith(".")
      ? resolve(dirname(from), specifier)
      : specifier.startsWith(UI_WEB_IMPORT)
        ? join(
            UI_WEB,
            specifier.includes("/hooks/") ? "" : "components",
            specifier.slice(UI_WEB_IMPORT.length).replace(/^components\//, ""),
          )
        : null;
  if (!base) return null;
  for (const extension of EXTENSIONS) {
    const path = base + extension;
    if (existsSync(path) && statSync(path).isFile()) return path;
  }
  return null;
};

const reachable = (entries: string[]) => {
  const seen = new Set<string>();
  const stack = [...entries];
  while (stack.length > 0) {
    const file = stack.pop();
    if (!file || seen.has(file)) continue;
    seen.add(file);
    for (const match of read(file).matchAll(IMPORT)) {
      const path = match[1] && resolveImport(file, match[1]);
      if (path) stack.push(path);
    }
  }
  return seen;
};

/** The directive may follow comments at the top of the file. */
const isClient = (file: string) =>
  /^(?:\s*(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/))*\s*["']use client["']/.test(
    read(file),
  );

/** Client modules plus everything they import: they all run in the browser. */
const clientFiles = (entries: string[]) =>
  reachable([...reachable(entries)].filter(isClient));

interface Usage {
  readonly file: string;
  readonly namespace: string;
}

const namespacesOf = (file: string): Usage[] => {
  const source = read(file);
  const rel = relative(SRC, file);
  const usages: Usage[] = [];
  for (const match of source.matchAll(USE_TRANSLATION)) {
    if (!match[1]) {
      usages.push({ file: rel, namespace: "(all: bare useTranslation())" });
      continue;
    }
    for (const ns of match[1].matchAll(/["']([^"']+)["']/g)) {
      if (ns[1]) usages.push({ file: rel, namespace: ns[1] });
    }
  }
  for (const match of source.matchAll(NAMESPACE)) {
    if (match[1]) usages.push({ file: rel, namespace: match[1] });
  }
  return usages;
};

/**
 * Server files are not checked: most of their keys are translated on the
 * server. Keys a server file passes to a client `t` (menu titles) go through
 * `isKey(..., "common")`, so they must be `common` keys anyway.
 */
const missing = (entries: string[], allowed: readonly string[]) =>
  [...clientFiles(entries)]
    .flatMap(namespacesOf)
    .filter(({ namespace }) => !allowed.includes(namespace))
    .map(({ file, namespace }) => `${file}: ${namespace}`);

describe("client translation namespaces", () => {
  it("covers every namespace the root layout's client tree uses", () => {
    expect(missing(ROOT_ENTRIES, clientNamespaces.root)).toEqual([]);
  });

  it.each(Object.entries(GROUPS) as [RouteGroup, string][])(
    "covers every namespace the %s group's client tree uses",
    (group, dir) => {
      const entries = sourceFiles(join(LOCALE, dir));
      const allowed = [...clientNamespaces.root, ...clientNamespaces[group]];

      expect(missing(entries, allowed)).toEqual([]);
    },
  );

  it.each(Object.entries(GROUPS) as [RouteGroup, string][])(
    "sends the %s group's namespaces from its layout",
    (group, dir) => {
      expect(read(join(LOCALE, dir, "layout.tsx"))).toContain(
        `<RouteNamespaces group="${group}">`,
      );
    },
  );

  it("resolves every namespaced key the client trees use", () => {
    const files = new Set([
      ...clientFiles(ROOT_ENTRIES),
      ...Object.values(GROUPS).flatMap((dir) => [
        ...clientFiles(sourceFiles(join(LOCALE, dir))),
      ]),
    ]);
    const unresolved = [...files].flatMap((file) =>
      [...read(file).matchAll(NAMESPACE)]
        .filter(([, ns, key, end]) => {
          // A template literal's key is only known at runtime.
          if (end === "${") return false;
          const bundle: unknown = JSON.parse(
            read(join(TRANSLATIONS, `${ns}.json`)),
          );
          const value = (key ?? "")
            .split(".")
            .reduce<unknown>(
              (node, part) =>
                node && typeof node === "object"
                  ? (node as Record<string, unknown>)[part]
                  : undefined,
              bundle,
            );
          return typeof value !== "string" && !hasPlural(bundle, key ?? "");
        })
        .map(([literal]) => `${relative(SRC, file)}: ${literal}`),
    );

    expect(unresolved).toEqual([]);
  });
});

/** i18next plural keys live as `key_one`, `key_other`, ... */
const hasPlural = (bundle: unknown, key: string) => {
  const parts = key.split(".");
  const last = parts.pop() ?? "";
  const parent = parts.reduce<unknown>(
    (node, part) =>
      node && typeof node === "object"
        ? (node as Record<string, unknown>)[part]
        : undefined,
    bundle,
  );
  return Boolean(
    parent &&
    typeof parent === "object" &&
    Object.keys(parent).some((name) => name.startsWith(`${last}_`)),
  );
};
