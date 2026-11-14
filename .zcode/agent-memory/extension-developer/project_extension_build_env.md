---
name: extension-build-env
description: How to typecheck/build/lint the extension locally on this machine —
  build needs inline VITE_ env vars; oxlint has strict react/promise rules that
  shape async-effect code
metadata:
  node_type: memory
  type: project
  originSessionId: sess_subagent_agent_2e09b8a3-3452-4b7c-a794-bb99a630d4c9
---

Extension verification commands on this machine (win32):

- Typecheck: `pnpm --filter extension exec tsc --noEmit` (no typecheck script exists in apps/extension/package.json). Delete `apps/extension/.cache/tsbuildinfo.json` first when stale errors appear. As of 2026-11-14 the old pre-existing `Cannot find name 'chrome'` errors are gone (apps/extension/tsconfig.json now declares `"types": ["node", "chrome"]` — uncommitted parallel work).
- Build: `pnpm --filter extension build:chrome` fails with envin validation errors (`VITE_PRODUCT_NAME`/`VITE_SITE_URL` undefined) even though `apps/extension/.env.local` has the keys — dotenv-cli cascade does not reach the jiti-loaded env.config path.
- Working build: `cd apps/extension && VITE_PRODUCT_NAME="NextJob" VITE_SITE_URL="http://localhost:3000" pnpm exec wxt build -b chrome` (inline vars work; WXT's dotenv-expand feeds jiti-backed import.meta.env from process.env). Takes ~10s; output in `build/chrome-mv3/`.
- Lint/format: `pnpm exec oxlint apps/extension/src` and `pnpm exec oxfmt src` / `oxfmt --check src` (from apps/extension) — scoping avoids touching other packages' files.

**Why:** Env validation runs inside wxt.config.ts manifest() before any of my code compiles, so a red env error does not mean the code is broken.
**How to apply:** Use these commands for every extension verification round; don't "fix" env.config or wxt.config for this.

Lint gotchas that shape extension code (cost 3 fix iterations on 2026-11-14):

- `react(set-state-in-effect)` flags ANY function called synchronously inside useEffect that contains setState — even when setState follows an `await` (the rule is not await-aware). The accepted repo pattern (see sidepanel-workspace.tsx) is: async function RETURNS data, effect consumes it via `.then(...)` and calls setState inside the .then callback, with a `cancelled` flag cleanup.
- `promise(always-return)` requires every `.then` callback to end with an explicit `return <value>` (returning `null` is the repo convention), never a bare `return;`.
- `turbo(no-undeclared-env-vars)` flags `import.meta.env.PROD`/`DEV` — Vite built-ins derived from the command, not env vars. Handle with `// eslint-disable-next-line turbo/no-undeclared-env-vars` plus a justification comment rather than adding fake vars to turbo.json env lists.

Related: [[extension-parallel-work]]
