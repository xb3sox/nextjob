# NextJob — Progress & Verification Log (PROGRESS.md)

**2 December 2026 · Planning update.** The [successor roadmap](tasks/plan.md) records the baseline and open issues for design, replies, interviews, offers, employer research and measurement. The milestones below describe earlier work. Release evidence for the redesign belongs in [#494](https://github.com/xb3sox/nextjob/issues/494).

**Mission:** One Profile. Every Opportunity. Less Work.
**Status (2026-11-23):** Planned features built and QA-polished, not yet launch-ready: paid checkout works only for the Starter plan until the owner supplies live price ids. The remaining launch steps are owner-only (production migration, secrets, live Stripe price ids, device test, legal text; see [`docs/runbooks/owner-actions.md`](./docs/runbooks/owner-actions.md) and §14). The latest QA, polish and billing work is in §14. Test counts in the older sections are historical snapshots; CI (`verify`, `secrets-history`) is the source of truth for the current number. Eligibility benchmark: `114/114` cases, `0.0%` false-positive rate.

---

## 1. Completed Milestones

### Phase 1: Discovery, Conflict Resolution & Continuity Records (`VERIFIED`)

- Inspected **TurboStarter** monorepo (`apps/web`, `apps/mobile`, `apps/extension`, `packages/api`, `packages/auth`, `packages/db`, `packages/i18n`, `packages/ui`, `packages/storage`, `packages/shared`).
- Cloned and inspected [`xb3sox/nextjob`](https://github.com/xb3sox/nextjob) (`packages/profile`, `packages/tailoring`, `packages/applications`, `packages/policy`, `packages/ai-gateway`, `packages/api`, `evals/`).
- Recorded conflict resolution and architectural decisions in [`DECISIONS.md`](./DECISIONS.md), task traceability in [`TASKS.md`](./TASKS.md), and integration architecture in [`TURBOSTARTER_INTEGRATION.md`](./TURBOSTARTER_INTEGRATION.md).

### Phase 2: Relational Database Schema (`@workspace/db` — `VERIFIED`)

- Implemented [`packages/db/src/schema/career.ts`](./packages/db/src/schema/career.ts) and exported from [`packages/db/src/schema/index.ts`](./packages/db/src/schema/index.ts):
  1. `careerProfile`
  2. `careerEvidence`
  3. `careerClaim`
  4. `careerRevision`
  5. `careerPreference`
  6. `reusableAnswer`
  7. `jobSource`
  8. `jobListing`
  9. `savedJob`
  10. `matchEvaluation`
  11. `tailoredDocument`
  12. `jobApplication`
  13. `applicationEvent`
  14. `submissionReceipt`

### Phase 3: Domain Services & Hono RPC API (`@workspace/api` — `VERIFIED`)

- [`packages/api/src/schema/nextjob.ts`](./packages/api/src/schema/nextjob.ts): Shared Zod contracts for all NextJob operations.
- [`packages/api/src/modules/nextjob/store.ts`](./packages/api/src/modules/nextjob/store.ts): Per-user isolated store with `assertResourceOwnership` (`403 Forbidden` cross-user isolation), SHA-256 hashing (`computeSha256`, `computePayloadHash`), and seeded permitted job sources.
- [`packages/api/src/modules/nextjob/career-service.ts`](./packages/api/src/modules/nextjob/career-service.ts): Resume/CV/JSON Resume import, PII redaction, employment date/role conflict detection, verification actions, immutable revision history, approval-gated conversational updates, preferences, reusable answers, and JSON Resume v1.0.0 export.
- [`packages/api/src/modules/nextjob/jobs-service.ts`](./packages/api/src/modules/nextjob/jobs-service.ts) & [`packages/api/src/modules/nextjob/eligibility-benchmark.ts`](./packages/api/src/modules/nextjob/eligibility-benchmark.ts): 10-dimension hard eligibility evaluation, SHA-256 deduplication, live Remotive public API sync with offline fallback, and 5-question explainable Job Fit analysis.
- [`packages/api/src/modules/nextjob/tailoring-service.ts`](./packages/api/src/modules/nextjob/tailoring-service.ts): Evidence-constrained CV & cover letter generator (`verified` claims with `confidence >= 0.8` only), statement-level accept/edit/reject with automatic SHA-256 payload hash recomputation and stale approval invalidation, and DOCX / Print-ready PDF HTML / JSON exporters with RTL support.
- [`packages/api/src/modules/nextjob/applications-service.ts`](./packages/api/src/modules/nextjob/applications-service.ts): 12-state pipeline tracker, duplicate application prevention, payload-hash-bound human approval gate, `Confirmed` (`SUBMITTED_VERIFIED`) vs `Submission Uncertain` (`SUBMITTED_UNVERIFIED`) handling with automatic retry blocking, and SHA-256 `SubmissionReceipt` verification.
- [`packages/api/src/modules/nextjob/router.ts`](./packages/api/src/modules/nextjob/router.ts): Mounted at `/api/nextjob` in [`packages/api/src/index.ts`](./packages/api/src/index.ts).

### Phase 4: Web Application Workspaces & Multilingual RTL Support (`apps/web` & `@workspace/i18n` — `VERIFIED`)

- Added Arabic (`ar`) alongside English (`en`) and Spanish (`es`), translations (`packages/i18n/src/translations/{en,ar,es}/*`), and `getLanguageDirection(locale)` (`dir="rtl"`) in [`packages/i18n/src/config.ts`](./packages/i18n/src/config.ts) and [`apps/web/src/modules/common/layout/base.tsx`](./apps/web/src/modules/common/layout/base.tsx).
- Streamlined the web experience around 3 core workspaces (`/dashboard` redirects to `/dashboard/jobs`; `/dashboard/ai` redirects to `/dashboard/career`):
  1. **Find Jobs** ([`find-jobs-workspace.tsx`](./apps/web/src/modules/nextjob/find-jobs-workspace.tsx))
  2. **Applications & Tailored Resume Studio** ([`applications-workspace.tsx`](./apps/web/src/modules/nextjob/applications-workspace.tsx), [`visual-diff-viewer.tsx`](./apps/web/src/modules/nextjob/visual-diff-viewer.tsx))
  3. **My Career** ([`my-career-workspace.tsx`](./apps/web/src/modules/nextjob/my-career-workspace.tsx), [`career/career-import-panel.tsx`](./apps/web/src/modules/nextjob/career/career-import-panel.tsx), [`career/claims-ledger.tsx`](./apps/web/src/modules/nextjob/career/claims-ledger.tsx), [`career/work-preferences-form.tsx`](./apps/web/src/modules/nextjob/career/work-preferences-form.tsx))

### Phase 5: Competitive Gap-Closure Round (Nov 2026 — `VERIFIED`)

- **Job capture** (`packages/api/src/modules/nextjob/jobs-service.ts` `captureJobFromPage` + `POST /jobs/capture`): parse any job page (deterministic + AI refinement), fingerprint dedupe with `isDuplicate`, auto-save; extension "Save to NextJob" button (`apps/extension/src/app/content/index.tsx`) on ATS/LinkedIn/Indeed pages.
- **Bounded autopilot** (`packages/api/src/modules/nextjob/autopilot-service.ts` + `POST /autopilot/tick`): prepares applications for human review only — respects automation mode, daily cap, plan quota, excluded companies/keywords; extension background alarm every 4h (`apps/extension/src/app/background/index.ts`).
- **ATS webhooks → state** (`packages/api/src/modules/nextjob/webhook-service.ts`): application resolution (explicit ID or hint match), interview/rejection/assessment mapping, `ats_webhook` events; submission verification unchanged (never auto-Confirms).
- **Connector coverage** (`apps/extension/src/modules/connectors/`): new `ashby.ts`, `linkedin.ts`, `indeed.ts` over the `base-connector.ts` factory; 6-platform popup dry-run harness; popup pause wired to `POST /extension/pause`; sidepanel header card uses live application data (hardcoded `FALLBACK_JOB` removed).
- **Posting integrity guard** (`packages/api/src/modules/nextjob/posting-guard.ts`, ported from MIT ai-job-search `posting_guard.py` with attribution): hidden-HTML, invisible-Unicode/tampering, instruction-injection, mixed-script, hidden-URL flags surfaced on capture/sync; untrusted-data + grounding hardening lines in AI prompts (`ai-provider.ts`).
- **Honest 3-metric scoring** (`tailoring-service.ts` `computeDocumentScores` + `GET /tailoring/scores`, `keywordGap` in `fitAnalysis`): keyword match %, best-practices score, JSON Resume parse check — never labeled "ATS score"; web cards in `find-jobs-workspace.tsx` Fit sheet and `visual-diff-viewer.tsx`.
- **Half-built wiring**: receipt-verify button (`applications-workspace.tsx`), preferences reset (`work-preferences-form.tsx` + `my-career-workspace.tsx`), privacy export/consent card (`privacy-data-card.tsx` in settings), AI-endpoint rate limiter (`packages/api/src/rate-limit.ts`), mobile mock fallbacks removed in favor of loading/error/empty states (`swipe-deck.tsx`, `dashboard-summary.tsx`) with new en/ar/es keys.
- **Fixes**: `@types/chrome` added to `apps/extension` + tsconfig `types` so scaffold `chrome.*` usage typechecks; stale incremental `tsbuildinfo` cleared.
- **Verification**: `pnpm test` 320/320 (shared 63, auth 27, billing 104, api 126); `tsc --noEmit` clean on web/mobile/extension/api; `pnpm lint` 0 warnings 0 errors; `pnpm build` 5/5 (packages + web); extension `build:chrome:unpacked` OK (chrome-mv3 manifest verified: alarms permission, linkedin/indeed hosts); dev smoke: auth 401/403 enforced on `/api/nextjob/*`, webhook HMAC fails closed (401 without secret), pages render. Mobile native build not run (no simulator/EAS on this box); mobile web export N/A (no `react-native-web` target — pre-existing).

---

## 2. Quantitative Evaluation & Test Results

| Suite / Benchmark                                          | Cases                                  | Result                                               | Threshold                                                           | Status     |
| ---------------------------------------------------------- | -------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------- | ---------- |
| **Monorepo Test Suites (`pnpm test`)**                     | 4 suites / 23 files / 338 tests        | **338 passed, 0 failed**                             | 100% pass                                                           | `VERIFIED` |
| **Session 3 Hardening Suites (QT-01..06)**                 | 4 suites / 24 files / 349 tests        | **349 passed, 0 failed** (API 152/152)               | 100% pass                                                           | `VERIFIED` |
| **Eligibility Engine Benchmark (`eligibility.eval.json`)** | 114 cases (all 10 dimensions)          | **114/114 exact match (`0.0%` false-positive rate)** | ≤ 2.0% FP rate                                                      | `VERIFIED` |
| **Scenario 1: Career Import & Approval**                   | Resume import + approve/reject         | **Passed**                                           | Authoritative profile unchanged until approved                      | `VERIFIED` |
| **Scenario 2: Conflict Detection & Resolution**            | Overlapping employer date conflict     | **Passed**                                           | Highlighted as `disputed`, resolved with revision record            | `VERIFIED` |
| **Scenario 3: Zero-Fabrication Tailoring**                 | Unverified/disputed claim exclusion    | **Passed**                                           | `0` unsupported claims; SHA-256 hash recomputed on edit             | `VERIFIED` |
| **Scenario 4: Negative Authorization**                     | User B accessing User A resources      | **Passed**                                           | `403 Forbidden` / denied across all mutations                       | `VERIFIED` |
| **Scenario 5: Application Tracking & Dedup**               | Create, prepare, deduplicate           | **Passed**                                           | Single tracked record per `(userId, jobId)`                         | `VERIFIED` |
| **Scenario 6: Submission Uncertainty**                     | Submit without confirmation signal     | **Passed**                                           | `Submission Uncertain` (`SUBMITTED_UNVERIFIED`), auto-retry blocked | `VERIFIED` |
| **Bilingual RTL & Multi-Format Export**                    | `en` (LTR) & `ar` (RTL), DOCX/PDF/JSON | **Passed**                                           | `dir="rtl"` & `<w:bidi/>` verified                                  | `VERIFIED` |

### Phase 6: Product Transformation — Visual Identity & Marketing (Nov 2026 — `VERIFIED`)

- **"Verified Ledger" identity**: custom `ink` theme (deep blue-slate + brass) registered in the generated theme system as the web default; Source Serif 4 promoted to the display voice (`.font-display` + typeset heading mapping); IBM Plex Sans Arabic loaded with `html[lang="ar"]` font remap; OG image restyled with honest claims (false "50,000+ Career Sites" removed).
- **Landing rebuild** (design locked via browser-studied references — Mercury/Linear/Stripe — and a static HTML mockup iterated in-browser before implementation): left-aligned editorial hero with serif display, receipt artifact (perforation, brass seal, diff, trace checklist, SHA-256 digest), mono proof line; editorial rhythm + left-aligned headers on Features/Proof/FAQ; BorderBeam removed everywhere except nowhere (signature = perforation + seal); announcement pill removed.
- **Honesty sweep**: fabricated testimonials + fake 4.9/120 rating + placeholder avatars deleted → "The guarantees" section (4 verifiable product guarantees with in-app pointers); no invented numbers anywhere.
- **Placeholder elimination**: banner/hero-preview/ai-demo/newsletter modules, fake waitlist (route + form), 2 template blog posts unlinked from nav, 18 unused template assets deleted.
- **First-run onboarding (web)**: dismissible 4-step checklist on Find Jobs driven by real `GET /today` + `/career` signals (import → verify claims → preferences → first application), trilingual, localStorage persistence; receipt-style branded SVG empty states in all 3 workspaces; consistent workspace page headers.
- **Verification**: `pnpm test` 338/338 (flaky hydrate-order assertion made connectivity-race tolerant); `tsc --noEmit` clean ×4; `pnpm lint` 0/0 (mobile `ai.*` i18n keys restored after marketing cleanup); `pnpm build` 5/5; browser-verified light/dark × en/ar landing + dashboard + 390px.
- **Known deferred**: CSP rollout (needs script inventory), consent persistence migration, Postgres-first store inversion, mobile RTL enablement (see AUDIT.md §4).

---

## 3. Production Hardening Session (Nov 2026 — `VERIFIED`)

Closed the two highest-value tracked data-integrity/security items from AUDIT.md §4 (TASKS.md QT-01..03):

- **Webhook replay window** (`webhook-service.ts`): Lever native verification now rejects correctly signed bodies whose `triggeredAt` leaves a ±15-minute window (`MAX_WEBHOOK_AGE_SECONDS`, epoch ms/s normalized, non-finite rejected) — previously a signed old body replayed valid forever. Greenhouse documented: its header-only scheme carries no timestamp, so freshness is not enforceable at signature level. Tests: stale-signed-body rejection + fresh acceptance.
- **GDPR consent persistence** (`privacy-service.ts` + `packages/db`): new `privacy_consent` table (migration `0017_nervous_maximus.sql`, generated + applied to dev DB, columns verified via `information_schema`). `getCandidateConsent` is async DB-first read with in-memory cache/fallback; `updateCandidateConsent` writes through (best-effort upsert, logs on failure); GDPR erasure deletes the consent row. AI-analysis and autopilot consent gates now `await` DB-backed truth, so revoked consents survive restarts. All callers (router, `ai-provider.ts` ×2, `autopilot-service.ts`) awaited; 5 test call sites updated.
- **Flaky test root-caused and fixed**: rate-limit eviction test raced a real 5 ms window under load; now deterministic via fake timers (`vi.useFakeTimers()` + advance, real timers restored in `finally`).

- **Verification**: `pnpm test` 4/4 suites (API 142/142, +1 new replay case) · `tsc --noEmit` clean ×4 · `pnpm lint` 0/0 · `pnpm build` 5/5 · extension `build:chrome` OK (1.04 MB zip).

### Phase 3b: Durability gate + saved-jobs persistence (QT-04 — `VERIFIED`)

- **Fail-closed durability** (`db-persistence.ts` `requireDurableSync`): all 20 mutating endpoints now return `503 error.persistenceUnavailable` when `DATABASE_URL` is configured but the Postgres sync fails — previously they silently returned 200 with `in_memory_fallback` while the mutation lived only in process memory. In-memory dev/test mode (no `DATABASE_URL`) unchanged; the `/career/sync-db` status endpoint still reports honestly.
- **Saved jobs were never persisted** — discovered during this work: sync covered profile/preferences/claims/listings/documents/applications/receipts but skipped `savedJobIds` entirely. Sync now full-replace-mirrors saved jobs and `hydrateWorkspaceFromPostgres` restores them on startup.
- **Real-database proof** (scratch test with `with-env` + dev DB, deleted after): save job → sync (`postgres_drizzle`) → `deleteUserStore` (restart simulation) → hydrate → saved job restored; `requireDurableSync` resolves; gate test with invalid URL throws 503.
- **Verification**: API suite 144/144 (2 new gate tests) · `tsc --noEmit` api clean · lint 0/0 · build 5/5. Note: the scratch roundtrip upserted seed-derived profile/preference rows for the local dev user `RyRND…` (seed claim rows deleted after; local dev DB only, no production data touched).
- **Known deferred (unchanged)**: CSP rollout, Redis-backed rate limiting for multi-instance, mobile RTL enablement; full Postgres-first read/write inversion now optional (memory-primary + write-through + fail-closed shipped).

### Phase 3c: Independent dual-agent review round (QT-05 — `VERIFIED`)

Two specialist agents (code-quality reviewer + adversarial security engineer) independently reviewed all QT-01..04 changes. Both flagged the same top issues; all critical findings fixed and re-verified:

- 🔴 **Replay bypass** (`webhook-service.ts`): the header/raw-body signature fallback had no timestamp check — a captured header-signed Lever delivery replayed forever. Freshness is now enforced whenever the body carries `triggeredAt`, on every acceptance path. Regression test: stale body + valid header signature → rejected. Added far-future / epoch-seconds / non-finite timestamp cases.
- 🔴 **Saved-jobs wipe** (`db-persistence.ts`): a fresh process store (empty `savedJobIds`) would full-replace-wipe persisted `saved_job` rows on its first durable sync. Sync now hydrates once per process before its first write (`store.postgresHydrated` flag; hydration failure leaves the flag unset so the next sync retries). Proven against the real dev DB: save → wipe memory → first durable sync → job preserved. Saved ids are also FK-guarded against the catalog.
- 🔴 **Consent fail-open** (`privacy-service.ts`): DB read errors fell back to permissive defaults (a revoked AI/autopilot consent silently re-enabled during an outage) and write failures returned 200 (revocation lost on restart). Reads now fail closed (all features denied when persisted state is unreadable); writes throw `503 error.persistenceUnavailable`; the DB upsert merges field-level so concurrent partial updates can't lose a revocation.
- 🟡 **Hardening**: `/career/sync-db` no longer returns driver error text; hydration failures logged (`logger.warn`); `captureBudgets` cleared on GDPR erasure; webhook secret-config disclosure replaced with a generic 401.

Documented-not-fixed (pre-existing / infra-level, tracked in AUDIT.md §4): sync lacks one wrapping transaction (idempotent upserts self-heal), no webhook event-id dedup, `dataProcessingConsent=false` unenforced, per-process consent cache.

- **Verification**: API suite **150/150** (+6 tests) · 4/4 suites · `tsc --noEmit` clean · lint 0/0 · build 5/5 · real-DB wipe-guard scratch PASS.

### Phase 3d: Round-2 check & fix (QT-06 — `VERIFIED`)

- **Webhook idempotency** (`webhook-service.ts`): retried / in-window-replayed deliveries no longer re-fire transitions — `processAtsWebhookEvent` keys on sha256(provider + eventType + applicationId + payload) in a bounded 15-min window (1000-entry cap, TTL-pruned, test-reset hook); duplicates acknowledged with `duplicate_suppressed`. Test asserts the transition fires exactly once.
- **Transactional sync** (`db-persistence.ts`): steps 1–7 now run inside one `db.transaction` — a mid-sync failure rolls back everything instead of leaving half-persisted state; combined with the 503 gate, retries are fully idempotent. Proven against the real dev DB (roundtrip PASS).
- **Residual-review fix**: an unhydrated store whose hydration failed while the DB connection stayed healthy previously proceeded to sync and could wipe persisted saved jobs; sync now aborts (`postgresHydrated` re-check → throw → `in_memory_fallback` → 503 fail-closed).
- **Conventions/nits**: freshness doc comment corrected (Lever payloads only; Greenhouse header-only bodies remain unenforceable), duplicated step comment renumbered, second consent-gate test added (tailoring LLM path denies on revoked consent).
- **Independent verification**: verifier agent re-read all fixed code paths and concluded **ALL FIXES VERIFIED** (replay bypass dead — pre-check precedes both schemes; dedup keys collision-free across users/events; tx uses `tx` everywhere with hydrate outside; consent ordering is the safe one; no store serialization leaks). One residual 🟡 found was fixed immediately (hydrate-failure abort above).
- **Verification**: API suite **152/152** · 4/4 suites · tsc clean · lint 0/0 · build 5/5.

---

## 6. P1 Competitive Wave (Nov 2026 — Interview Prep, Networking CRM, Trust Score, Proactive Loop, Mobile Parity — `VERIFIED`)

- **Interview Prep** (`interview-service.ts`): STAR stories with suggestions derived from verified metrics-bearing claims; deterministic behavioral + job-derived question bank; turn-based mock coach with deterministic rubric (STAR completeness, specificity against verified claims, structure) and consent-gated AI feedback with zero-fabrication prompts.
- **Networking CRM** (`network-service.ts`): contacts, referral pipeline (draft→sent→replied→accepted/declined terminal fork), locale-aware outreach drafts (deterministic-first, AI-refined only with consent), vouch matches from verified claim orgs.
- **Trust score** (`computeTrustScore`): posting-tampering flags, expiry, staleness, salary opacity, unknown source → trusted/review/flagged + reasons on every job fit; rendered on web job cards + fit sheets and mobile job cards.
- **Proactive loop** (`digest-service.ts`): daily push digest (new strong matches, follow-ups due, upcoming interviews) with overnight-safe quiet hours; production-correct DB-backed candidate enumeration + durable `lastDigestSentAt`; en/ar/es email template exported; bearer-guarded digest route run hourly by a `vercel.json` schedule (one digest a day per candidate, sent to phones outside their local quiet hours).
- **Consent enforcement** (`ensureDataProcessingConsent`): GDPR Article 6 gate on every processing endpoint incl. new AI paths — §4 launch blocker closed; erasure + export extended to all 6 new tables.
- **Web**: Interview Prep + Networking pages, trust badge/cards, always-visible reminders strip, notification preferences (digest/push/overnight quiet hours), DirectionProvider at root (systemic RTL keyboard-nav fix), 8 new vendored base-vega primitives (stepper/timeline/alert-dialog/kbd/meter/combobox/number-field/dot-pattern — composer rejected: 60 KB rich-text stack), i18n en/ar/es lockstep (723 keys).
- **Mobile**: Career hub (Copilot/Claims/Import/Preferences segmented tabs — 5-tab nav preserved), claims verify/reject via bottom-sheet, preferences editor (full-schema PUT), push token auto-registration, consent card (optimistic-then-revert), trust badge on job cards.
- **Component sourcing (license-verified)**: shadcn/ui official (MIT), coss UI Composer/Meter/Combobox/NumberField (MIT, Base UI-native — light items vendored), Magic UI DotPattern (MIT); Aceternity rejected (no OSS license), Tailark skipped (pricing-gated), bundui reference-only. See DECISIONS.md D-05.
- **Independent code review**: REQUEST-CHANGES verdict → all 4 P1s fixed (GDPR erasure/export coverage, contact/referral deletion persistence, draft durability, cold-lambda digest enumeration) + 8 P2/P3s; re-gated.
- **Final verification**: `pnpm test` 4/4 suites (api 205/205), `tsc --noEmit` clean ×4 (web/mobile/extension/api), `pnpm lint` 0/0, `pnpm build` 5/5, extension chrome zip OK, migration 0018 applied to dev DB.

---

## 7. Full-Spectrum QA Crew Round (Nov 2026 — 4-agent cavecrew review — `VERIFIED`)

Four independent reviewers over `main..HEAD` (security/authz, data-integrity, frontend/a11y/RTL+i18n, test-quality), all findings fixed or triaged, gate re-run green.

- **Wave 1 (security + data)**: 2🔴 11🟡 13🔵 1❓ → fixed 🔴🔴 (startMockSession dangling applicationId poisoned interview_session FK → permanent 503: ownership guard + 50-session cap; hydrate clobbered a pre-hydration PUT to notificationState: untouched-default merge guard) and 🟡s (consent+rate-limit on /interview/stories + /interview/mock; question string .max(500); push-token hijack → 409; /reminders store-only (was running full job-fit); lastDigestSentAt NaN guard; partial Expo delivery advances dedup window; cron bearer compared via sha256 digests).
- **Wave 2 (frontend + tests)**: 11🔴 21🟡 16🔵 1❓ + 0🔴 10🟡 6🔵 2❓ → fixed all 🔴s (copilot-tab hardcoded EN ×6 → `nextjob.mobile.copilot.*`; import-summary ar/es interpolation mismatch; preferences retry/currency/a11y labels; notifications-card dead aria-labelledby + RTL arrow; network deleteDesc {{name}} + error banner role=alert + DashboardHeader h1) and top 🟡s (voice-support hydration guard, speech instance guards + mic-denied surfacing, practiced label includes question, trust/vouch tooltips focusable, plurals for 5 count keys ×3 locales, consent error+retry, mobile switch labels).
- **Coverage added**: session FK-guard 404 + cap eviction; push-token cross-user 409; digest newMatches contract.
- **Triaged, not fixed (documented)**: concurrent per-user sync serialization (single-process model, Redis-class future work — see D-04); steps 8-13 DB round-trip tests need with-env scratch pattern; quiet-hours UTC-only (per-user timezone = product decision); digest/push default-on (privacy default review); ARAI plural grammar beyond added variants.
- **Final gate**: 208/208 api tests (+3 coverage), 402/402 monorepo, lint 0/0, tsc ×4 clean, build 5/5. Commits: 1f882b0a, 5812f369.

## 12. §3 P2-7 + §3 P2-11 Wave (Nov 2026 — feat/premium-homepage — `VERIFIED`)

- **§3 P2-11 visa-sponsorship filters**: `sponsorshipOnly` existed server-side but the web filter bar never exposed it — Toggle added (parsers, params builder, reset, hasActiveFilters) + "Visa sponsorship" card badge. API-verified: all=15 → filtered=13, every result `sponsorshipAvailable=true`.
- **§3 P2-7 salary comp analysis**: `GET /jobs/comp-analysis` (deterministic, store-only): dominant-currency bands from saved+applied postings (min/median/max over band midpoints; other currencies and salary-less postings counted as skipped, never converted or guessed), top-5 per-role ranges, honest below/within/above classification of the candidate's stated salary preference, leverage points from verified metric-bearing claims. `SalaryInsightsCard` in Find Jobs (react-query, ≥2 postings threshold, en/ar/es). 4 service tests. The AI negotiation coach stays deferred: the deterministic sheet already delivers the leverage evidence; wiring an LLM refinement would replicate the NW-01 consent-gated pattern (zero-fabrication prompt + null-on-failure) — noted as optional follow-up. Browser-verified: market min/median/max tiles, per-role bands, verified leverage list rendering.
- **Final gate**: lint 0/0 (no-explicit-any at error) · tsc ×4 clean · api 228/228 (4/4 suites) · web build green.

## 11. §3 P2-8 Follow-up Automation (Nov 2026 — feat/premium-homepage — `VERIFIED`)

- **Stage-aware heuristics**: `scheduleFollowUpForStage` replaces the fixed +7d — Confirmed → +7d status inquiry; Interview → interview date +2d when scheduled, else +5d; Submission Uncertain → +2d verify; terminal stages (Offer/Rejected/Withdrawn/Failed) clear the reminder. Wired into `recordApplicationSubmission` (after the status flip — the naive placement ran while the status was still pre-submission) and `transitionApplicationStatus`, so webhook-driven stage changes schedule identically.
- **Localized drafts**: `GET /applications/follow-up-template?applicationId&locale` returns a deterministic interpolated draft (role/company/locale-formatted submission date, `[Your name]` signature) in en/ar/es per stage (status inquiry / thank-you note / receipt verification). RemindersStrip shows a localized stage badge and a copy action putting subject+body on the clipboard — the candidate sends it themselves; the system never sends.
- **Tests**: 5 service tests (stage boundaries incl. scheduled-interview math, stage mapping in reminder payload, template interpolation + en/ar/es, cross-user 404, re-arm constant).
- **Final gate**: lint 0/0 · tsc ×4 clean · api 224/224 (4/4 suites) · web build green · browser-verified E2E: guest app confirmed → `follow-up-template` returns `confirmed || "Following up on my Senior Full-Stack Engineer application"` (data survived dev-server restart via Postgres durability — QT-04 in action).

## 10. D-02 Closure + AI-Use Disclosure Toggle (Nov 2026 — feat/premium-homepage — `VERIFIED`)

- **D-02 debt closed**: the last 5 `no-explicit-any` warnings migrated — 3 unnecessary `as any` casts on typed i18n keys dropped (`plan.${BillingPlan}.name` decomposes into existing billing:plan.* keys; casts were no-ops) and the AI security-test mock fully typed (`vi.fn<(args: { prompt?: string }) => Promise<…>>` per `require-mock-type-parameters`). Rule flipped to **error** in `tooling/oxlint/src/base.ts`; CONSTITUTION.md debt registry updated. lint 0 warnings / 0 errors.
- **§3 P2-10 AI-use disclosure on exports**: `aiRefined` provenance persisted (AI-refinement path writes the flag onto the stored document; sync mirrors it into `evidence_traceability` JSONB — no migration needed; hydration restores it). `POST /tailoring/export` accepts `includeAiDisclosure`; when the document actually was AI-refined, exports (json field `aiDisclosure`, docx paragraph, pdf_html footer section) append a localized en/ar/es disclosure — AI drafted from the candidate's own verified claims, every statement reviewed and approved before sending. Deterministic documents never disclose. Web: `DropdownMenuCheckboxItem` in the export menu (default on — honest by default), `document_exported` event carries the choice. 3 service tests. Browser-verified: checkbox renders checked; deterministic guest doc exports with no disclosure (toggle alone fabricates no provenance).
- **Final gate**: lint 0/0 · tsc ×4 clean · tests 4/4 suites (api 219/219) · web build green · governance 25/25.

## 9. §2 P2 Optimistic UI Wave + §3 P2 Analytics & Guest Onboarding (Nov 2026 — feat/premium-homepage — `VERIFIED`)

- **find-jobs → TanStack Query** (19aad96d): filters-keyed `useQuery` (debounced key, `initialData` + `refetchOnMount: "always"` for cold-start store hydration, keep-previous placeholder) replaces the hand-rolled abort/debounce fetch machinery. Save toggle flips optimistically in the query cache, reconciles with the server's `{ isSaved }` truth, rolls back on failure. Query errors derive at render (no effect-setState per oxlint react/set-state-in-effect); mutation errors stay event-driven. Browser-verified: instant save/unsave flip, no error banners.
- **career → TanStack Query + lazy import dialog**: `useQuery` for workspace data; verify/manual-claim mutations patch the returned claim into the cache (server truth) and background-invalidate to reconcile counterparts ("edit" also archives the conflicting claim server-side); preferences save applies typed values optimistically and reconciles with server-enforced defaults. Import modal extracted to `career-import-dialog.tsx`, `next/dynamic`-loaded on first open (stays mounted after first load so Radix exit animations survive). Browser-verified.
- **applications** (1fb42619): `VisualDiffViewer` (600-line tree) `next/dynamic`-split out of the route chunk with spinner fallback; statement accept/edit/reject patches the returned `TailoredDocumentItem` in place instead of blocking on a full refresh, background refresh reconciles payload-hash side effects. State-machine transitions deliberately stay server-confirmed (human-gate integrity, documented).
- **Pipeline analytics (§3 P2-9)**: `GET /applications/analytics` computes deterministic store metrics — cumulative reached-stage funnel (captured/prepared/submitted/interview/offer; events truthful for interview/offer), avg submission→first-response days over answered applications, ghost rate (silent past 14-day `GHOST_WINDOW_DAYS`). `PipelineAnalyticsCard` (react-query, house chart stack, en/ar/es) beside PipelineChart; dedicated analytics error copy. 3 service tests incl. window boundary + cross-user isolation. Browser-verified (funnel + stat tiles).
- **Guest onboarding (§3 P2-12)**: `POST /api/nextjob/guest/preview` (pre-auth, before `enforceAuth`) — deterministic cross-reference of pasted job description + resume text: matched keywords (posting's own casing preserved), emphasized-but-missing requirements, match %, proven bullets copied verbatim from the visitor's resume (zero fabrication). In-memory only, no persistence, no AI, no consent needed. `enforceGuestIpRateLimit` (10 req/10 min per X-Forwarded-For IP, bounded map). `/preview` marketing page: two pastes + instant honest fit report + Start-free CTA (en/ar/es). Browser-verified E2E (100% match case + brand casing "TypeScript" preserved).
- **Test-mock reconciliation**: 3 middleware-mocking test files (extension-bundle, job-capture, quota-enforcement) needed the new `enforceGuestIpRateLimit` pass-through — caught by full-suite run, fixed, all green.
- **Final gate**: `pnpm test` 4/4 suites (api 216/216, shared 63, auth 30, billing 104) · lint 0 errors (5 known D-02 warnings) · tsc ×4 clean · web build green · guest-preview tests 3/3 · analytics tests 3/3. Commits: 19aad96d, career wave, 1fb42619, analytics, guest preview, mock fix.

## 8. Premium Homepage Wave (Nov 2026 — feat/premium-homepage — `VERIFIED`)

Ledger-narrative homepage rebuild (approved design system: entry chapters, Fig minis, 2-glow budget, dark act) plus workspace data charts and dashboard consistency pass.

- **Commits**: d68df2e4 (premium homepage + verified-ledger illustration system), 4243f0d4 (homepage typography → app sans system), c752cead (stock emerald theme values restored), e531f953 (header/footer polish + homepage audit fixes), 8130847d (dashboard consistency — headers, skeletons, tokens), 1ba43471 (real data charts in workspaces, shadcn chart stack), a63dec2b (code-review fixes on charts/marketing), 56a2732c (hero glow horizontal clip → scrollWidth fix).
- **Brass accent hardening** (closes the open light-mode P1): homepage accents previously used `text-secondary dark:text-primary`, which is invisible in light mode under any stock `NEXT_PUBLIC_THEME_COLOR` (e.g. emerald defines `--secondary` as a near-background gray; only the ink theme makes `--secondary` brass). Introduced fixed brand tokens `--brass: oklch(0.66 0.1 78)` / `--brass-bright: oklch(0.72 0.1 80)` in `packages/ui/shared/src/styles/globals.css` (NOT theme-scoped — marketing identity must not follow the app theme config) and swapped all 20 accent sites across 9 homepage files (kickers, headline accent, seal, receipt trace, step badge, Fig minis incl. SVG strokes, RadialGlow wash, final-CTA rings/drop-shadow). `Badge variant="secondary"` chips intentionally unchanged (neutral shadcn chip). Pixel-identical under the ink config; brass preserved under every other config.
- **Verification**: lint 0 errors (5 known D-02 warnings) · `pnpm typecheck` exit 0 ×4 · web build green · live dev server: `text-brass`/`--color-brass` utilities confirmed in served HTML + compiled CSS (`--brass: #b48a46`), light- and dark-mode screenshots of hero + full page reviewed (brass visible on paper and on ink; dark act intact; blank full-page bands are inView animations, not regressions).

## 4. Engineering Constitution Session (Nov 2026 — `VERIFIED`)

Implemented the project-specific AI Engineering Constitution (`CONSTITUTION.md`) with automated enforcement. Zero new dependencies; no app behavior changed; existing uncommitted user files (`.zcode/`) untouched.

### Baseline (recorded before any change)

| Gate                              | Result                                                                                 |
| --------------------------------- | -------------------------------------------------------------------------------------- |
| `pnpm format`                     | ❌ 17 committed files unformatted (pre-existing → debt D-01, not touched)              |
| `pnpm lint`                       | ✅ 0 warnings, 0 errors                                                                |
| `pnpm test`                       | ✅ 349/349 (api 152, auth 30, shared 63, billing 104)                                  |
| tsc ×4 (api/web/mobile/extension) | ✅ clean (web: 5 stale `.next/types` artifacts only — healed via `next typegen`, D-07) |
| `SKIP_ENV_VALIDATION=1 db:check`  | ✅ pass (no live DB needed)                                                            |

### Controls implemented

- **Secrets scanner** (`tooling/scripts/src/secrets.mjs` + path-scoped allowlist): staged-files mode for lefthook, `--all` for CI; patterns for AWS/GitHub/Slack tokens, provider keys (incl. legacy `sk-`), Google keys, credentialed DB URLs (incl. password-only), private keys, generic long-secret assignments (underscore names, unquoted values, env-read exclusion). Allowlist: 5 dated entries — 3 localhost placeholder URLs (`.env.example`, README, turbo generator template), Firebase client key in `google-services.json` (public by design), `BETTER_AUTH_SECRET` example placeholder in `apps/web/.env.example` (verified to differ from the live secret).
- **Conventional Commits hook** (`tooling/scripts/src/commit-msg.mjs`): wired as lefthook `commit-msg`; Merge/Revert/fixup/squash exempt.
- **Governance drift detector** (`tooling/scripts/src/governance.mjs` → `pnpm verify:governance`): required files, constitution path references, enforcement wiring (hooks/scripts/CI steps). First run caught 2 real drifts (brace-glob path in constitution text; stale CI-step regex) — both fixed; now 22/22.
- **CI hardening** (`.github/workflows/tests.yml`): `permissions: contents: read`; new steps Typecheck / DB migration check / Secrets scan / Governance.
- **Lint enforcement**: `typescript/no-explicit-any` = warn (5 pre-existing sites → D-02; error on debt-zero per baseline-gated decision).
- **Typecheck gate**: root `pnpm typecheck` (api, web, mobile, extension — all baseline-clean).
- **Docs**: `CONSTITUTION.md` (12 sections incl. debt registry D-01..D-07), AGENTS.md pointer block, `.github/PULL_REQUEST_TEMPLATE.md` risk-tier checklist, TASKS.md §Engineering Constitution Matrix (CT-01..08).

### Verification (actually executed)

- Hooks without commits: commit-msg valid `feat(nextjob): …` exit 0 / invalid exit 1 / `Merge` exit 0 / UTF-8-BOM-prefixed valid subject exit 0. Scanner: planted fixtures detected (`sk-proj-…`, unquoted `JWT_SECRET=…` → exit 1); clean file exit 0; full-repo 1663 tracked files clean; oversized files now reported (not silently skipped).
- Post-change gates vs baseline: lint 0 errors (+5 expected warnings from the new rule, sites pre-existing) · typecheck 0 errors (after `next typegen`) · **tests re-run post-change: 349/349** (api 152, billing 104, shared 63, auth 30) · governance 24/24 · `db:check` pass · format back to the 15 pre-existing files (session files self-formatted).
- Workflow YAML parsed successfully with `node_modules/yaml` (9 steps, secrets/governance ordered first so they run even while D-01 format debt fails the Format step).
- Independent `code-reviewer` agent pass on the full diff — verdict "Request changes" (0 critical / 2 high / 6 medium / 9 low). All fixed:
  - 🔴 D-01 vs CI contradiction: format debt (verified real content drift against the git index, not CRLF) would have made the new CI gates unreachable → secrets/governance steps reordered before Format.
  - 🔴 Secret patterns missed underscore names (`JWT_SECRET=`) and unquoted values → name-suffix matching + optional quotes.
  - 🟡 `git ls-files -z` (non-ASCII path safety), >1MB skip warnings, allowlist `until` review dates + governance validation of allowlist entries, root-doc path references (`TURBOSTARTER_INTEGRATION.md`) covered, legacy `sk-`/`gho_…`/`AIza` patterns added, env-var-read false positives excluded, overclaimed enforcement cells relabeled as convention-enforced, exact package.json script keys, commit-msg script asserted in lefthook wiring, `.pem/.key/.p12` hook glob, no-args usage exit 2, BOM handling.
  - Two new allowlist entries justified and dated: `apps/mobile/google-services.json` (Firebase client key, public by design) and `apps/web/.env.example` (placeholder secret, verified to differ from the live local value).
  - Not fixed (accepted): pre-existing lefthook `parallel: true` staging race (upstream default); tooling config packages not covered by typecheck.

### Second review pass (pass-2 — verdict: Approve)

All 17 pass-1 fixes verified present. New findings resolved: CI `Format` step set `continue-on-error: true` (debt-linked, removal instruction in D-01) so Lint/Typecheck/DB/Test stay live; password-only DB URLs (empty username before the password) now match; `secret|token|key|password` line prefilter guards the generic pattern against quadratic worst case; governance rejects expired allowlist `until` dates; documented `?? `-fallback false negative; lefthook dotfile note (CI backstop); allowlist count corrected in controls summary.

### Remaining gaps / approvals needed

- D-01: RESOLVED 2026-11-16 — the P1 wave (#315) included a workspace-wide oxfmt pass; format green on 1282 files; CI continue-on-error bridge removed.
- D-02: 5 `any` warnings (machine count from `pnpm lint`) to `unknown`-migrate before flipping rule to error.
- D-03..D-07: documented, require user decisions (CSP design pass, shared rate-limit store, release automation, oxlint upgrade for enum/class bans, stale-typegen gotcha is self-healing).

## 13. Production-Readiness Programme (Nov 2026 — merged to `main` 2026-11-20)

Plan: M0–M8 (data integrity, security, product completeness, design system, UX, performance and observability, tests, docs). Each milestone was split into small PRs, each stacked on the one before it (base = the branch below). Every PR passed the gates (format, lint, typecheck, unit and integration tests, governance, secrets, `db:check`, build) and an adversarial Codex review until Codex approved. Findings and fixes are listed in each PR. All of it is merged to `main` (squash merges through `scripts/merge-pr.sh`, owner-authorized), in this order:

#316 → #336 → #337 → #338 → #339 → #340 → #342 → #343 → #344 → #345 → #346 → #347 → #348 → #350 → #352 → #353 → #354 → #357 → #358 → #359 → #360 → #362 → #363 → #364 → #369 → #367 → #368 → #370 → #371 → #372 → #373 → #374 → #375 → #376 → #377 → #378 → #379 → #380 → #381 → #382 → #383 → #384 → #386 → #387 → #388 → #389 → #390 → #391 → #392 → #393 → #394 → #395 → #396 → #397 → #398 → #399 → #400 → #401 → #403 → #405 → #406 → #407, then #408 (Dependabot) and #417 (docs). #314 was closed as superseded by #336.

Numbers missing from that chain (#341, #349, #351, #355, #361, #365, #366, #385) are issues, not PRs; see the follow-ups below.

| Milestone                        | PRs                         | What it fixes                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0.1 security hotfix             | #336                        | AI cost bounds, unguarded routes                                                                                                                                                                                                                                                                                                                                                   |
| M1 data integrity                | #337–#344                   | Request-scoped workspace from PostgreSQL instead of per-process memory; optimistic version guard; fields that were lost now persist; captured jobs private to their owner; no sample listings in production; indexes; erasure only on confirmed deletion                                                                                                                           |
| M2 security and cost             | #345–#357                   | No model calls for guests; shared Postgres rate limits; HMAC receipts with rotation; recorded employer confirmation; explicit consent; enforced CSP (nonce where dynamic); status/errors/secrets/webhooks/CI hardening; dependency advisories; a body-limit regression that failed every DELETE                                                                                    |
| M3 product                       | #358–#364, #367, #369, #370 | Reusable answers and AI import; contact details for autofill; extension submit reporting and honest UI; real `.docx` and print-to-PDF; digest in local time and language, hourly, once a day per phone; digest by email (opt-in); a Today page; conversational updates in en/ar/es that invent nothing; Unicode-aware PII redaction                                                |
| Security (found during M3)       | #368                        | Credential forms post, so a pre-hydration submit cannot put passwords in the URL                                                                                                                                                                                                                                                                                                   |
| M4 design system                 | #371–#373                   | Warning token and one meaning per status color (4.5:1 enforced by a test); one brand (light/dark only); template residue removed; social cards per locale; RTL fixes in the shared components (guarded by a test); one caption size; card titles as headings; DESIGN.md matches the shipped theme                                                                                  |
| M5 UX                            | #374–#376                   | Page-level loading and error states; no nested cards; a compact fit label; accessible names for toggles and toggle groups                                                                                                                                                                                                                                                          |
| M6 performance and observability | #377–#378                   | Sentry and analytics carry the user id only (no IP, cookies or email); lazy-loaded charts; pooler-safe database option; structured JSON logs through pino                                                                                                                                                                                                                          |
| M7 tests                         | #379, #381, #382            | Tests for the auth, admin, permission and membership guards; Stripe and Lemon Squeezy webhook signature checks; Playwright journeys (state checked after a reload) and 44 axe scans (WCAG 2.2 A/AA, en/ar, light/dark) against a production build; setup refuses a database whose name lacks `test`/`e2e` unless overridden (see below)                                            |
| Fixes found by the new tests     | #382, #383                  | Find Jobs showed the page-load list after a filter change (stale saves); every serious axe finding (nested sidebar button, logo label-in-name, missing label, invalid <dl>, contrast, pricing features for screen readers); router.refresh() remounted the whole app because memo-wrapped client components get a new lazy reference in each RSC payload (#355), guarded by a test |
| Arabic and plurals               | #384, #387                  | Auth pages translated (#351); organization, admin and billing namespaces translated; every Intl.PluralRules category for every plural key, guarded by a test                                                                                                                                                                                                                       |
| M5 UX (continued)                | #386, #389, #395, #400      | Applications detail in a bottom sheet on small screens, driven by ?id (deep links, back/forward), focus returned to the row; one InlineNotice for the workspace notices (#389); marketing header and FAQ fixes (#395); a plans section on the homepage (#400)                                                                                                                      |

### Owner decisions and follow-ups

- Run `db:migrate` in production for migrations 0019–0026 (added by this stack; additive, each reviewed in its PR).
- Deploy check: `vercel.json` now uses an hourly Vercel Schedule for the digest (M3e). If the project rejects schedules, restore the `crons` entry.
- Set `RECEIPT_HMAC_SECRET`, `CRON_SECRET` and, for ATS status webhooks, `GREENHOUSE_WEBHOOK_SECRET` / `LEVER_WEBHOOK_SECRET` (see `apps/web/.env.example`).
- Open follow-up issues: #366 (the Workday and LinkedIn Easy Apply code is in #398; a person still checks a real posting of each site), #418 (epic acceptance checks without recorded evidence: screenshot matrix, keyboard-only journey, bundle sizes, the remaining webhook verifier tests, an e2e run in CI), #341 (stored sample listings), #335 (legal text). Fixed: #355 (#383), #351 (#384, #387, #391), #385 (#392), #361 (#393), #349 (#394, #399), #365 (#396, #397, #401; checked on Android in en and ar in #405), #402 (#406).
- Done after the table: one `InlineNotice` for the workspaces' notices (#389; the headers already shared `DashboardHeader`, so no `WorkspaceShell`), and the wordmark outlined from Geist (M4d).
- Mobile: Android builds no longer use the template Firebase file (#403; a real `google-services.json` is an owner item), the app starts without RevenueCat keys (#405), Arabic lays out right to left (#406), and layout fixes from the first Android run (#405, #407).
- Not done yet: a native-speaker review of the Arabic strings, and a features-section redesign beyond #395 and #400.
- Running the e2e suite: see the How to run section of #382. In CI it runs on PRs labelled `e2e` or `e2e-web` (`.github/workflows/e2e-web.yml`, Chrome/Firefox/Safari). The suite migrates, seeds users and writes a fixture listing to `DATABASE_URL`, so point it at a disposable database whose name contains `test` or `e2e`. `E2E_ALLOW_DATABASE_WRITES=1` disables that check and lets it write to whatever `DATABASE_URL` names: never use it with a production or shared database.

## 14. QA and Polish Programme (2026-11-21 to 2026-11-23, merged to `main`)

Owner request: a full QA review with Codex across every aspect (landing page, motion, video, images, UX/UI, performance, security, mobile, extension), fixed until the product is polished. Free tools only (SVG/CSS, real UI screenshots, HyperFrames). Product direction: "product-led Ink & Paper". Every PR went through the merge gate (`scripts/merge-pr.sh`, `verify` and `secrets-history` green on the head SHA) with a recorded review from a different vendor (Codex where available, otherwise an independent Claude review the owner accepted in writing). Details and findings are on each PR.

| Area                 | PRs                                            | What changed                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Landing page         | #420, #421, #454, #458                         | Footer no longer says "Systems degraded"; homepage rebuilt around the product flow (hero, how it works, guarantees, plans, FAQ, close); a plain note that landing screens use sample data; a 30-second example film in en, es, ar                                                                                                                                                                                                                                                      |
| Shared UI            | #425, #442, #446, #449, #450, #451             | Shared components refreshed to shadcn 4.23; status tokens instead of palette colors (with a check); dashboard skip link; copy button for the full receipt hash; Ctrl/Cmd+K page switcher; job preferences as chips (fixed a bug that split locations containing commas)                                                                                                                                                                                                                |
| Career import        | #447, #448, #436                               | Drag and drop a resume; PDF and Word text extraction in the browser (lazy-loaded, zip-bomb preflight); a cap on facts one import can create                                                                                                                                                                                                                                                                                                                                            |
| Mobile and extension | #422, #428                                     | QA audit fixes; the extension relays only NextJob endpoints from content scripts                                                                                                                                                                                                                                                                                                                                                                                                       |
| Performance          | #429                                           | Four dashboard pages stream their skeleton                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Security and data    | #426, #427, #434, #435, #438, #439, #463       | No red banner on a consent refusal; Lever webhooks verified as Lever documents them and each token honored once; workspace version read before the data it protects; evidence and claim links survive reloads; preference lists bounded; follow-ups from the Codex post-merge reviews                                                                                                                                                                                                  |
| Billing              | #433, #440, #445, #452, #455, #461, #462, #464 | Stripe API version pinned, then moved with Stripe SDK 23.2 to `2026-11-18.endive` (tested in Stripe test mode: checkout with trial, portal cancel, 19 webhook deliveries); Starter price ids read from `NEXT_PUBLIC_STRIPE_PRICE_STARTER_MONTHLY` / `_YEARLY`; the leftover `50OFF` offer removed; no crossed-out price built from a daily or weekly rate; "Cancels on" date (migration `0027`, `subscription.cancel_at`); signature tests for the Superwall, Polar and Dodo verifiers |
| Dependencies         | #408, #423, #431, #460                         | Minor and patch updates; i18next 27 with react-i18next 18; 12 Dependabot alerts dismissed with reasons, 14 transitive ones triaged in #424                                                                                                                                                                                                                                                                                                                                             |
| i18n and governance  | #441, #457                                     | Spanish for the new strings plus an `i18n-parity` governance check (every new string needs en, es and ar); a check that every declared env variable is documented                                                                                                                                                                                                                                                                                                                      |
| Docs                 | #417, #419, #459                               | Policy for Codex deciding `--policy-ok`; runbooks for the owner-only steps                                                                                                                                                                                                                                                                                                                                                                                                             |

### Found and deliberately not done

- Pricing: the other paid plan variants still carry price ids from another Stripe account; only Starter is wired to the environment. The owner creates the live products and ids, or removes the variants.
- The local database was not running during the live walkthrough, so save paths were checked by tests, not in the browser.
- Greenhouse webhooks still carry no timestamp in their scheme, so freshness cannot be enforced for them (Lever was fixed in #435).

Also known and not done outside the owner list: no browser check of the save paths against a running database, and no replay-freshness check for Greenhouse webhooks (see above).

### Owner-only items still open

See [`docs/runbooks/owner-actions.md`](./docs/runbooks/owner-actions.md): production `db:migrate` (includes `0027`), production secrets and Sentry DSN, live Stripe price ids, #413 RevenueCat device test, #335 legal text (Arabic missing), #341 sample listings decision, #366 real Workday and LinkedIn page checks, and GitHub Actions billing. While Actions is billing-blocked, CI runs only inside a short public window, each one with the owner's approval and a clean full-history gitleaks scan first.
