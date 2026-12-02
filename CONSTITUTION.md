# Engineering Constitution

Project-specific operating rules for AI agents and engineers on the NextJob monorepo (Turborepo: `apps/web`, `apps/mobile`, `apps/extension`, `packages/*`). Rules are absolute: **MUST** / **MUST NOT**. Each rule lists its automated enforcement and how verification is proven. This file is validated by `pnpm verify:governance` — if you move files it references, update it or CI fails.

Aligned with TurboStarter conventions: root `AGENTS.md` stays the short primary rules file (this document holds the full detail); scoped persona rules live in `.cursor/rules/`; agent personas in `.agents/agents/`.

## 1. Instruction precedence (conflict resolution)

When instructions conflict, higher wins. Never silently weaken security, user requirements, or existing functionality to resolve a conflict — escalate instead.

1. Platform & security requirements (CI, dependency constraints, secrets handling)
2. Explicit user requirements and approvals (this session's user instructions)
3. Existing project invariants and established architecture
4. This constitution
5. Scoped agent instructions (`.cursor/rules/`, `.agents/agents/`, nested `AGENTS.md`)
6. General agent defaults and preferences

## 2. Mandatory agent workflow

`DISCOVER → BASELINE → UNDERSTAND → PLAN → IMPLEMENT → TEST → REVIEW → VERIFY → DOCUMENT → DELIVER`

- **MUST** read existing files and search `packages/*` for reusable logic before writing code (router: see `AGENTS.md` §Where to look first).
- **MUST** record a baseline (test/lint/typecheck status) before risky changes and compare after; never attribute pre-existing failures to new changes.
- **MUST** keep diffs minimal, scoped, and behavior-preserving; refactors (Fowler) are incremental and separate from feature changes.
- **MUST** run `pnpm lint && pnpm typecheck && pnpm test` (or the affected subset) before declaring work done.

### Risk tiers

| Tier | Change type                                                                      | Required verification                                             |
| ---- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| T1   | Docs, comments, formatting, i18n strings                                         | lint + format                                                     |
| T2   | Feature code, UI, API routes, bug fixes                                          | T1 + typecheck + tests covering the change + code-reviewer agent  |
| T3   | Security, auth, DB migrations, dependency changes, architecture, destructive ops | T2 + explicit user approval BEFORE implementation + rollback plan |

Sensitive (T3) PRs (owner, 2026-12-02; replaces the 2026-11-29 standing approval): agents may implement T3 work from an `agent` issue, but the PR states a rollback plan, gets a cross-vendor review, is labelled `human` and is merged by the owner. Running migrations against production and all destructive operations still need explicit owner approval.

## 3. Code standards (Tan: deterministic engineering; Beck: TDD)

| MUST                                                                                    | MUST NOT                                                                                   | Enforcement                                                                                                 | Verification                     |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Explicit types; `interface` over `type`; functional style                               | `any`, enums, classes                                                                      | oxlint type-aware (`tooling/oxlint/src/base.ts`); `no-explicit-any` = **warn** until debt cleared (see §11) | `pnpm lint`                      |
| New logic in `packages/api` gets a Vitest test next to it (red → green where practical) | Untested changes to guarded logic (`packages/api/src/middleware.ts`, webhook verification) | CI test gate blocks breakage (convention: coverage of new logic is review-enforced)                         | `pnpm test` (349 tests baseline) |
| Existing formatting on save / pre-commit                                                | Hand-formatted code, unrelated reformatting                                                | lefthook `format` + `lint` (autofix, staged)                                                                | `pnpm format`                    |
| Conventional Commits: `type(scope)?: subject`                                           | Free-form subjects                                                                         | lefthook `commit-msg` → `tooling/scripts/src/commit-msg.mjs`                                                | hook exit code                   |

## 4. Architecture boundaries

| MUST                                                                           | MUST NOT                                           | Enforcement                                                  | Verification                |
| ------------------------------------------------------------------------------ | -------------------------------------------------- | ------------------------------------------------------------ | --------------------------- |
| Import packages via entry points (`@workspace/ui-web`, `@workspace/db/schema`) | Deep/relative imports across packages              | package `exports` maps + sherif (`pnpm lint:ws`)             | postinstall + CI lint build |
| Shared logic in `packages/*`; app-specific in `apps/*/src/modules/`            | Duplicating logic across apps                      | Convention (`.cursor/rules/*.mdc` + code-reviewer agent)     | code-reviewer agent         |
| New deps via `pnpm add -F <pkg>`, exact versions, catalog where shared         | `npm install`, loose ranges, deps without approval | Renovate + `minimumReleaseAgeStrict` (`pnpm-workspace.yaml`) | lockfile review in PR       |

## 5. Security

| MUST                                                                                                                                   | MUST NOT                                      | Enforcement                                                                                                             | Verification             |
| -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Secrets only in gitignored `.env` (validated by envin presets)                                                                         | Secrets in code, fixtures, or committed files | `tooling/scripts/src/secrets.mjs` (pre-commit staged + CI `--all`; allowlist: `tooling/scripts/secrets-allowlist.json`) | `pnpm verify:secrets`    |
| Route protection: `enforceAuth` / `enforceAdmin` / `enforce*Permission` chain before business logic (`packages/api/src/middleware.ts`) | New API modules without an auth gate          | code-reviewer checklist + tests in `packages/api/src/modules/*/__tests__/`                                              | `pnpm test`              |
| Webhooks: verify HMAC signature and **fail closed** (pattern: `packages/api/src/modules/nextjob/webhook-service.ts`)                   | Trusting unverified webhook payloads          | ai-provider/webhook security tests                                                                                      | `pnpm test`              |
| Third-party GH actions pinned by commit SHA; `permissions:` least-privilege per workflow                                               | Floating tags, broad workflow permissions     | PR review; `.github/workflows/tests.yml` sets `contents: read`                                                          | `pnpm verify:governance` |
| User-facing inputs validated with Zod (`validate` middleware)                                                                          | Raw `ctx` access for request bodies           | oxlint correctness categories                                                                                           | `pnpm lint`              |

## 6. Data integrity (Beck: tests first; Fowler: incremental schema)

| MUST                                                                                                                                                     | MUST NOT                                                      | Enforcement                                                                 | Verification                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------- |
| Drizzle flow: `db:generate` → `db:check` → `db:migrate` (commands in `packages/db/package.json`)                                                         | Editing generated SQL under `packages/db/migrations/` by hand | CI `DB migration check` step (runs `db:check` with `SKIP_ENV_VALIDATION=1`) | `pnpm with-env pnpm -F @workspace/db db:check` |
| Additive migrations; document rollback per `TURBOSTARTER_INTEGRATION.md`                                                                                 | Destructive `ALTER`/`DROP` without user approval (T3)         | PR template checklist                                                       | human review                                   |
| All NextJob tables foreign-keyed to Better Auth `user.id`; ownership asserted in queries (`assertResourceOwnership` pattern, README §Guiding Principles) | Tenant-unscoped queries                                       | module tests (e.g. `db-persistence`, `privacy` suites)                      | `pnpm test`                                    |

## 7. Error handling & observability (SRE)

| MUST                                                                                                                              | MUST NOT                                                           | Enforcement                                       | Verification      |
| --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------- | ----------------- |
| Throw `HttpException` (from `@workspace/shared`); let the central `onError` mapper respond (`packages/api/src/utils/on-error.ts`) | Leaking internals in error payloads (mapper masks non-HTTP errors) | API tests (chat-router, quota-enforcement suites) | `pnpm test`       |
| `logger.*` from `@workspace/shared/logger`; Sentry `captureException` for 5xx only                                                | `console.log` in shipped code                                      | Convention (review-enforced)                      | review            |
| New user journeys verified in-browser before claiming done (runbook: dev server via `pnpm with-env`, guest auth)                  | "Should work" claims without execution                             | session `PROGRESS.md` entries                     | recorded evidence |

## 8. Testing & regression prevention (Beck: red → green)

| MUST                                                                                                         | MUST NOT                                        | Enforcement       | Verification  |
| ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- | ----------------- | ------------- |
| Unit gate green before merge: `turbo run test`                                                               | Skipping failing tests or deleting them to pass | CI `Test` step    | `pnpm test`   |
| E2E for user-visible flows, label-gated (`.github/workflows/e2e-web.yml` plus the mobile/extension siblings) | Marking PRs e2e-labeled without local run       | CI label gate     | workflow runs |
| Reproduce a reported bug with a failing test first, then fix                                                 | Fixing without reproducing                      | review convention | code-reviewer |

## 9. Release engineering (DORA: measure the system)

| MUST                                                                                                                     | MUST NOT                             | Enforcement                       | Verification     |
| ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ | --------------------------------- | ---------------- |
| Deploys via the four dispatch-only workflows (web/extension/mobile/db); each re-runs `.github/workflows/tests.yml` first | Ad-hoc deploy commands from a laptop | `.github/workflows/publish-*.yml` | workflow history |
| Rollback plan stated in T3 approvals                                                                                     | "We'll figure it out later"          | PR template                       | human review     |

DORA metrics are tracked **only when measurable** (workflow run history, PR lead time). Never fabricate metrics; absence of data is reported as absence.

## 10. Agent evaluation & human approval boundaries

- **MUST** dispatch the `code-reviewer` agent (`.agents/agents/code-reviewer.md`) on T2+ diffs before delivery.
- **MUST** get explicit user approval before: `git commit`/`push` unless asked (working an `agent` issue per `AGENTS.md` counts as asked), destructive git ops, dependency additions, schema-breaking migrations, security-posture changes, architecture changes.
- **MUST NOT** bypass hooks (`--no-verify`) without user approval; a bypass is an explicit, logged exception.
- **MUST** report honestly: commands actually run vs. not run; documented policy vs. implemented control.

## 11. Known gaps & technical debt (tracked, not hidden)

| ID   | Gap                                                                                                                                                                                                                                              | Status                                                              | Path to green                                                                        |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| D-01 | ~~`pnpm format` failed on 15 committed files~~ **RESOLVED 2026-11-16**: the P1 wave (#315) landed a workspace-wide oxfmt pass; format check is green on 1282 files and the CI `continue-on-error` bridge was removed                             | Resolved 2026-11-16                                                 | n/a — keep `pnpm format` green (lefthook enforces on commit)                         |
| D-02 | ~~`no-explicit-any` at **warn**: 5 pre-existing sites~~ **RESOLVED 2026-11-17**: 3 i18n `as any` casts removed (typed key unions already accept `plan.${BillingPlan}.name`), the AI mock fully typed (`vi.fn<(args: { prompt?: string }) => …>`) | Rule flipped to **error** in `tooling/oxlint/src/base.ts`; lint 0/0 | n/a — keep it green                                                                  |
| D-03 | Enum/class bans not lint-enforceable (oxlint 1.79 lacks `no-restricted-syntax`/`no-enum`)                                                                                                                                                        | Instruction-enforced only (AGENTS.md DON'Ts, `.cursor/rules/`)      | Revisit on oxlint upgrade                                                            |
| D-04 | Content-Security-Policy is enforced from `apps/web/src/proxy.ts` (nonce in the dynamic areas, static elsewhere; `CSP_REPORT_ONLY` fallback)                                                                                                      | Resolved by #327 (M2c) once merged                                  | Remove this row after the M2c PR merges; drop the report-only flag after one release |
| D-05 | Rate limits and the capture budget are shared Postgres counters (`packages/api/src/rate-limit.ts`, `rate_limit_counter`); in-memory only without a database                                                                                      | Resolved by #325 (M2a) once merged                                  | Remove this row after the M2a PR merges                                              |
| D-06 | Publish workflows are manual-dispatch only                                                                                                                                                                                                       | Upstream TurboStarter default                                       | Tag-triggered release automation if desired                                          |
| D-07 | Local `pnpm typecheck` can fail on stale `.next/types/validator.ts` after route deletions (CI unaffected — fresh checkout has no `.next`)                                                                                                        | Dev-env gotcha                                                      | Run `pnpm --filter web exec next typegen` to regenerate; verified 2026-11-16         |

## 12. Amending this constitution

Changes to rules or enforcement require: (1) user approval, (2) the enforcement actually existing before the rule text claims it, (3) a `PROGRESS.md` entry with verification evidence. `pnpm verify:governance` must pass after any amendment.
