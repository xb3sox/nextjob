Create autonomous product-aspect agents, verified against official docs (Claude Code subagents docs, Cursor rules docs, agents.md standard, ZCode CLI bundle).

**1. Canonical agent files in `.agents/agents/` (tool-neutral home):**
1. `web-developer.md` — owns `apps/web/**`, `packages/ui/web/**`, `packages/cms/**`
2. `mobile-developer.md` — owns `apps/mobile/**`, `packages/ui/mobile/**`
3. `extension-developer.md` — owns `apps/extension/**`
4. `backend-developer.md` — owns `packages/{api,db,auth,billing,storage,shared,flags,analytics,monitoring,email}/**`
5. `i18n-translator.md` — owns `packages/i18n/**` (en/ar/es, RTL)
6. `code-reviewer.md` — relocate existing file here (currently in dead location)

Frontmatter (doc-verified cross-tool superset):
- `name` (kebab, ≤256 chars, no `:` — Claude requirement), `description` required, phrased "Use proactively when…" (Claude delegation trigger; ZCode routes by it)
- `memory: project` (Claude-recommended; accepted by ZCode parser)
- `tools` only on code-reviewer (`Read, Grep, Glob` for read-only enforcement); developer agents omit → inherit all
- Omit `model`, `readonly`, `permissionMode`, `isolation` (ignored/unsupported in ZCode project scope)

**Body of each developer agent (~30 lines):** owned paths + boundary rule (edit only owned paths; report cross-area needs instead of editing); conventions checklist from AGENTS.md; autonomous workflow: read first → reuse `packages/*` helpers → minimal diff → real verification commands only (root `pnpm lint` / `pnpm test:projects`; `pnpm --filter web build`; `pnpm --filter extension build:chrome`; `pnpm -F @workspace/api test`; `pnpm with-env pnpm -F @workspace/db db:generate|migrate`) → honest reporting. Env note: root `.env` + `pnpm with-env`. Mobile uses `@expo/agent-cli`.

**2. Per-CLI wiring (docs-correct):**
- ZCode: symlink all 6 into `.zcode/agents/`
- Claude Code: symlink all 6 into `.claude/agents/`
- Cursor: NO `.cursor/agents/` (unsupported) — instead 6 rules files in `.cursor/rules/<aspect>.mdc` with `description` + `globs` (e.g., globs `apps/web/**`) so each aspect's conventions auto-attach when its files are edited
- Codex/Gemini/everything else: already covered by root AGENTS.md (open standard) — no change

**3. Cleanup:** remove the dead `.agents/agents/code-reviewer.md` only after its content is relocated (the file's home stays `.agents/agents/`; nothing deleted outright).

Verification: `ln -s` produces real symlinks (proven working on this box); `ls -l` each target dir; new ZCode session lists 6 agents; Claude-side validate via `claude plugin validate .claude/agents` if available; spot-check one Cursor rule auto-attaches on an owned file.