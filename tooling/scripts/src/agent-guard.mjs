// Claude Code PreToolUse hook: blocks agent commands that bypass the merge gate.
// GitHub Free private repos can't enforce this server-side, so agents are stopped here.
// Exit 2 = block and show the reason to the agent.
import { readFileSync } from "node:fs";

const input = JSON.parse(readFileSync(0, "utf8") || "{}");
const command = String(input?.tool_input?.command ?? "");

const rules = [
  [/--no-verify\b/, "skipping git hooks"],
  [/\bALLOW_MAIN_(PUSH|COMMIT)=/, "hook bypass variable"],
  // `git` options may sit before the subcommand (`git -c x=y push ...`).
  [
    /\bgit\b[^\n;&|]*?\spush\b[^\n]*\b(main|HEAD:main|refs\/heads\/main)\b/,
    "pushing to main",
  ],
  [/\bgit\b[^\n;&|]*?\spush\b[^\n]*(\s-f\b|--force|\s\+\S)/, "force push"],
  // Hooks can be switched off per command (`git -c core.hooksPath=...`) or
  // through the environment, not only with `git config`.
  [/core\.hookspath/i, "changing hooks path"],
  [/\bGIT_CONFIG_(PARAMETERS|COUNT|KEY_\d+)=/, "git config via environment"],
  [
    /\bgh\s+pr\s+merge\b/,
    "merging PRs (only the owner merges, via scripts/merge-pr.sh)",
  ],
  // Running it is blocked; reading or syntax-checking it is not.
  [
    /(^|[;&|]\s*|\b(?:bash|sh)\s+)(\.\/)?scripts\/merge-pr\.sh\b/,
    "merging PRs (owner only)",
  ],
  [/\blefthook\s+uninstall\b/, "removing git hooks"],
];

const hit = rules.find(([pattern]) => pattern.test(command));
if (hit) {
  console.error(
    `BLOCKED by agent-guard: ${hit[1]}. Push a branch and open a PR; the owner merges.`,
  );
  process.exit(2);
}
