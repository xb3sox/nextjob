// Governance drift detector (constitution rule: instructions must match
// reality). Verifies that the constitution, its referenced files, and the
// enforcement wiring all exist and agree. Zero dependencies.
//   node tooling/scripts/src/governance.mjs
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, "../../..");

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
}

function readRepo(relPath) {
  const abs = join(repoRoot, relPath);
  return existsSync(abs) ? readFileSync(abs, "utf8") : null;
}

// 1. Required instruction + enforcement files exist.
const REQUIRED_FILES = [
  "CONSTITUTION.md",
  "AGENTS.md",
  "CLAUDE.md",
  ".github/PULL_REQUEST_TEMPLATE.md",
  ".github/workflows/tests.yml",
  "lefthook.yml",
  "tooling/scripts/src/secrets.mjs",
  "tooling/scripts/src/commit-msg.mjs",
  "tooling/scripts/src/governance.mjs",
  "tooling/scripts/secrets-allowlist.json",
];
for (const file of REQUIRED_FILES) {
  check(`file exists: ${file}`, existsSync(join(repoRoot, file)));
}

// 2. AGENTS.md routes to the constitution (no duplication).
const agents = readRepo("AGENTS.md") ?? "";
check("AGENTS.md references CONSTITUTION.md", /CONSTITUTION\.md/.test(agents));

// 3. Every repo path referenced in CONSTITUTION.md exists on disk.
const constitution = readRepo("CONSTITUTION.md") ?? "";
const PATH_PREFIXES = [
  "apps/",
  "packages/",
  "tooling/",
  ".github/",
  ".agents/",
  ".cursor/",
  "docs/",
  "turbo/",
];
// Root-level files (no slash) referenced by name also count — e.g.
// `TURBOSTARTER_INTEGRATION.md`. Only tracked doc/config extensions.
const ROOT_FILE_SUFFIX = /\.(md|json|ya?ml|ts)$/i;
const referenced = new Set();
for (const match of constitution.matchAll(/`([^`]+)`/g)) {
  const token = match[1];
  if (token.includes(" ") || token.includes("*")) continue;
  if (/^(https?:|pnpm|node|tsc|git|docker)/.test(token)) continue;
  if (PATH_PREFIXES.some((p) => token.startsWith(p))) {
    referenced.add(token);
  } else if (
    !token.includes("/") &&
    ROOT_FILE_SUFFIX.test(token) &&
    token !== "CONSTITUTION.md"
  ) {
    referenced.add(token);
  }
}
const missing = [...referenced].filter((p) => !existsSync(join(repoRoot, p)));
check(
  "constitution file references resolve",
  missing.length === 0,
  missing.length > 0
    ? `missing: ${missing.join(", ")}`
    : `(${referenced.size} paths checked)`,
);

// 3b. Secrets allowlist entries point at real files and carry a review date.
const allowlistRaw = readRepo("tooling/scripts/secrets-allowlist.json");
if (allowlistRaw === null) {
  check("secrets allowlist readable", false, "file missing");
} else {
  try {
    const allowlist = JSON.parse(allowlistRaw);
    const entries = Array.isArray(allowlist.files) ? allowlist.files : [];
    const stale = entries
      .filter((e) => !existsSync(join(repoRoot, e.path ?? "\0")))
      .map((e) => e.path);
    const noDate = entries.filter((e) => !e.added).map((e) => e.path);
    const expired = entries
      .filter((e) => e.until && new Date(e.until) < new Date())
      .map((e) => e.path);
    check(
      "secrets allowlist: paths exist",
      stale.length === 0,
      stale.length > 0
        ? `stale entries: ${stale.join(", ")}`
        : `(${entries.length} entries)`,
    );
    check(
      "secrets allowlist: entries dated",
      noDate.length === 0,
      noDate.length > 0 ? `undated: ${noDate.join(", ")}` : "",
    );
    check(
      "secrets allowlist: no expired review dates",
      expired.length === 0,
      expired.length > 0
        ? `expired (secrets.mjs no longer honors them): ${expired.join(", ")}`
        : "",
    );
  } catch {
    check("secrets allowlist readable", false, "invalid JSON");
  }
}

// 4. Enforcement wiring present.
const lefthook = readRepo("lefthook.yml") ?? "";
check(
  "lefthook: commit-msg hook wired",
  /commit-msg:/.test(lefthook) && /commit-msg\.mjs/.test(lefthook),
);
check(
  "lefthook: secrets scan wired",
  /secrets\.mjs/.test(lefthook) && /pre-commit:/.test(lefthook),
);

const pkgRaw = readRepo("package.json") ?? "{}";
let pkgScripts = {};
try {
  pkgScripts = JSON.parse(pkgRaw).scripts ?? {};
} catch {
  // Malformed package.json would break everything else; report it.
}
for (const script of ["typecheck", "verify:secrets", "verify:governance"]) {
  check(
    `package.json script: ${script}`,
    Object.prototype.hasOwnProperty.call(pkgScripts, script),
  );
}

const tests = readRepo(".github/workflows/tests.yml") ?? "";
check("CI: permissions hardened", /permissions:/.test(tests));
check("CI: typecheck step", /Typecheck/.test(tests));
check("CI: db migration check step", /db:check/.test(tests));
check("CI: secrets scan step", /verify:secrets/.test(tests));
check("CI: governance step", /verify:governance/.test(tests));

// Security overrides must take effect: pnpm skips an override for some
// auto-installed peers, which would leave a vulnerable copy in the lockfile
// while the override suggests otherwise. Every `name@>=low <high` override
// in pnpm-workspace.yaml is checked against every locked version of `name`.
const workspaceYaml = readRepo("pnpm-workspace.yaml") ?? "";
const lockfile = readRepo("pnpm-lock.yaml") ?? "";
const parseVersion = (version) =>
  version.split(/[.+-]/).slice(0, 3).map(Number);
const compareVersions = (left, right) => {
  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) return left[i] - right[i];
  }
  return 0;
};
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
const lockedVersions = (name) => {
  const entry = new RegExp(
    `^  '?${escapeRegExp(name)}@(\\d+\\.\\d+\\.\\d+)`,
    "gm",
  );
  return [...new Set([...lockfile.matchAll(entry)].map((match) => match[1]))];
};
const scopedOverride = /^\s+"?(@?[^@"\s]+)@>=([\d.]+) <([\d.]+)"?:/gm;
const stillVulnerable = [];
for (const [, name, low, high] of workspaceYaml.matchAll(scopedOverride)) {
  for (const version of lockedVersions(name)) {
    const parsed = parseVersion(version);
    if (
      compareVersions(parsed, parseVersion(low)) >= 0 &&
      compareVersions(parsed, parseVersion(high)) < 0
    ) {
      stillVulnerable.push(`${name}@${version} (override >=${low} <${high})`);
    }
  }
}
check(
  "lockfile: scoped security overrides took effect",
  stillVulnerable.length === 0,
  stillVulnerable.join(", "),
);

// Report.
const failed = results.filter((r) => !r.ok);
for (const r of results) {
  console.log(
    `${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? `  ${r.detail}` : ""}`,
  );
}
if (failed.length > 0) {
  console.error(
    `\ngovernance: ${failed.length} check(s) failed — instructions have drifted from reality.`,
  );
  process.exit(1);
}
console.log(`\ngovernance: all ${results.length} checks pass`);
