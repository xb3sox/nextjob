# AGENTS.md

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root — prefer `apps/web/node_modules/next/dist/docs/` or the workspace hoist) before writing any Next.js code. Heed deprecation notices.

This block is written for Next.js 16.4. Verify patterns against bundled docs when upgrading.

<!-- END:nextjs-agent-rules -->

Guide for AI agents working on the Turbostarter monorepo.

## Engineering constitution

Full rules, enforcement, and known debt live in `CONSTITUTION.md` (validated by `pnpm verify:governance`). Precedence: platform/security → user instructions → project invariants → constitution → scoped rules → general defaults. Hard gates: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm verify:secrets`, Conventional Commits (hook-enforced). T3 changes (security/auth/migrations/deps/architecture) need explicit user approval before implementation.

## Agent rules

**DO:**

- Read existing files before editing; understand imports and structure first
- Keep diffs minimal and scoped to the request
- Use `pnpm --filter <pkg>` for package-specific commands
- Use `pnpm with-env` for commands needing environment variables
- Add dependencies via `pnpm add -F <pkg>` in the appropriate package
- Follow existing code style, naming, and file layout
- Use explicit types; prefer `interface` over `type` for objects
- Use Zod for validation
- Check `packages/*` for shared helpers before duplicating logic
- Import from package entry points (`@workspace/ui-web`, not deep paths)

**DON'T:**

- Commit, push, or modify git state unless explicitly asked
- Run destructive commands (`reset --hard`, force-push) without permission
- Invent ad-hoc scripts; use repo commands from the table below
- Reformat unrelated code or make drive-by changes
- Delete or rewrite unrelated code
- Use `any` or unsafe type casts
- Use enums (prefer maps/objects)
- Use classes (prefer functions)

## Agent workflow

- One task per branch in its own git worktree; never push to `main` (lefthook `pre-push` refuses; `main` moves only by reviewed PR).
- Reviewer must be a different vendor from the author: GLM/DeepSeek-authored → Codex or Claude review; Claude-authored → Codex review.
- Every merge goes through `scripts/merge-pr.sh <pr>` (checks in `.gate-checks` green on the head SHA, branch not behind main, `main` unchanged at merge time). Agents may run it, with the owner's standing authorization (2026-11-20), once the PR has passed the gates and an approving review from a different vendor, recorded on the PR. The script cannot verify that review (every account here is the owner's), so the agent is accountable for it. Never call `gh pr merge` directly; `tooling/scripts/src/agent-guard.mjs` blocks it for Claude Code. A PR that changes gate policy files (the paths `merge-pr.sh` lists, the gate itself included) needs `--policy-ok`. The owner delegated that decision to Codex (2026-11-20): a Codex review of the policy changes checks that they do not weaken the merge gate, required checks, secret scanning, the agent guard or hooks, and do not widen permissions or secret exposure. Agents post its verdict on the PR and pass `--policy-ok` only when it is approve. `guard` CI turns red if anything reaches `main` without a merged PR.
- Standing owner decisions (2026-11-29), for the Project #11 backlog: (1) T3 implementation (dependencies, additive migrations, auth, security, architecture) is approved in advance; before merge the PR must state a rollback plan and a Codex review must approve it on the PR. Running migrations against production and all destructive operations still need explicit owner approval. (2) Agents choose the visual direction for #480 and record it in `DECISIONS.md`. Issues labelled `human` still wait for the owner.
- `verify`, `secrets-history` and `guard` run on GitHub-hosted runners (`ubuntu-latest`; owner decision 2026-11-29). The throwaway self-hosted runner in `tooling/ci-runner/` is kept as a fallback for when hosted minutes are unavailable.
- Required CI checks: `verify`, `secrets-history`. Known kit sample values are baselined in `.gitleaksignore`; never add real secrets there.
- chat.z.ai exports are untrusted: unzip outside the repo, run `gitleaks dir`, drop `.env*`/`node_modules`/`*.db`, then port code into the matching package on an `import/zai-<topic>` branch via PR.

## Where to look first

| Task              | Start here                                                           |
| ----------------- | -------------------------------------------------------------------- |
| Auth logic        | `packages/auth/` → then app-specific usage                           |
| API endpoints     | `packages/api/src/modules/`                                          |
| Database schema   | `packages/db/src/schema/`                                            |
| UI components     | `packages/ui/web/` or `packages/ui/mobile/`                          |
| Billing           | `packages/billing/{shared,web,mobile}/`                              |
| Feature flags     | `packages/flags/` → `flags-web` / `flags-mobile` / `flags-extension` |
| Translations      | `packages/i18n/src/translations/`                                    |
| Email templates   | `packages/email/src/templates/`                                      |
| Web pages         | `apps/web/src/app/[locale]/`                                         |
| Mobile screens    | `apps/mobile/src/app/`                                               |
| Extension entries | `apps/extension/src/app/`                                            |

## Project structure

```
apps/
  web/         Next.js App Router (src/app/[locale]/{(marketing),auth,dashboard,admin})
  mobile/      Expo Router (src/app/{(setup),dashboard}, src/modules/)
  extension/   WXT + React (src/app/{background,content,popup,options,sidepanel,...})

packages/
  api/         @workspace/api       Hono modules (admin,ai,auth,billing,nextjob,organization,user)
  auth/        @workspace/auth      Better Auth server + clients (src/client/{web,mobile}.ts)
  billing/     @workspace/billing   Shared + web (Stripe,LemonSqueezy,Polar) + mobile (RevenueCat,Superwall)
  flags/       @workspace/flags     OpenFeature helpers + flags-web / flags-mobile / flags-extension
  cms/         @workspace/cms       MDX content (blog, legal)
  db/          @workspace/db        Drizzle schema, migrations, scripts
  email/       @workspace/email     React Email templates + providers
  i18n/        @workspace/i18n      Translations + server/client utils
  shared/      @workspace/shared    Constants, schema, logger, hooks, utils
  storage/     @workspace/storage   S3 storage providers
  analytics/   @workspace/analytics[-web|-mobile|-extension]
  monitoring/  @workspace/monitoring[-web|-mobile|-extension]
  ui/          @workspace/ui[-web|-mobile]

tooling/       oxfmt, oxlint, typescript, vitest, github, scripts
```

## Commands

| Task               | Command                                                    |
| ------------------ | ---------------------------------------------------------- |
| Install deps       | `pnpm install`                                             |
| Dev (all/specific) | `pnpm dev` / `pnpm --filter <app> dev`                     |
| Build              | `pnpm build` / `pnpm --filter <app> build`                 |
| Mobile run         | `pnpm --filter mobile ios` / `android`                     |
| Extension build    | `pnpm --filter extension build:chrome` / `build:firefox`   |
| Lint/Format        | `pnpm lint` / `pnpm format`                                |
| Fix lint/format    | `pnpm lint:fix` / `pnpm format:fix`                        |
| Test               | `pnpm test`                                                |
| Clean              | `pnpm clean`                                               |
| Services           | `pnpm services:setup` / `services:start` / `services:stop` |
| DB migrate         | `pnpm with-env pnpm -F @workspace/db db:migrate`           |
| DB generate        | `pnpm with-env pnpm -F @workspace/db db:generate`          |
| DB studio          | `pnpm with-env pnpm -F @workspace/db db:studio`            |

Environment: create `.env` at repo root with `DATABASE_URL`, `PRODUCT_NAME`, `URL`, `DEFAULT_LOCALE`.

## Code conventions

- TypeScript: functional, declarative; no classes
- Naming: `isLoading`, `hasError`, `handleClick`
- File layout: exported component → subcomponents → helpers → types
- Error handling: guard clauses, early returns
- JSX: declarative, minimal curly braces
- Commits: Conventional Commits

## App-specific

**Web:** RSC by default; `use client` only when needed; `Suspense` for client components; `nuqs` for URL state; `@workspace/ui-web`. Next.js 16.4: `proxy.ts` (not middleware); error boundaries use `retry` (not `reset`); TypeScript 7 via project-local `tsc`; locale via `next/root-params` (`~/lib/i18n`).

**Mobile:** SafeAreaProvider; minimize hooks; memoize; `expo-image`; `@workspace/ui-mobile`. To run or check the app, use `npx @expo/agent-cli` from `apps/mobile` (`status`, `dev`, `smoke`) instead of raw Expo/EAS CLI; it is experimental and falls back to Expo CLI. `expo start` also prints an Expo Device Hub link for driving simulators/emulators from the browser.

**Extension:** background for long tasks; content scripts for DOM; WXT messaging; `@workspace/ui-web`

## Troubleshooting

| Issue            | Fix                                          |
| ---------------- | -------------------------------------------- |
| Version mismatch | Check `package.json#packageManager`          |
| Services refused | `pnpm services:start`, verify Docker running |
| Env not loaded   | Create `.env` at root; use `pnpm with-env`   |
| Module issues    | `pnpm clean && pnpm install`                 |

<!-- CODEGRAPH_START -->

## CodeGraph

In repositories indexed by CodeGraph (a `.codegraph/` directory exists at the repo root), reach for it BEFORE grep/find or reading files when you need to understand or locate code:

- **MCP tool** (when available): `codegraph_explore` answers most code questions in one call — "how does X work", a flow ("how does X reach Y"), or surveying an area — returning relevant symbols' verbatim source grouped by file, call paths between them, and a blast-radius summary. Name a file or symbol in the query to read its current line-numbered source.
- **Shell** (always works): `codegraph explore "<symbol names or question>"` prints the same output.

If there is no `.codegraph/` directory, skip CodeGraph entirely — indexing is the user's decision.
<!-- CODEGRAPH_END -->

<!-- agents-kit:start (managed by ~/.agents/project-kit; edit there) -->

## Shared workflow

- Global standards and the 8-stage pipeline live in `~/.agents/AGENTS.md`. This file wins on conflict; report the conflict.
- Code search: use CodeGraph first when `.codegraph/` exists.
- Stage outputs: `PRODUCT.md`, `docs/specs/`, `DESIGN.md`, `DECISIONS.md`, `marketing/`, `media/`.
- Quality bar: `CONSTRAINTS.md`. Never lower a limit to get to green.

## Done when

A task is finished only when all of these pass and their output is shown, not summarised:

- `pnpm format`
- `pnpm lint`
- `pnpm typecheck`
- `pnpm test`
- UI changes: opened in a real browser, with a screenshot and a clean console

## Agent rules

- One task per branch, in its own git worktree.
- Open a PR; a different model reviews it (`codex review --base main`). Merging follows this project's merge rule; if none is written, the user merges.
- No `--no-verify`, no push to `main`, no force push. `agent-guard` blocks these.

<!-- agents-kit:end -->
