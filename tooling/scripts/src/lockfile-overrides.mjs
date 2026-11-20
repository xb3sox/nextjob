/**
 * Checks that the `overrides` in pnpm-workspace.yaml actually took effect in
 * pnpm-lock.yaml. pnpm can skip an override for a copy it auto-installs as a
 * peer, which leaves a vulnerable version locked while the override suggests
 * otherwise (#328).
 *
 * Fails closed: an override selector, override target or locked version this
 * module cannot interpret is reported as a problem, never skipped.
 *
 * Supported override forms:
 * - bare `name: X.Y.Z` — every locked copy of `name` must be exactly X.Y.Z;
 * - scoped `name@>=A <B: X.Y.Z` — no locked copy may fall in [A, B).
 *   Prereleases count as inside the range when they sort inside it, which is
 *   stricter than SemVer range matching on purpose.
 */

const VERSION =
  /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
const SCOPED_SELECTOR = /^>=(\S+) <(\S+)$/;

/** @returns {{ core: number[], pre: string[] } | null} */
export const parseVersion = (text) => {
  const match = VERSION.exec(text);
  if (!match) return null;
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    pre: match[4] ? match[4].split(".") : [],
  };
};

const compareIdentifiers = (left, right) => {
  const leftNumeric = /^\d+$/.test(left);
  const rightNumeric = /^\d+$/.test(right);
  if (leftNumeric && rightNumeric) return Number(left) - Number(right);
  if (leftNumeric) return -1;
  if (rightNumeric) return 1;
  return left < right ? -1 : left > right ? 1 : 0;
};

/** SemVer 2.0 precedence (build metadata ignored). */
export const compareVersions = (left, right) => {
  for (let i = 0; i < 3; i += 1) {
    if (left.core[i] !== right.core[i]) return left.core[i] - right.core[i];
  }
  if (left.pre.length === 0 || right.pre.length === 0) {
    // A release sorts after any of its prereleases.
    return right.pre.length - left.pre.length;
  }
  const length = Math.max(left.pre.length, right.pre.length);
  for (let i = 0; i < length; i += 1) {
    if (left.pre[i] === undefined) return -1;
    if (right.pre[i] === undefined) return 1;
    const order = compareIdentifiers(left.pre[i], right.pre[i]);
    if (order !== 0) return order;
  }
  return 0;
};

const unquote = (text) => text.trim().replace(/^(['"])(.*)\1$/, "$2");

/** Splits `name@selector` (scoped names start with `@`). */
const splitKey = (key) => {
  const at = key.indexOf("@", key.startsWith("@") ? 1 : 0);
  return at === -1
    ? { name: key, selector: null }
    : { name: key.slice(0, at), selector: key.slice(at + 1) };
};

/** The entries of the top-level `overrides:` block. */
export const readOverrides = (workspaceYaml) => {
  const overrides = [];
  let inBlock = false;
  for (const line of workspaceYaml.split(/\r?\n/)) {
    if (/^overrides:\s*$/.test(line)) {
      inBlock = true;
      continue;
    }
    if (!inBlock) continue;
    if (/^\S/.test(line)) break;
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const separator = trimmed.match(/^((['"]).*?\2|[^:]+):\s*(.*)$/);
    if (!separator) {
      overrides.push({ raw: trimmed, name: null, selector: null, target: "" });
      continue;
    }
    const { name, selector } = splitKey(unquote(separator[1]));
    overrides.push({
      raw: trimmed,
      name,
      selector,
      target: unquote(separator[3]),
    });
  }
  return overrides;
};

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/**
 * Every version of `name` in the lockfile's packages and snapshots: the
 * two-space-indented `name@<version>` keys, with or without peer suffixes.
 * Keys whose version part starts with a range operator are the lockfile's
 * own `overrides:` echo and are not packages.
 */
export const lockedVersions = (lockfile, name) => {
  // Keys may be unquoted, 'single' or "double" quoted (all valid YAML).
  const key = new RegExp(`^  ['"]?${escapeRegExp(name)}@([^'"(:\\s]+)`, "gm");
  /** @type {Set<string>} */
  const versions = new Set();
  for (const match of lockfile.matchAll(key)) {
    const version = match[1];
    if (!version || /^[<>=^~*]/.test(version)) continue;
    versions.add(version);
  }
  return [...versions];
};

/** Problems found; empty when every override took effect. */
export const findOverrideProblems = (workspaceYaml, lockfile) => {
  const problems = [];
  for (const override of readOverrides(workspaceYaml)) {
    const { name, selector } = override;
    if (!name) {
      problems.push(`unreadable override line: ${override.raw}`);
      continue;
    }
    if (!parseVersion(override.target)) {
      problems.push(`override ${override.raw}: target is not an exact version`);
      continue;
    }
    let low = null;
    let high = null;
    if (selector !== null) {
      const range = SCOPED_SELECTOR.exec(selector);
      low = range && parseVersion(range[1]);
      high = range && parseVersion(range[2]);
      if (!low || !high) {
        problems.push(
          `override ${override.raw}: unsupported selector (use ">=A <B")`,
        );
        continue;
      }
    }
    for (const version of lockedVersions(lockfile, name)) {
      const parsed = parseVersion(version);
      if (!parsed) {
        problems.push(`${name}@${version}: locked version is not SemVer`);
        continue;
      }
      if (selector === null) {
        if (version !== override.target) {
          problems.push(
            `${name}@${version}: bare override pins ${override.target}`,
          );
        }
        continue;
      }
      if (
        compareVersions(parsed, low) >= 0 &&
        compareVersions(parsed, high) < 0
      ) {
        problems.push(
          `${name}@${version}: inside overridden range ${selector}`,
        );
      }
    }
  }
  return problems;
};
