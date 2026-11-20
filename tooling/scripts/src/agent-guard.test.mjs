// Self-check: node tooling/scripts/src/agent-guard.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const guard = fileURLToPath(new URL("./agent-guard.mjs", import.meta.url));
const run = (command) =>
  spawnSync("node", [guard], {
    input: JSON.stringify({ tool_input: { command } }),
  }).status;

const blocked = [
  "git push origin main",
  "git commit --no-verify -m x",
  "gh pr merge 317",
  "git push --force origin feat",
  "ALLOW_MAIN_PUSH=1 git push",
  "git -c core.hooksPath=/dev/null push origin HEAD:main",
  "git -c core.hooksPath=/dev/null push origin feat",
  "git -C . push origin main",
  "git config core.hooksPath x",
  "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hookspath git push",
  "git push origin +feat",
  "gh api --method PUT repos/o/r/pulls/317/merge",
  "gh api -X POST repos/o/r/merges -f base=main -f head=feat",
];
const allowed = [
  "git push -u origin chore/factory-hardening",
  "git push origin feat/maintenance",
  "gh pr create",
  "git status",
  "bash -n scripts/merge-pr.sh",
  "bash scripts/merge-pr.sh 1",
  "./scripts/merge-pr.sh 1",
  "gh api repos/o/r/pulls/317 --jq .mergeable",
  "gh pr view 317 --json mergeable",
  "git -C . push -u origin fix/maintenance",
  "git log --oneline main",
  "git status && git push origin feat/x",
];

for (const command of blocked) assert.equal(run(command), 2, command);
for (const command of allowed) assert.equal(run(command), 0, command);
console.log(
  `agent-guard ok: ${blocked.length} blocked, ${allowed.length} allowed`,
);
