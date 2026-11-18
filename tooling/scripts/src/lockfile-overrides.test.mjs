import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  compareVersions,
  findOverrideProblems,
  parseVersion,
} from "./lockfile-overrides.mjs";

const workspace = (overrides) =>
  `packages:\n  - apps/*\n\noverrides:\n${overrides}\n\nallowBuilds:\n  esbuild: true\n`;

const lock = (entries) =>
  `lockfileVersion: '9.0'\n\noverrides:\n  esbuild: 0.28.1\n  '@scope/pkg@>=2.0.0 <2.1.6': 2.1.6\n\npackages:\n\n${entries}\n`;

void describe("lockfile override check", () => {
  void it("passes when every copy is outside the overridden range", () => {
    const problems = findOverrideProblems(
      workspace('  "@scope/pkg@>=2.0.0 <2.1.6": 2.1.6\n  esbuild: 0.28.1'),
      lock(
        "  '@scope/pkg@2.1.6':\n    resolution: {}\n\n  '@scope/pkg@1.9.0':\n    resolution: {}\n\n  esbuild@0.28.1:\n    resolution: {}",
      ),
    );
    assert.deepEqual(problems, []);
  });

  void it("flags a vulnerable copy, including a peer-suffixed snapshot", () => {
    const problems = findOverrideProblems(
      workspace('  "@scope/pkg@>=2.0.0 <2.1.6": 2.1.6'),
      lock("  '@scope/pkg@2.1.0(hono@4.13.16)':\n    dependencies: {}"),
    );
    assert.deepEqual(problems, [
      "@scope/pkg@2.1.0: inside overridden range >=2.0.0 <2.1.6",
    ]);
  });

  void it("reads unquoted, single- and double-quoted lockfile keys", () => {
    const problems = findOverrideProblems(
      workspace("  pkg: 2.0.0"),
      lock(
        `  pkg@2.0.0:\n    resolution: {}\n\n  'pkg@1.0.0':\n    resolution: {}\n\n  "pkg@1.5.0(peer@1.0.0)":\n    resolution: {}`,
      ),
    );
    assert.deepEqual(problems, [
      "pkg@1.0.0: bare override pins 2.0.0",
      "pkg@1.5.0: bare override pins 2.0.0",
    ]);
  });

  void it("treats prereleases inside the range as vulnerable", () => {
    const problems = findOverrideProblems(
      workspace('  "pkg@>=2.0.0 <2.1.6": 2.1.6'),
      lock(
        "  pkg@2.1.6-rc.1:\n    resolution: {}\n\n  pkg@2.1.6:\n    resolution: {}",
      ),
    );
    assert.deepEqual(problems, [
      "pkg@2.1.6-rc.1: inside overridden range >=2.0.0 <2.1.6",
    ]);
  });

  void it("enforces bare overrides on every copy", () => {
    const problems = findOverrideProblems(
      workspace("  esbuild: 0.28.1"),
      lock(
        "  esbuild@0.28.1:\n    resolution: {}\n\n  esbuild@0.25.0:\n    resolution: {}",
      ),
    );
    assert.deepEqual(problems, ["esbuild@0.25.0: bare override pins 0.28.1"]);
  });

  void it("fails closed on selectors, targets and versions it cannot read", () => {
    const problems = findOverrideProblems(
      workspace(
        '  "pkg@^2.0.0": 2.1.6\n  "other@>=1.0.0 <1.2.0": ^1.2.0\n  linked: 1.0.0',
      ),
      lock("  linked@file:../linked:\n    resolution: {}"),
    );
    assert.deepEqual(problems, [
      'override "pkg@^2.0.0": 2.1.6: unsupported selector (use ">=A <B")',
      'override "other@>=1.0.0 <1.2.0": ^1.2.0: target is not an exact version',
      "linked@file: locked version is not SemVer",
    ]);
  });

  void it("orders versions by SemVer precedence", () => {
    const order = [
      "1.0.0-alpha",
      "1.0.0-alpha.1",
      "1.0.0-alpha.beta",
      "1.0.0-beta.2",
      "1.0.0-beta.11",
      "1.0.0-rc.1",
      "1.0.0",
      "1.0.1",
    ].map(parseVersion);
    for (let i = 1; i < order.length; i += 1) {
      assert.ok(compareVersions(order[i - 1], order[i]) < 0, `step ${i}`);
    }
  });
});
