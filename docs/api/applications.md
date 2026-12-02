# Application lifecycle API

Candidate routes are mounted under `/api/nextjob`. The table lists the application operations on the roadmap baseline `456e26b0`. See the [router](../../packages/api/src/modules/nextjob/router.ts), [payload schemas](../../packages/api/src/schema/nextjob.ts) and [service](../../packages/api/src/modules/nextjob/applications-service.ts) for accepted data and state transitions.

| Method | Path relative to the mount         | Purpose                                                                                              |
| ------ | ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| GET    | `/applications`                    | List the signed-in candidate’s applications.                                                         |
| GET    | `/applications/analytics`          | Read current pipeline aggregates.                                                                    |
| GET    | `/applications/follow-up-template` | Get a draft for the specified application and locale.                                                |
| POST   | `/applications/prepare`            | Prepare the application for a job ID.                                                                |
| POST   | `/applications/approve`            | Bind the candidate’s approval to the current document version.                                       |
| POST   | `/applications/submit`             | Record the candidate’s submission and available evidence. The employer form is submitted separately. |
| POST   | `/applications/confirm-evidence`   | Attach later employer confirmation to an uncertain submission.                                       |
| POST   | `/applications/transition`         | Record a supported transition, its reason and optional interview time or offer details.              |
| POST   | `/applications/verify-receipt`     | Check the stored receipt’s integrity for the specified application.                                  |

For example, after a candidate submits without employer evidence, the recording payload is:

```json
{ "applicationId": "example-application-id", "hasConfirmationSignal": false }
```

A matching receipt can still describe an uncertain submission. The [user guide](../user-guide/tracking.md) explains the difference. Expanded recruiter events and offer decisions are planned in [#568](https://github.com/xb3sox/nextjob/issues/568) and [#569](https://github.com/xb3sox/nextjob/issues/569).
