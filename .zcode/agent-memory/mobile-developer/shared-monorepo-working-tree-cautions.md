---
name: shared-monorepo-working-tree-cautions
description: Working rules for the nextjob shared working tree — no repo-wide
  git stash, pnpm exec implicit-install pitfall, direct .bin fallback
metadata:
  node_type: memory
  type: feedback
  originSessionId: sess_subagent_agent_1bfc43c7-78e9-4a05-a484-c5ad274b7ff1
---

Never run repo-wide `git stash` in the nextjob working tree, and do not rely on `pnpm exec`/`pnpm -F <pkg> test` when node_modules state changed.

**Why:** On 2026-11-14 multiple agents work in the same tree in parallel (packages/api, apps/extension, apps/web were all dirty). A repo-wide stash briefly stashed their in-flight work, and the `stash pop` hit a git index.lock from a concurrent process — recovered, but it was avoidable risk. Separately, after `pnpm remove` changed node_modules, `pnpm exec` triggered an implicit `pnpm install` whose `apps/extension` postinstall (`wxt prepare` → envin "Invalid environment variables") failed and swallowed the actual command output.

**How to apply:**
- To check "is this error pre-existing", use `git diff`/`git log` or target a single file copy instead of stashing the whole tree; if a stash is unavoidable, scope it (`git stash push -- <path>`), and never run two git commands concurrently.
- When `pnpm exec` fails on unrelated postinstall scripts, invoke the tool binary directly: `./node_modules/.bin/oxlint <paths>`, `cd <pkg> && ../../node_modules/.bin/vitest run`.
- Verification stack that worked for mobile tasks: `pnpm -F mobile exec tsc --noEmit` (delete `apps/mobile/.cache/tsbuildinfo.json` first if stale), direct oxlint with explicit changed paths, per-package vitest.
