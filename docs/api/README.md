# NextJob API Documentation

Welcome to the NextJob REST API reference documentation. NextJob provides an API for candidate career profile management, AI-driven job eligibility assessment, match ranking, evidence-constrained tailoring, application lifecycle tracking, and organization management.

---

## 1. Architecture & Overview

The NextJob API is architected as high-performance, type-safe Hono modules (`@workspace/api`) integrated with Next.js App Router (`/api/[...route]`), Drizzle ORM, and Better Auth.

- **Base URL (App Router Integration):** `/api/nextjob`
- **Full Path Format:** `https://<domain>/api/nextjob/<endpoint>`
- **Format:** JSON (`Content-Type: application/json`)
- **Key Modules:**
  - `/api/nextjob/today` - Real-time daily dashboard pipeline
  - `/api/nextjob/career` - Career graph, claims, evidence, revisions, and import
  - `/api/nextjob/jobs` - Job catalog and candidate-job fit scoring
  - `/api/nextjob/tailoring` - Provenance-constrained document tailoring
  - `/api/nextjob/applications` - Application lifecycle tracking and receipts
  - `/api/nextjob/privacy` - GDPR Articles 17 & 20 data portability, consent, and erasure
  - `/api/nextjob/extension` - Browser copilot and ATS autofill bundle

---

### 1.1 Contract status

The reference is being reconciled with the mounted router (`packages/api/src/index.ts`, `packages/api/src/modules/nextjob/router.ts`) one domain at a time (#573). In [`openapi.json`](./openapi.json) each operation carries `x-nextjob-status`:

- `observed`: mounted under `/api/nextjob` with the documented method and path. Payloads were reviewed against the Zod schemas and services.
- `proposal`: not reconciled yet. It may not exist or may differ from the router. Do not build against it.

`packages/api/src/modules/nextjob/__tests__/api-docs-parity.test.ts` runs in `pnpm test`. It fails when an `observed` operation is not mounted, when a mounted route in a reconciled domain is missing from OpenAPI or its domain page, or when the [submission fixtures](./fixtures/) drift in keys or states from real router output. It does not check request field limits or every status code.

Completeness on `main` after v0.1.0 (76 mounted NextJob routes):

| Domain (`/api/nextjob/...`)                 | Mounted | Observed in OpenAPI | Status      |
| ------------------------------------------- | ------- | ------------------- | ----------- |
| `applications` (incl. approval)             | 10      | 10                  | Reconciled  |
| `jobs`                                      | 5       | 0                   | Outstanding |
| `career`                                    | 15      | 0                   | Outstanding |
| `interview`                                 | 10      | 0                   | Outstanding |
| `network`                                   | 8       | 0                   | Outstanding |
| `tailoring`                                 | 6       | 0                   | Outstanding |
| `privacy`                                   | 4       | 0                   | Outstanding |
| `today`, `notifications`, `reminders`       | 6       | 0                   | Outstanding |
| `extension`, `autopilot`, `policy`, `guest` | 6       | 0                   | Outstanding |
| `webhook`, `webhooks` (ATS)                 | 6       | 0                   | Outstanding |

Other `/api` routers (`/auth`, `/billing`, `/organizations`, `/user`, `/admin`, `/ai`) are outside this count; their documented paths are `proposal`.

---

## 2. Authentication & Authorization

### 2.1 Authentication Methods

The API supports two authentication mechanisms:

1. **Bearer Token (JWT):** Pass the access token in the standard HTTP authorization header.
   ```http
   Authorization: Bearer <your_access_token>
   ```
2. **Session Cookie:** Web applications receive an HTTP-only, secure `session` cookie upon successful login via `/auth/login`.

### 2.2 Tenant Isolation

NextJob strictly enforces multi-tenant isolation. Every query and data access is scoped to a specific tenant (`tenant_id`).

- Pass the tenant context using the `X-Tenant-ID` header if operating in multi-tenant or organization mode:
  ```http
  X-Tenant-ID: tnt_123456789
  ```
- For candidate operations, the tenant context is automatically derived from the authenticated user session.

### 2.3 Role-Based Access Control (RBAC)

NextJob enforces role-based permissions across four primary roles:

| Role                 | Access Scope      | Description                                          |
| -------------------- | ----------------- | ---------------------------------------------------- |
| `candidate`          | Self data only    | Default role for individual job seekers.             |
| `organization_admin` | Cohort / Org data | Managed access for institutional/org administrators. |
| `admin`              | System management | Operations and user support staff.                   |
| `super_admin`        | Global platform   | Full administrative control and cross-tenant access. |

---

## 3. Standard Headers

| Header             | Required        | Description                        | Example              |
| ------------------ | --------------- | ---------------------------------- | -------------------- |
| `Authorization`    | Yes (Protected) | Bearer JWT token                   | `Bearer eyJhbGci...` |
| `X-Tenant-ID`      | Optional        | Explicit tenant identifier         | `tnt_8f9a2b1c`       |
| `Content-Type`     | Yes (POST/PUT)  | Request payload content type       | `application/json`   |
| `X-Correlation-ID` | Optional        | Request correlation ID for tracing | `req_9921ab02`       |

---

## 4. Rate Limiting

API requests are subject to rate limiting based on authentication status and user tier:

| Tier               | Rate Limit              |
| ------------------ | ----------------------- |
| Unauthenticated    | 60 requests / minute    |
| Free Candidate     | 300 requests / minute   |
| Search Pass / Pro  | 1,200 requests / minute |
| Organization Admin | 3,000 requests / minute |

Rate limit status is returned in every API response header:

- `X-RateLimit-Limit`: Maximum requests allowed in the window.
- `X-RateLimit-Remaining`: Remaining requests in current window.
- `X-RateLimit-Reset`: Unix timestamp when the current window resets.

When rate limits are exceeded, the API returns `429 Too Many Requests`.

---

## 5. Error Handling

Errors follow a standardized JSON payload structure:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid input payload",
    "details": [
      {
        "field": "email",
        "issue": "Invalid email address format"
      }
    ],
    "correlationId": "req_881a293f"
  }
}
```

### Common HTTP Status Codes

| Code                    | Meaning           | Cause                                     |
| ----------------------- | ----------------- | ----------------------------------------- |
| `200 OK`                | Success           | Request succeeded.                        |
| `201 Created`           | Resource Created  | Resource successfully created.            |
| `400 Bad Request`       | Client Error      | Invalid parameter or payload.             |
| `401 Unauthorized`      | Unauthenticated   | Missing or expired token/session.         |
| `403 Forbidden`         | Access Denied     | Insufficient permissions for role.        |
| `404 Not Found`         | Not Found         | Requested resource does not exist.        |
| `409 Conflict`          | Resource Conflict | Duplicate submission or version conflict. |
| `429 Too Many Requests` | Rate Limited      | Exceeded rate quota.                      |
| `500 Internal Error`    | Server Error      | An unexpected error occurred.             |

---

## 6. API Domains Reference

The NextJob API is organized into 13 core domains as defined in `TECH.md §API Domains`:

1. [Authentication (`/auth`)](./auth.md) — Authentication, OAuth, session management
2. [Users & Preferences (`/users`)](./users.md) — User profiles, settings, and job search preferences
3. [Your Profile & Evidence (`/profile`)](./profile.md) — Career claims, evidence provenance, and document upload
4. [Jobs & Companies (`/jobs`)](./jobs.md) — Job ingestion, discovery, search, company management
5. [Eligibility Assessment (`/eligibility`)](./eligibility.md) — Deterministic eligibility check engine
6. [Job Matching & Ranking (`/matches`)](./matches.md) — Fit scoring, ranking, explainability
7. [Applications (`/applications`)](./applications.md) — Prepare, submit, employer evidence, transitions, receipts (reconciled)
8. [Approvals](./approvals.md) — Per-document approval via `/applications/approve` (reconciled)
9. [Organizations & Cohorts (`/organizations`)](./organizations.md) — B2B cohorts, licensing, aggregate reporting
10. [Billing & Subscriptions (`/billing`)](./billing.md) — Stripe plans, subscriptions, entitlement tracking
11. [Notifications (`/notifications`)](./notifications.md) — In-app notifications and preferences
12. [Admin Console (`/admin`)](./admin.md) — Operations support, connector health, kill-switches
13. [Privacy & Data Rights (`/privacy`)](./privacy.md) — GDPR data export, deletion, and consent management
