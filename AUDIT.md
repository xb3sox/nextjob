# NextJob System & Architecture Audit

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

| Priority | Area                          | Action Items                                                                                                                                             | Status   |
| :------- | :---------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------- | :------- |
| **P0**   | **Data Integrity**            | Persist career, tailoring, and application mutations to Postgres via `syncUserWorkspaceWithPostgres`.                                                    | Resolved |
| **P0**   | **Approval vs Submission**    | Split `Needs Approval` (**Approve & Open** -> `Ready`) from `Ready` (**Confirm Submitted** -> `Confirmed`) and block unapproved/unsubmitted transitions. | Resolved |
| **P0**   | **Extension Gateway**         | Support dynamic API URL configuration in `apps/extension` for non-local environments.                                                                    | Open     |
| **P1**   | **RTL & i18n Polish**         | Use logical spacing (`ps-*`, `pe-*`, `text-start`, `rtl:space-x-reverse`) and `en`/`ar`/`es` localization across core web workspaces and UI primitives.  | Resolved |
| **P1**   | **Dead Code Cleanup**         | Remove orphaned dashboard prototypes, unused career subcomponents, and unused UI primitives.                                                             | Resolved |
| **P1**   | **Docs Alignment**            | Sync `README.md`, `PROGRESS.md`, `TASKS.md`, `DECISIONS.md`, `AUDIT.md`, and `TURBOSTARTER_INTEGRATION.md` with the 3-workspace flow and current routes. | Resolved |
| **P2**   | **Optimistic UI & Splitting** | Add optimistic TanStack Query mutations and `next/dynamic` lazy-loading for heavy dialogs where needed.                                                  | Open     |
