# Document approval and reusable answers

Candidate routes are mounted under `/api/nextjob`. A candidate reviews the current application documents and approves that version. Review occurs again if the document content changes. A separate setting controls whether a stored answer may be reused on a supported form.

| Method | Path relative to the mount | Purpose                                                      |
| ------ | -------------------------- | ------------------------------------------------------------ |
| POST   | `/applications/approve`    | Approve the current documents for one application.           |
| POST   | `/career/answers`          | Create or update a reusable answer and its approval setting. |
| DELETE | `/career/answers/:id`      | Remove a candidate’s reusable answer.                        |
| POST   | `/policy/evaluate`         | Evaluate the supplied fields against the candidate’s policy. |

An approval request has the shape `{ "applicationId": "example-application-id" }`. The server computes the document hash. Approval leaves the application ready for the candidate to submit on the employer site. See the [mounted router](../../packages/api/src/modules/nextjob/router.ts), [schemas](../../packages/api/src/schema/nextjob.ts) and [submission evidence flow](applications.md).
