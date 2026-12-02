# NextJob System & Architecture Audit

The [December roadmap](tasks/plan.md) carries forward the exact-role link, trust evidence, review focus and submission-copy findings on baseline `456e26b0`. The [research synthesis](docs/research/candidate-journey.md) explains the later-stage priorities. The audit rounds below retain their original dates and scope.

## 1. Multi-Perspective Review & Gaps Analysis

### A. Design & UX/UI

- **Findings**: Strong typographic hierarchy with Geist & Source Serif 4, semantic light/dark token system, WCAG 2.2 AA contrast compliance.
- **Gaps**:
  1. Directional margin classes (`mr-*` instead of logical `me-*` or `gap-*`) in several component buttons cause minor alignment issues in Arabic (`dir="rtl"`).
  2. Mobile action sheets need explicit `accessibilityLabel` and `accessibilityRole` on icon-only triggers.

### B. Performance

- **Findings**: Heavy dashboard fetches leverage React Suspense with skeleton loading states; read-only endpoints utilize edge-caching headers (`Cache-Control: public, s-maxage=300, stale-while-revalidate=600`).
- **Gaps**:
  1. Large client component trees in `my-career-workspace.tsx` and `applications-workspace.tsx` should use `next/dynamic` code splitting for modal/drawer views.
  2. Workspace re-fetches full state instead of leveraging optimistic mutations in TanStack Query.

### C. Security & Privacy

- **Findings**: Better Auth session guards on `/api/nextjob/*`; automatic PII redaction pipeline (`redactPII`); SHA-256 payload hash binding for submission approvals; GDPR Articles 17 & 20 data export and deletion endpoints.
- **Gaps**:
  1. Extension dev mode hardcodes `localhost:3000`; needs configurable `VITE_PUBLIC_API_URL` environment variable.
  2. AI endpoints require per-window rate-limiting to protect against automated quota exhaustion.

### D. Architecture & System Design

- **Findings**: Strict monorepo package boundaries; Drizzle ORM schema for all 16+ career entities; 12-state deterministic application machine with cryptographic receipts.
- **Gaps**:
  1. Primary state writes to in-memory store with async Postgres sync; mission-critical mutations should use direct write-through transactions.
  2. Align `TURBOSTARTER_INTEGRATION.md` route documentation to reference the canonical `/api/nextjob/*` base router.

---

## 2. Prioritized Action Plan

| Priority | Area                          | Action Items                                                                                                                                                                                                   | Status                                   |
| :------- | :---------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------- |
| **P0**   | **Data Integrity**            | Persist career, tailoring, and application mutations to Postgres via `syncUserWorkspaceWithPostgres`.                                                                                                          | Resolved                                 |
| **P0**   | **Approval vs Submission**    | Split `Needs Approval` (**Approve & Open** -> `Ready`) from `Ready` (**Confirm Submitted** -> `Confirmed`) and block unapproved/unsubmitted transitions.                                                       | Resolved                                 |
| **P0**   | **Extension Gateway**         | Support dynamic API URL configuration in `apps/extension` for non-local environments.                                                                                                                          | Resolved                                 |
| **P1**   | **RTL & i18n Polish**         | Use logical spacing (`ps-*`, `pe-*`, `text-start`, `rtl:space-x-reverse`) and `en`/`ar`/`es` localization across core web workspaces and UI primitives.                                                        | Resolved                                 |
| **P1**   | **Dead Code Cleanup**         | Remove orphaned dashboard prototypes, unused career subcomponents, and unused UI primitives.                                                                                                                   | Resolved                                 |
| **P1**   | **Docs Alignment**            | Sync `README.md`, `PROGRESS.md`, `TASKS.md`, `DECISIONS.md`, `AUDIT.md`, and `TURBOSTARTER_INTEGRATION.md` with the 3-workspace flow and current routes.                                                       | Resolved                                 |
| **P2**   | **Optimistic UI & Splitting** | Add optimistic TanStack Query mutations and `next/dynamic` lazy-loading for heavy dialogs where needed.                                                                                                        | Resolved (Nov 2026 — see PROGRESS.md §9) |
| **P0**   | **AI Rate Limiting**          | Per-user sliding-window rate limiter on `/career/import-ai`, `/tailoring/generate-ai`, `/career/conversational` (`packages/api/src/rate-limit.ts`).                                                            | Resolved                                 |
| **P0**   | **Job Capture**               | `POST /jobs/capture` + extension "Save to NextJob" button on ATS/LinkedIn/Indeed pages (fingerprint dedupe, posting-injection guard).                                                                          | Resolved                                 |
| **P0**   | **Bounded Autopilot**         | `POST /autopilot/tick` prepare engine (respects automation mode, daily cap, quota, exclusions; never submits) + extension background alarm every 4h.                                                           | Resolved                                 |
| **P0**   | **Webhook State Wiring**      | `processAtsWebhookEvent` now resolves applications (explicit ID or hint match), maps interview/rejection events, appends `ats_webhook` events; never Confirmed.                                                | Resolved                                 |
| **P0**   | **Connector Coverage**        | Ashby, LinkedIn, Indeed connectors over `base-connector.ts` factory; 6-platform popup dry-run harness; popup pause wired to API; sidepanel uses live data.                                                     | Resolved                                 |
| **P0**   | **Half-built UI Wiring**      | Receipt-verify button, preferences reset, privacy export/consent card (settings), keyword-gap card (Fit sheet), 3-metric document scores card (diff viewer), mobile mock fallbacks removed.                    | Resolved                                 |
| **P0**   | **Honest Scoring**            | `GET /tailoring/scores` returns keyword match %, best-practices score, parse check (JSON Resume round-trip); never labeled "ATS score".                                                                        | Resolved                                 |
| **P0**   | **Posting Integrity Guard**   | `posting-guard.ts` (ported from MIT ai-job-search `posting_guard.py`): hidden-HTML, invisible-Unicode, instruction-injection, mixed-script, hidden-URL flags on capture + sync; hardening lines in AI prompts. | Resolved                                 |

---

## 3. Competitive Gap Backlog (Nov 2026 analysis vs Teal, Simplify, Huntr, JobRight, JobScan, Tsenta, Final Round, Careerflow, Careerflow-class tools)

**Positioning:** NextJob's trust layer (verified-claims tailoring, human gates, SHA-256 receipts, explainable fit, en/ar/es RTL) is unique in the market. Lead with it. Never add blind auto-submit (AIHawk's failure mode: LinkedIn C&D, ~500 applications → 1 callback reputation).

### P1 — next feature wave → EXECUTED Nov 2026 (see TASKS.md NW-01..08, PROGRESS.md §6)

1. ~~**Interview prep from claims ledger**~~ → SHIPPED (scoped: STAR stories + question bank + spoken mock scoring with deterministic rubric + consent-gated AI feedback; video simulator deferred).
2. ~~**Networking/referral CRM**~~ → SHIPPED (contacts, referral pipeline, locale-aware outreach drafts, vouch matches; linked-application tracking included).
3. ~~**Scam/ghost-job score on job cards**~~ → SHIPPED (computeTrustScore from posting flags/expiry/staleness/salary opacity/source reputation; web + mobile).
4. ~~**Proactive job loop**~~ → SHIPPED (daily push digest w/ quiet hours, DB-backed cron enumeration, durable send tracking; email template ready; match feed via reminders strip).
5. ~~**Mobile parity**~~ → SHIPPED (Career hub: claims ledger, import, preferences; consent toggles; push registration; trust badge). WCAG/VPAT statement still open.

### P2 — monetization + polish

6. Cloud/headless apply engine (Tsenta-style, $19–99/mo tier) — deferred decision; anti-bot + ToS exposure.
7. ~~Salary comp analysis from saved postings~~ → SHIPPED Nov 2026 (deterministic comp analysis card: dominant-currency bands, per-role medians, preference-vs-market, verified leverage points; the LLM negotiation coach itself stays deferred — see PROGRESS.md §12).
8. ~~Follow-up automation (stage reminders, 5–7-day heuristics, localized templates)~~ → SHIPPED Nov 2026 (stage-aware 2/5/7-day scheduling incl. webhook paths, stage-labeled reminders, deterministic localized drafts the candidate copies and sends).
9. ~~Pipeline analytics (response time, ghost rate, stage conversion — kanban data already exists)~~ → SHIPPED Nov 2026 (`GET /applications/analytics` + PipelineAnalyticsCard, deterministic store metrics).
10. ~~AI-use disclosure toggle on exports (extends VisualDiffViewer provenance)~~ → SHIPPED Nov 2026 (`aiRefined` persisted via evidence_traceability JSONB, `includeAiDisclosure` on /tailoring/export, localized en/ar/es; deterministic documents never disclose).
11. ~~Visa-sponsorship employer filters (eligibility engine already scores sponsorship)~~ → SHIPPED Nov 2026 (filter-bar Toggle wired to the existing sponsorshipOnly server filter + card badge, en/ar/es).
12. ~~Guest onboarding: paste job → tailored output pre-signup, ≤3 steps, value <1 min~~ → SHIPPED Nov 2026 (`/preview` page + `POST /guest/preview`: deterministic, in-memory only, verbatim bullets, IP rate-limited).

### OSS adoption notes (evaluate before building)

- **ai-job-search (MIT)**: posting guard ✅ done; adopt next: `verify_pdf.py`-style export text-layer checks (ASCII-date/Workday drop issue, keyword four-way classification: covered/synonym-only/missing-have-it/missing-gap), drafter–reviewer two-pass tailoring, rank rubric with deal-breaker vetoes (eligibility engine already vetoes).
- **Reactive Resume (MIT)**: Chromium-free `@formepdf/*` + harfbuzzjs PDF pipeline (Arabic shaping), ATS defect fixtures (`NO_TEXT_LAYER`, `TYPE3_FONT`, outlined text) as export CI, content-locale ≠ UI-locale schema, docx/odt export packages. Verify Forme license before depending.
- **AIHawk (MIT)**: mine `docs/sites.md` selector atlas (Lever resume-upload prefill, Workable delayed forms, SmartRecruiters shadow dropdowns, Workday verification codes) for connector manifests. Avoid: auto-submit, LinkedIn/Easy-Apply automation, anti-detection, auto-created employer accounts.
- **resume-lm (AGPL-3.0)**: conceptual only — no code/prompt text may enter (network clause). Adopt ideas: bullet formula (action verb + task + tech + metric), "always ignore professional summaries" rule, base+tailored resume schema shape.
- Connector hard rules to encode as invariants: never fabricate a candidate fact, unknown required field ends flow with "needs human", never touch captcha puzzles, never SSO sign-in on behalf of user, dry-run (fill + screenshot, no send) stays the autopilot terminal state.

---

## 4. Production QA Round (Nov 2026 — 5-agent audit: GUI E2E, security, a11y/i18n/perf, extension, mobile)

**Fixed (verified by re-test):**

- Fabricated "verified" seed career data → production users get empty stores (seeds gated to dev/test)
- Extension content-script API calls → background service-worker relay (CORS/cookie-correct); build fails fast in prod without `VITE_PUBLIC_API_URL`/`VITE_SITE_URL`; extension postinstall no longer breaks `pnpm install` (dev env defaults)
- Kill-switch truthfulness: real `automationPaused` flag (cap untouched), UIs await server + rollback on failure
- TurboStarter branding → NextJob identity (bundle IDs `com.nextjob.app`, scheme `nextjob://`, cookie prefix, server trustedOrigins)
- Arabic RTL sidebar (logical start/end in sidebar wrapper — right-anchored, no dead column), import dialog 720px scroll+sticky footer, landing 390px overflow clipped, settings submenu behavior
- Consent enforcement (AI analysis + auto-apply gates) · capture rate-limit + 50/user budget · `/ai/chat` bounded + rate-limited · fake salary bands removed · policy engine enforced server-side in autofill bundle · webhook hint match requires company AND title · webhook secrets in env schema · `EXTENSION_ID` pins extension origin (wildcard dropped in prod) · `appliedTodayCount` server metric · security headers (HSTS/XFO/nosniff/Referrer/Permissions) · hreflang per page · mobile: swipe-deck `finished` gate + snapshot deck + useMutation errors, logout clears query cache, rebrand, i18n of 3 screens, ATT plugin removed, Sentry dead code removed, ui-avatars → local initials
- Extension: `allFrames` for embedded ATS iframes, scaffold newtab/tabs/devtools removed, real options page, fullName false-positive fixed, yes/no select parity unified, required-fields reported, submission history → `browser.storage.local`, recordSubmission wired

**Known remaining (tracked, non-blocking):**

- ~~Consent persistence is in-memory~~ → RESOLVED (Session 3, QT-02: `privacy_consent` table + migration 0017, DB-first read, write-through, erasure delete)
- ~~Webhook replay window not enforced~~ → RESOLVED (Session 3, QT-01: Lever `triggeredAt` freshness ±15 min; Greenhouse has no timestamp in its scheme)
- ~~DB sync failures still return 200 (`in_memory_fallback`)~~ → MITIGATED (Session 3, QT-04: `requireDurableSync` durability gate — all mutating endpoints now fail closed with 503 when the Postgres write fails; saved jobs now persisted + hydrated, closing the never-written gap; full Postgres-first read/write inversion remains optional future work, memory-primary + write-through + fail-closed is the shipped model)
- ~~CSP not configured; rate limiter per-process~~ → RESOLVED (Production-Readiness Programme M2, PROGRESS.md §13: enforced CSP, shared Postgres rate limits)
- Extension: LinkedIn Easy Apply iframe fill is generic (documented shortcut); resume upload = manual attach message; Firefox build name drift (env per build)
- Mobile: RTL enablement deferred (needs native layout audit); google-services.json needs Firebase config for `com.nextjob.app` before Android EAS build; server `uiStatus` strings not localized; universal links pending; lemonsqueezy checkout URL still template
- Web: hidden platform nav links remain in DOM beneath settings submenu in RTL (no user impact); landing badge 5px layout-overflow metric (clipped, invisible); dev-overlay "1 Issue" on auth pages (uninspected)
- ~~One flaky API test observed once in forced parallel run (passes on re-run, 141/141) — likely store-reset race, worth isolating~~ → RESOLVED (Session 3, QT-03: rate-limit eviction test made deterministic with fake timers — root cause was the 5 ms real-clock window racing under load)

**Session 3 final verification:** `pnpm test` 4/4 suites (API 152/152 after QT-06 round-2 fixes) · `tsc --noEmit` clean · `pnpm lint` 0/0 · `pnpm build` 5/5 · extension chrome zip OK · migration 0017 applied to dev DB, `privacy_consent` columns verified · real-DB transactional roundtrip + wipe-guard scratch tests PASS · independent verifier: ALL FIXES VERIFIED

**Known remaining (tracked, non-blocking) — added by QT-05 dual-agent review, updated after QT-06:**

- ~~Sync lacks one wrapping transaction~~ → RESOLVED (QT-06: steps 1-7 wrapped in `db.transaction`; real-DB roundtrip verified)
- ~~No webhook event-id dedup~~ → RESOLVED (QT-06: 15-min idempotency window, sha256 event key, 1000-entry cap; in-process — share via Redis when scaling)
- ~~`dataProcessingConsent=false` is settable but not enforced server-side~~ → RESOLVED (Nov 2026 NW-06: `ensureDataProcessingConsent` 403 gate on all processing endpoints incl. new AI paths; consent-enforcement.test.ts)
- ~~Consent memory cache is per-process~~ → RESOLVED for the workspace (M1: read from Postgres per request, PROGRESS.md §13); the consent read path was not re-checked in the QA round

**Final verification after fixes:** `pnpm test` 338/338 (shared 63, auth 30, billing 104, api 141) · `tsc --noEmit` clean on web/mobile/extension/api · `pnpm lint` 0/0 · `pnpm build` 5/5 · extension chrome-mv3 build OK · GUI re-verify: 4/4 PASS (screenshots in `gui-test-screenshots/`)

---

## 5. QA and Polish Round (2026-11-21 to 2026-11-23)

Audits ran with Codex and Claude reviewers over code bundles. Claims from the cheaper first-pass models were mostly false positives, so every finding was checked in code before a fix. Both Codex and DeepSeek wrongly reported CSRF as skipped for web in `packages/api/src/index.ts` (Hono `some()` falls through to the CSRF check when its condition is false).

**Fixed (see PROGRESS.md §14 for PRs):** false "Systems degraded" footer; landing page rebuilt; comma-containing locations split in job preferences; consent refusal shown as an error; extension relay accepted any endpoint; Lever webhook signature scope; workspace version read order; evidence links lost on reload; unbounded preference lists and import size; Stripe API version unpinned; stale `50OFF` discount and crossed-out daily-rate price on the pricing page; missing Spanish strings; env variables declared but undocumented.

**Known remaining (non-blocking, owner or product decisions):**

- Paid plan variants other than Starter carry price ids from another Stripe account; checkout for them fails until the owner supplies ids (live and test) or removes them.
- 14 transitive Dependabot alerts accepted as dated risk in #424; `decode-uri-component` (#52, #119) is left open on purpose because it ships in the mobile app.
- Greenhouse webhook scheme has no timestamp, so replay freshness cannot be enforced there.
- Sample listings in production (#341), legal text (#335, Arabic missing), real Workday and LinkedIn page checks (#366), RevenueCat device test (#413), acceptance evidence for the M3–M8 epic (#418).
- GitHub secret scanning and push protection are unavailable on a free private repo (#150); `gitleaks` runs in CI instead.
