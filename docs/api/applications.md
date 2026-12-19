# Application Lifecycle API (`/applications`)

The Application Lifecycle domain manages application execution, state transitions (DISCOVERED → SUBMITTED_VERIFIED), evidence-constrained tailoring, ATS submission, and immutable receipt generation.

---

## Endpoints Summary

| Method | Endpoint                     | Description                                         | Auth Required | RBAC Role |
| ------ | ---------------------------- | --------------------------------------------------- | ------------- | --------- |
| `GET`  | `/applications`              | List candidate applications across lifecycle states | Yes           | candidate |
| `POST` | `/applications/apply`        | Initiate application execution workflow             | Yes           | candidate |
| `GET`  | `/applications/:id`          | Get application details and state history           | Yes           | candidate |
| `GET`  | `/applications/receipts`     | List immutable submission receipts                  | Yes           | candidate |
| `GET`  | `/applications/receipts/:id` | Get detailed submission receipt proof               | Yes           | candidate |

---

## 1. List Applications

### `GET /applications`

Filter candidate applications by state (`PLANNED`, `NEEDS_APPROVAL`, `SUBMITTED_VERIFIED`, `INTERVIEW`, `REJECTED`, `OFFER`).

#### Query Parameters

- `state` (optional): State filter (e.g., `SUBMITTED_VERIFIED`, `NEEDS_APPROVAL`)

#### Response `200 OK`

```json
{
  "applications": [
    {
      "id": "app_554102",
      "jobId": "job_77218",
      "jobTitle": "Senior Staff Engineer",
      "companyName": "Stripe",
      "state": "SUBMITTED_VERIFIED",
      "automationMode": "copilot",
      "tailoringVersion": 1,
      "receiptId": "rcp_990182",
      "createdAt": "2026-01-15T12:00:00.000Z",
      "updatedAt": "2026-01-15T12:05:00.000Z"
    }
  ]
}
```

---

## 2. Apply / Start Workflow

### `POST /applications/apply`

Trigger tailoring and application orchestration workflow.

#### Request Body

```json
{
  "jobId": "job_77218",
  "automationMode": "copilot"
}
```

#### Response `202 Accepted`

```json
{
  "applicationId": "app_554102",
  "state": "PLANNED",
  "workflowInstanceId": "wf_temp_991823",
  "message": "Application workflow initiated successfully"
}
```

---

## 3. Get Application Details

### `GET /applications/:id`

Retrieve application details, current state, and audit event transitions.

#### Response `200 OK`

```json
{
  "id": "app_554102",
  "jobId": "job_77218",
  "state": "SUBMITTED_VERIFIED",
  "tailoredContent": {
    "resumeVariantId": "res_var_123",
    "coverLetter": "Dear Hiring Manager at Stripe..."
  },
  "stateHistory": [
    {
      "from": "DISCOVERED",
      "to": "PLANNED",
      "timestamp": "2026-01-15T12:00:00Z"
    },
    {
      "from": "PLANNED",
      "to": "TAILORED",
      "timestamp": "2026-01-15T12:01:00Z"
    },
    {
      "from": "TAILORED",
      "to": "SUBMITTED_VERIFIED",
      "timestamp": "2026-01-15T12:05:00Z"
    }
  ]
}
```

---

## 4. Get Submission Receipts

### `GET /applications/receipts` / `GET /applications/receipts/:id`

Retrieve immutable proof of ATS submission including job version, submitted fields, answer hashes, and confirmation evidence.

#### Response `200 OK`

```json
{
  "receipt": {
    "id": "rcp_990182",
    "applicationId": "app_554102",
    "jobId": "job_77218",
    "atsProvider": "greenhouse",
    "confirmationNumber": "GH-CONF-88912",
    "answerHashes": {
      "years_experience": "a1b2c3d4e5f6...",
      "sponsorship_required": "f6e5d4c3b2a1..."
    },
    "submittedAt": "2026-01-15T12:05:00.000Z",
    "verificationStatus": "verified"
  }
}
```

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

## Offers

An application at the `Offer` stage holds the offer the candidate recorded. See the schemas in [OpenAPI](./openapi.json).

- `GET /api/nextjob/applications/offers` lists every received offer, whatever the decision. Each summary names the `missing` terms, the `deadlineStatus` (`unknown`, `open`, `expired` or `decided`) and `annualBase`. `annualBase` is set only when the currency, base pay and pay period are all known.
- `GET /api/nextjob/applications/offers/compare?first=<id>&second=<id>` compares two owned offers on an annual basis. It assumes 12 months, 52 weeks, 260 working days or 2,080 working hours per year. Different currencies return `differentCurrencies` with both codes. Amounts are never converted.
- `POST /api/nextjob/applications/offers` takes one action:

| Action           | Fields                                                                                                                                                                                                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `terms`          | `terms`, all optional: `source`, `currency` (ISO 4217 code such as `USD`), `baseSalary`, `payPeriod` (`year`, `month`, `week`, `day`, `hour`), `benefits`, `location`, `workArrangement` (`remote`, `hybrid`, `onsite`), `deadline` (`at` with offset and IANA `timeZone`) and `priorities`. Replaces the recorded terms. |
| `draft`          | The candidate's clarification or negotiation `draft` (up to 5,000 characters). NextJob never sends it.                                                                                                                                                                                                                    |
| `decide`         | `outcome`: `accepted`, `declined`, `withdrawn`, or null to clear it. The stage stays `Offer`, so a declined offer still counts as received.                                                                                                                                                                               |
| `pauseReminders` | `paused`: `true` (after an acceptance only) hides follow-ups and reply reminders for every other application in Today, the reminders list and the digest. No reminder date is deleted. `false`, a new decision or clearing the decision resumes them.                                                                     |

Each response returns the `application` and `otherActiveReminders`, also returned by the list. This is the number of open applications with a follow-up, personal reminder, employer reply deadline or pilot commitment. Repeating the same change leaves the record unchanged. Offers are stored with the application, so they survive a restart and appear in the data export. The legacy `offerDetails` on `/applications/transition` merges into the recorded offer and no longer replaces it.
