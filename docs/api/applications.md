# Application Lifecycle API (`/applications`)

Reconciled with `packages/api/src/modules/nextjob/router.ts` (#573). Every path below is relative to `/api/nextjob` and is mounted. `docs/api/openapi.json` marks these operations `x-nextjob-status: observed`, and `api-docs-parity.test.ts` fails when docs and router diverge.

All routes need a signed-in candidate session (Better Auth cookie) and data-processing consent. They act only on the caller's own applications. Errors use the API error body `{ code, message, status, timestamp, path }`, except the 402 from `prepare`. A body or query that fails schema validation returns 422.

---

## Endpoints Summary

| Method | Endpoint                           | Description                                               | Auth Required | RBAC Role |
| ------ | ---------------------------------- | --------------------------------------------------------- | ------------- | --------- |
| `GET`  | `/applications`                    | List applications, tailored documents and pending replies | Yes           | candidate |
| `GET`  | `/applications/analytics`          | Funnel counts and reply metrics                           | Yes           | candidate |
| `GET`  | `/applications/follow-up-template` | Draft a follow-up message                                 | Yes           | candidate |
| `POST` | `/applications/prepare`            | Create an application with a tailored document            | Yes           | candidate |
| `POST` | `/applications/approve`            | Approve the tailored document (per-document approval)     | Yes           | candidate |
| `POST` | `/applications/submit`             | Record a submission and issue a signed receipt            | Yes           | candidate |
| `POST` | `/applications/confirm-evidence`   | Confirm an uncertain submission with employer evidence    | Yes           | candidate |
| `POST` | `/applications/transition`         | Move to another stage (interview, offer, rejected, ...)   | Yes           | candidate |
| `POST` | `/applications/verify-receipt`     | Check a receipt's integrity                               | Yes           | candidate |
| `POST` | `/applications/replies`            | Record employer responses and reminders (see below)       | Yes           | candidate |

Removed from the reference because they were never mounted: `POST /applications/apply`, `GET /applications/:id`, `GET /applications/receipts`, `GET /applications/receipts/:id`. Use `prepare` to start, and read receipts from `application.receipt` in `GET /applications`.

---

## Status transitions

Each application has a `uiStatus` (shown to the candidate) and an `internalState`. Every change appends to `events` (newest first).

| Route                     | From                                  | To                                              |
| ------------------------- | ------------------------------------- | ----------------------------------------------- |
| `prepare`                 | new application (`SAVED`)             | Needs Approval / `READY_FOR_REVIEW`             |
| `approve`                 | any owned application with a document | Ready / `APPROVED_TO_SUBMIT`                    |
| `submit` without evidence | Ready / `APPROVED_TO_SUBMIT`          | Submission Uncertain / `SUBMITTED_UNVERIFIED`   |
| `submit` with evidence    | Ready / `APPROVED_TO_SUBMIT`          | Confirmed / `SUBMITTED_VERIFIED`                |
| `confirm-evidence`        | a recorded, unverified submission     | Confirmed / `SUBMITTED_VERIFIED`                |
| `transition`              | any                                   | the requested `targetUiStatus`, except as below |

`transition` refuses `Ready` (use `approve`) and refuses `Confirmed` unless the receipt already carries employer evidence (use `confirm-evidence`).

Known gap (observed, not intended): `approve` has no state guard. Calling it on a Submission Uncertain or Confirmed application moves it back to Ready, and a later `submit` issues a second receipt. Clients must only call `approve` from Needs Approval.

---

## 1. List applications

### `GET /applications`

No query parameters. Returns `{ applications, documents, pendingEmployerReplies }`. Each application has the shape of the [fixtures](./fixtures/), plus `replyTracking` and `pilotReply` where they apply. `documents` are the owner's tailored documents.

## 2. Analytics

### `GET /applications/analytics`

Returns `{ funnel, avgResponseDays, responseCount, replyCounts, noReply, totalSubmitted }`. `funnel` lists `captured`, `prepared`, `submitted`, `interview` and `offer` counts.

## 3. Follow-up template

### `GET /applications/follow-up-template?applicationId=<id>&locale=en`

`locale` is `en`, `ar` or `es` (default `en`). Returns `{ stage, subject, body }`. The candidate reviews and sends it; nothing is sent by the API. 404 when the application is not the caller's; 422 `error.invalid` when its stage has no follow-up (for example Needs Approval).

## 4. Prepare

### `POST /applications/prepare`

```json
{ "jobId": "job-remotive-101", "language": "en" }
```

Returns `{ application, isDuplicate }`. The application starts in Needs Approval with a tailored document built from verified claims. A second call for the same job returns the existing application with `isDuplicate: true` and does not count against quota.

Errors: 402 `{ code: "error.paymentRequired", message, status, remaining }` when quota is spent, 404 job not found or not visible. Quota is checked first, so an unknown `jobId` also returns 402 once quota is spent.

## 5. Approve (per-document approval)

### `POST /applications/approve`

```json
{ "applicationId": "app-00000000-0000-4000-8000-000000000001" }
```

Approval is of the exact tailored document linked to the application. The route marks that document `approved` and stores its SHA-256 `payloadHash` as `approvedPayloadHash`. If the document changes afterwards, `submit` refuses until the candidate approves again. Returns the application.

Errors: 404 not found, 422 no tailored document.

## 6. Submit

### `POST /applications/submit`

```json
{
  "applicationId": "app-00000000-0000-4000-8000-000000000001",
  "hasConfirmationSignal": false
}
```

Optional fields: `confirmationCode` (≤200), `confirmationText` (≤2000), `submittedUrl` (≤2048), `uncertaintyReason` (≤2000).

- `hasConfirmationSignal: true` with a non-empty `confirmationCode` or `confirmationText` → Confirmed, receipt `SUBMITTED_VERIFIED`.
- Anything else → Submission Uncertain, receipt `SUBMITTED_UNVERIFIED`. A further `submit` returns 409 while the application stays in that state.

Fixture: [`fixtures/submission-uncertain.json`](./fixtures/submission-uncertain.json).

Errors: 403 `error.forbidden` (no approval for the current document hash), 404 not found, 409 already submitted or the approved document is gone.

## 7. Confirm with employer evidence

### `POST /applications/confirm-evidence`

```json
{
  "applicationId": "app-00000000-0000-4000-8000-000000000001",
  "confirmationCode": "REF-0000"
}
```

Moves Submission Uncertain to Confirmed with employer evidence. The receipt keeps its id, is signed again and becomes `SUBMITTED_VERIFIED` with the employer's code or message.

Fixture: [`fixtures/submission-employer-evidence.json`](./fixtures/submission-employer-evidence.json).

Errors: 404 not found, 409 nothing to confirm or already confirmed, 422 `error.evidenceRequired` (no code or message).

## 8. Transition

### `POST /applications/transition`

```json
{
  "applicationId": "app-00000000-0000-4000-8000-000000000001",
  "targetUiStatus": "Interview",
  "reason": "Interview invitation received",
  "interviewScheduledAt": "2026-02-02T15:00:00.000Z"
}
```

`targetUiStatus` is one of `Saved`, `Preparing`, `Needs Approval`, `Ready`, `Submitting`, `Submission Uncertain`, `Confirmed`, `Interview`, `Offer`, `Rejected`, `Withdrawn`, `Failed`. Optional `offerDetails`: `baseSalary`, `currency`, `equity`, `bonus`, `notes`. Returns the application.

Errors: 403 target `Ready`, or `Confirmed` without employer evidence; 404 not found.

## 9. Verify a receipt

### `POST /applications/verify-receipt`

```json
{ "applicationId": "app-00000000-0000-4000-8000-000000000001" }
```

Returns `{ verified, integrity, receiptHash, payloadHash, verificationStatus }`, or `{ verified: false, reason }` when there is no receipt.

---

## Candidate response history

The live route is `POST /api/nextjob/applications/replies`. It acts on the authenticated owner's `applicationId` after consent and returns the updated application. `GET /api/nextjob/applications` also returns `pendingEmployerReplies` visible only to that candidate. See the request and response schemas in [OpenAPI](./openapi.json).

| Action         | Fields                                                                                                                                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `add`          | Client UUID `id`, `kind` (`receipt`, `reply`, `invitation`, `rejection`), a short `source`, ISO `occurredAt` with offset, and nullable `deadline` containing `at` and IANA `timeZone`. Reuse the UUID for retries. |
| `correct`      | Same fields plus the current `revision` of the candidate's own entry. A conflicting correction returns 409.                                                                                                        |
| `remind`       | A personal `reminder` using the deadline shape, or null to clear it.                                                                                                                                               |
| `associate`    | Candidate-confirmed `association` containing `provider` and the employer's application `externalId`, or null to unlink.                                                                                            |
| `claim`        | A `deliveryId` from the verified account's pending messages. The selected role owns the resulting entry.                                                                                                           |
| `pilotConsent` | `optedIn` for showing the owner-recorded employer commitment on an eligible role.                                                                                                                                  |

Signed Greenhouse application events can carry a native application ID, candidate email addresses and an optional employer custom field `nextjob_application_id`. The email must resolve to exactly one verified account. An email alone can route a message to the private pending list. Applying it requires an explicit association with one owned application. For an employer-provided NextJob ID, the candidate-confirmed native reference must also match. A later native interview event without email can use a previously confirmed organization and application mapping. A signed Lever raw-body integration needs both NextJob application ID and native opportunity ID. Native token-and-timestamp signatures do not authenticate the Lever event body. Company and title are display hints. Unassigned messages do not produce Today actions or response metrics. [Greenhouse recruiting webhooks](https://docs.greenhouse.io/webhooks.html)

The pilot owner can configure `NEXTJOB_PILOT_REPLY_COMMITMENTS` with a JSON object keyed by eligible job ID. Each value has `at` (ISO with offset), `timeZone` (IANA) and `source` (a non-identifying description of an employer-confirmed agreement). Leave the setting empty until an employer commits. Record participant consent, recruitment and releases under #571. An unconfigured role offers a personal reminder.
