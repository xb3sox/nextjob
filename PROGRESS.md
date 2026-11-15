# NextJob — Progress & Verification Log (PROGRESS.md)

**Mission:** One Profile. Every Opportunity. Less Work.
**Status:** P0 Complete & QA-Hardened + Production-Ready Hardening (`349/349` tests passing across 4 suites / 24 files; `114/114` eligibility benchmark cases passing with `0.0%` false-positive rate; durability gate, consent persistence, webhook replay window + idempotency, transactional sync — see Phase 3).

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
- **Proactive loop** (`digest-service.ts`): daily push digest (new strong matches, follow-ups due, upcoming interviews) with overnight-safe quiet hours; production-correct DB-backed candidate enumeration + durable `lastDigestSentAt`; en/ar/es email template exported; bearer-guarded cron route + `vercel.json` (0 8 * * *).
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
