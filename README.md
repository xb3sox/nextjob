# NextJob

> **One Profile. Every Opportunity. Less Work.**
>
> NextJob is a proprietary, evidence-backed AI career and job application platform. It merges verified domain intelligence engines with the enterprise-grade **TurboStarter** monorepo architecture.

---

[![Node.js](https://img.shields.io/badge/node->=%2024.0.0-brightgreen.svg)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-12.4.1-orange.svg)](https://pnpm.io/)
[![Next.js](https://img.shields.io/badge/Next.js-16.4-black.svg)](https://nextjs.org/)
[![Turborepo](https://img.shields.io/badge/Turborepo-2.x-blue.svg)](https://turbo.build/repo)
[![License: Proprietary](https://img.shields.io/badge/License-Proprietary-slate.svg)](#license)

---

## Table of Contents

- [Overview](#overview)
- [Core Capabilities](#core-capabilities)
  - [1. Find Jobs & Fit Analysis (`/dashboard/jobs`)](#1-find-jobs--fit-analysis-dashboardjobs)
  - [2. Applications Pipeline & Tailored Resume Studio (`/dashboard/applications`)](#2-applications-pipeline--tailored-resume-studio-dashboardapplications)
  - [3. My Career Profile (`/dashboard/career`)](#3-my-career-profile-dashboardcareer)
  - [4. Multilingual & RTL Support (`en`, `ar`, `es`)](#4-multilingual--rtl-support-en-ar-es)
- [Architecture & Monorepo Structure](#architecture--monorepo-structure)
- [Guiding Principles & Engineering Standards](#guiding-principles--engineering-standards)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Installation](#installation)
  - [Environment Configuration](#environment-configuration)
  - [Database Setup & Migrations](#database-setup--migrations)
  - [Running Applications](#running-applications)
- [Available Commands](#available-commands)
- [Testing & Benchmark Verification](#testing--benchmark-verification)
- [Documentation Index](#documentation-index)
- [Security, Privacy & Compliance](#security-privacy--compliance)
- [License](#license)

---

## Overview

NextJob is designed to solve the critical pitfalls of modern job hunting: fabricated AI resumes, messy application tracking, privacy leaks, and opaque screening criteria.

Instead of generic LLM text generation, NextJob implements:

- **Zero-Fabrication Tailoring**: Output statements strictly derive from user-verified career claims (`confidence >= 0.8`).
- **Deterministic 10-Dimension Eligibility**: Evaluates candidate eligibility _before_ match scoring, maintaining a **0.0% false-positive rate** on benchmark test sets.
- **Cryptographic Submission Receipts**: SHA-256 payload hashes bind every application document and submission state, preventing silent overwrites and unauthorized updates.
- **Privacy-First Data Architecture**: Full PII redaction on ingest, explicit approval gates for sensitive attributes, and GDPR Article 17/20 data portability and erasure compliance.

**Status (2026-11-23):** the planned features are built and QA-polished. Not yet launch-ready: the remaining launch steps are owner-only (production migration, secrets, live Stripe price ids; paid checkout works only for the Starter plan until then; device test, legal text). Two smaller known gaps are listed in [`PROGRESS.md`](./PROGRESS.md) §14 and [`docs/runbooks/owner-actions.md`](./docs/runbooks/owner-actions.md).

---

## Core Capabilities

NextJob centers on three focused dashboard workspaces (while `/dashboard` redirects to `/dashboard/jobs` and `/dashboard/ai` redirects to `/dashboard/career`):

### 1. Find Jobs & Fit Analysis (`/dashboard/jobs`)

_Discovery, deduplication, and explainable match evaluation (`find-jobs-workspace.tsx`)._

- **Live Feed Sync & Filtering**: Connects to permitted public feeds (e.g., Remotive public API with resilient fallback) with SHA-256 fingerprint deduplication, keyword search, work mode toggles, eligibility filter, and saved-only filter.
- **Deterministic Eligibility Engine**: Evaluates 10 hard criteria (`location`, `work_authorization`, `sponsorship`, `license`, `certification`, `education`, `experience`, `skill`, `language`, and `clearance`) before match scoring.
- **Match Score Ring & Fit Breakdown Sheet**: Visual circular progress score on each role plus a slide-over Fit Breakdown Sheet detailing eligibility status, profile matches, met vs. missing requirements, and safe external posting links before preparing a tailored application.

### 2. Applications Pipeline & Tailored Resume Studio (`/dashboard/applications`)

_Two-step approval-gated submission pipeline and evidence-constrained resume diffing (`applications-workspace.tsx`, `visual-diff-viewer.tsx`)._

- **12-State Pipeline DataTable**: Filters across review/active/closed stages (`Saved`, `Preparing`, `Needs Approval`, `Ready`, `Submitting`, `Submission Uncertain`, `Confirmed`, `Interview`, `Offer`, `Rejected`, `Withdrawn`, `Failed`).
- **Two-Step Approve & Confirm Gate**: `Needs Approval` transitions via **Approve & Open** to `Ready` while opening the external posting; once submitted externally, **Confirm Submitted** opens a confirmation dialog to record a verified submission (`Confirmed`) and receipt (`POST /api/nextjob/applications/submit`). Unapproved transitions into `Ready` or unsubmitted transitions into `Confirmed` are blocked server-side.
- **Interactive `VisualDiffViewer`**: Inspects original-vs-tailored diffs via `CodeBlock` with copy controls and `Trace` provenance reasons, supporting bullet-level edit and reject actions that recompute SHA-256 document payload hashes in real time, alongside DOCX, Print-ready PDF/HTML, and JSON Resume exports.

### 3. My Career Profile (`/dashboard/career`)

_Single authoritative Career Graph, import staging, and job preferences (`my-career-workspace.tsx`, `career/*`)._

- **Quick-Add & Resume Import (`career-import-panel.tsx`)**: Inline conversational fact bar to propose new roles, skills, or achievements, plus a Plain Text and **JSON Resume v1.0.0** import modal.
- **Needs Review & Conflict Resolution (`claims-ledger.tsx`)**: Stages unverified imports and date/role conflicts for explicit candidate approval (`Approve`, `Edit`, `Dismiss`, `Keep Existing`, `Accept Update`), maintaining a verified Experience & Skills ledger eligible for tailoring.
- **Job Preferences (`work-preferences-form.tsx`)**: Validates target roles, locations, non-negative minimum salary floor, required work modes, work authorization countries, and visa sponsorship settings.

### 4. Multilingual & RTL Support (`en`, `ar`, `es`)

_First-class internationalization and bi-directional layout._

- Full English (`en`), Arabic (`ar`), and Spanish (`es`) localization across UI components and workspaces.
- Dynamic bi-directional document and layout rendering with `<html lang={locale} dir={getLanguageDirection(locale)}>`.
- Full Word processing bidi tags (`<w:bidi/>`) for exported DOCX files.

---

## Architecture & Monorepo Structure

NextJob is organized as a Turborepo monorepo powered by `pnpm` workspaces:

```text
nextjob/
├── apps/
│   ├── web/               # Next.js 16.4 App Router (React 19, RSC, Nuqs, Tailwind CSS)
│   ├── mobile/            # Expo Router & React Native cross-platform app
│   └── extension/         # WXT browser extension for autofill and ATS integration
│
├── packages/
│   ├── api/               # Hono RPC API modules (@workspace/api) mounted at /api/nextjob
│   ├── auth/              # Better Auth server, Drizzle adapter, session guards
│   ├── db/                # Drizzle ORM schema, PostgreSQL migrations, database seeds
│   ├── i18n/              # Bi-directional internationalization (English, Spanish, Arabic)
│   ├── ui/                # Cross-platform component library (web, mobile, shared)
│   ├── shared/            # Shared types, Zod schemas, logging, ID utilities
│   ├── storage/           # S3-compatible document and artifact storage client
│   ├── email/             # React Email templates and transactional senders
│   ├── flags/             # OpenFeature feature flag management
│   ├── analytics/         # PostHog analytics integration
│   └── monitoring/        # Sentry error tracking and performance monitoring
│
├── docs/                  # Comprehensive architecture, API reference, and user guides
│   ├── api/               # REST API reference documentation and OpenAPI specifications
│   └── user-guide/        # User-facing onboarding, applying, tracking, and privacy guides
│
├── tooling/               # Shared toolchains (oxlint, oxfmt, vitest, typescript)
├── DECISIONS.md           # Architectural Decision Records (ADRs) & competitor validation
├── TURBOSTARTER_INTEGRATION.md # Integration mapping & database migration guide
├── TASKS.md               # P0 implementation matrix & traceability backlog
└── PROGRESS.md            # Verification records, test results & benchmark logs
```

---

## Guiding Principles & Engineering Standards

1. **Proof Over Promises**: AI must never extrapolate or hallucinate experience, degrees, or metrics. Every fact generated in a resume maps back to a verified claim ID in the candidate's career graph.
2. **Deterministic Pre-Checks**: Machine learning ranks jobs only after deterministic Boolean rule filters ensure legal eligibility and mandatory requirements are satisfied.
3. **Payload Integrity**: Approval decisions are cryptographically bound to the SHA-256 hash of the exact document payload shown to the user.
4. **Tenant Isolation**: Every database record and API query enforces strict `userId` scoping with server-side validation (`enforceAuth` + `assertResourceOwnership`).

---

## Getting Started

### Prerequisites

- **Node.js**: `>= 24.0.0`
- **pnpm**: `^12.4.1`
- **Docker & Docker Compose**: For local PostgreSQL database services

### Installation

Clone the repository and install dependencies:

```bash
git clone https://github.com/xb3sox/nextjob.git
cd nextjob
pnpm install
```

### Environment Configuration

Copy the example environment configuration:

```bash
cp .env.example .env
```

Ensure the following minimal variables are configured in `.env`:

```env
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/turbostarter
PRODUCT_NAME=NextJob
URL=http://localhost:3000
DEFAULT_LOCALE=en
BETTER_AUTH_SECRET=your-secure-random-secret
```

### Database Setup & Migrations

Start the local database container and run migrations:

```bash
# Start PostgreSQL via Docker Compose
pnpm services:start

# Generate and apply Drizzle database migrations
pnpm with-env pnpm -F @workspace/db db:migrate
```

### Running Applications

Run all services in development mode:

```bash
pnpm dev
```

Or target specific applications:

```bash
# Web application (Next.js 16.4 on http://localhost:3000)
pnpm --filter web dev

# Browser extension (WXT Chrome development)
pnpm --filter extension dev

# Mobile application (Expo development server)
pnpm --filter mobile dev
```

---

## Available Commands

| Command               | Description                                                      |
| :-------------------- | :--------------------------------------------------------------- |
| `pnpm dev`            | Start development servers across all workspace apps and packages |
| `pnpm build`          | Build all workspace applications and libraries for production    |
| `pnpm test`           | Run all test suites across the monorepo via Vitest               |
| `pnpm lint`           | Run monorepo type checking and Oxlint static analysis            |
| `pnpm lint:fix`       | Automatically fix linting issues with Oxlint                     |
| `pnpm format`         | Check formatting across files with Oxfmt                         |
| `pnpm format:fix`     | Format files across the codebase with Oxfmt                      |
| `pnpm services:start` | Launch local Docker Compose services (PostgreSQL)                |
| `pnpm services:stop`  | Shut down local Docker Compose services                          |
| `pnpm clean`          | Clean build caches (`.turbo`, `node_modules`, dist outputs)      |

---

## Testing & Benchmark Verification

NextJob maintains comprehensive test suites covering unit logic, security isolation, and quantitative evaluation benchmarks.

```bash
# Run NextJob domain engine tests and 114-case eligibility benchmarks
pnpm --filter @workspace/api test

# Run monorepo-wide test suite
pnpm test
```

### Benchmark Metrics

- **Eligibility Benchmark**: 114 test cases spanning 10 requirement dimensions (`location`, `work_authorization`, `sponsorship`, `license`, `certification`, `education`, `experience`, `skill`, `language`, `clearance`). Achieves a verified **0.0% false-positive rate** (threshold: ≤ 2.0%).
- **Negative Authorization**: Verified rejection (`403 Forbidden`) on unauthorized cross-tenant mutations.
- **Tailoring Factuality**: 100% evidence traceability with 0 unsupported claims generated.

---

## Documentation Index

Comprehensive guides and architectural specifications are located in the repository:

- **Architecture & Decisions**:
  - [`DECISIONS.md`](./DECISIONS.md) — Architectural Decision Records (ADRs) and competitor evaluations.
  - [`TURBOSTARTER_INTEGRATION.md`](./TURBOSTARTER_INTEGRATION.md) — Monorepo mapping, database schema design, and migration guidelines.
  - [`TASKS.md`](./TASKS.md) — Implementation traceability matrix and acceptance criteria.
  - [`PROGRESS.md`](./PROGRESS.md) — Milestone execution and verification log.
  - [`AUDIT.md`](./AUDIT.md) — Audit findings and what remains.
  - [`CONSTITUTION.md`](./CONSTITUTION.md) — Engineering rules, enforcement and known debt.
- **Operations**:
  - [`docs/runbooks/owner-actions.md`](./docs/runbooks/owner-actions.md) — Step-by-step runbooks for the owner-only production and device steps.
- **REST API Specifications**:
  - [`docs/api/README.md`](./docs/api/README.md) — API architecture overview, headers, rate limits, and error handling.
  - [`docs/api/openapi.json`](./docs/api/openapi.json) — Full OpenAPI 3.0 specification.
  - Domain endpoints: [`profile.md`](./docs/api/profile.md), [`jobs.md`](./docs/api/jobs.md), [`eligibility.md`](./docs/api/eligibility.md), [`matches.md`](./docs/api/matches.md), [`applications.md`](./docs/api/applications.md), [`approvals.md`](./docs/api/approvals.md), [`privacy.md`](./docs/api/privacy.md), [`auth.md`](./docs/api/auth.md).
- **User Guides**:
  - [`docs/user-guide/README.md`](./docs/user-guide/README.md) — Overview of candidate workflows.
  - Guides: [`onboarding.md`](./docs/user-guide/onboarding.md), [`applying.md`](./docs/user-guide/applying.md), [`tracking.md`](./docs/user-guide/tracking.md), [`privacy-controls.md`](./docs/user-guide/privacy-controls.md).

---

## Security, Privacy & Compliance

- **GDPR Articles 17 & 20 Compliance**: One-click full data portability archive with SHA-256 checksums, and cascading account erasure with cryptographic `DataDeletionReceipt`.
- **Durable, Fail-Closed Persistence**: Every mutating endpoint commits through one atomic PostgreSQL transaction and returns `503` (never a silent in-memory acknowledgement) when the durable write fails; consent is persisted and read fail-closed — a revoked consent can never be silently re-enabled by an outage.
- **Webhook Integrity**: ATS webhook signatures verified with timing-safe HMAC, a ±15-minute replay window on any timestamped payload, and per-event idempotency so retried deliveries never re-fire application transitions.
- **Zero AI Training on User Data**: User data and candidate submissions are never used for model training or evaluation datasets.
- **Sensitive Fields Protection**: Demographics, disability, and health questions are strictly user-gated and never autofilled without explicit real-time approval.

---

## License

All rights reserved — Proprietary software.
