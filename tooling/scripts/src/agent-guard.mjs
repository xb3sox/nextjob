// Claude Code PreToolUse hook: blocks agent commands that bypass the merge gate.
// GitHub Free private repos can't enforce this server-side, so agents are stopped here.
// Exit 2 = block and show the reason to the agent.
import { readFileSync } from "node:fs";

const input = JSON.parse(readFileSync(0, "utf8") || "{}");
const command = String(input?.tool_input?.command ?? "");

const rules = [
  [/--no-verify\b/, "skipping git hooks"],
  [/\bALLOW_MAIN_(PUSH|COMMIT)=/, "hook bypass variable"],
  [
    /\bgit\s+push\b[^\n]*\b(main|HEAD:main|refs\/heads\/main)\b/,
    "pushing to main",
  ],
  [/\bgit\s+push\b[^\n]*(\s-f\b|--force)/, "force push"],
  [
    /\bgh\s+pr\s+merge\b/,
    "merging PRs (only the owner merges, via scripts/merge-pr.sh)",
  ],
  // Running it is blocked; reading or syntax-checking it is not.
  [
    /(^|[;&|]\s*|\b(?:bash|sh)\s+)(\.\/)?scripts\/merge-pr\.sh\b/,
    "merging PRs (owner only)",
  ],
  [/\bgit\s+config\b[^\n]*core\.hooksPath/, "changing hooks path"],
  [/\blefthook\s+uninstall\b/, "removing git hooks"],
];

const hit = rules.find(([pattern]) => pattern.test(command));
if (hit) {
  console.error(
    `BLOCKED by agent-guard: ${hit[1]}. Push a branch and open a PR; the owner merges.`,
  );
  process.exit(2);
}
