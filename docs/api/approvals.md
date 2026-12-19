# Approvals API

Reconciled with `packages/api/src/modules/nextjob/router.ts` (#573). There is no `/approvals` router. Approval is per document and lives in the [applications](./applications.md) domain under `/api/nextjob`.

---

## Endpoints Summary

| Method | Endpoint                | Description                                                      | Auth Required | RBAC Role |
| ------ | ----------------------- | ---------------------------------------------------------------- | ------------- | --------- |
| `GET`  | `/applications`         | Items awaiting approval have `uiStatus` `Needs Approval`         | Yes           | candidate |
| `POST` | `/applications/approve` | Approve the tailored document and bind its SHA-256 `payloadHash` | Yes           | candidate |

Removed from the reference because they were never mounted: `GET /approvals/pending`, `POST /approvals/approve`, `POST /approvals/reject`. Field-level approval of sensitive answers is a proposal, not an API.

---

## How approval works

1. `POST /applications/prepare` creates the application in Needs Approval with a tailored document.
2. The candidate reviews that document and calls `POST /applications/approve` with `{ "applicationId": "..." }`.
3. The document is marked `approved` and the application stores `approvedPayloadHash`, `approvedAt` and `approvedByUserId`. It moves to Ready (`APPROVED_TO_SUBMIT`).
4. `POST /applications/submit` returns 403 unless `approvedPayloadHash` equals the current document's hash. Editing the document therefore needs a new approval.

To decline, leave the application unapproved or move it with `POST /applications/transition` (for example to `Withdrawn`). `transition` never sets `Ready`.

See [applications.md](./applications.md#5-approve-per-document-approval) for request, response and error details.
