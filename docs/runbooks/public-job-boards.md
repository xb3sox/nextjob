# Public job-board refresh

An empty `NEXTJOB_PUBLIC_JOB_BOARDS` disables all feed imports. The server reads an operator-managed JSON array. For each employer, obtain express permission to display its posting title, excerpt, employer name and location on NextJob's branded web and mobile cards, and to send attributed matches by email or push. Record the grant, required credit, allowed audience and any expiry with the owner. The configuration's `permission` is a nonsecret reference to that record. Removing a board suppresses future discovery and alerts, and retains saved and applied history.

```json
[
  {
    "provider": "greenhouse",
    "board": "example",
    "company": "Example Employer",
    "permission": "employer-grant-123"
  }
]
```

| Source     | Public interface and display terms                                                                                                                                                                 | NextJob use                                                                                                                |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Greenhouse | The [Job Board API](https://developers.greenhouse.io/job-board.html) exposes published jobs for an employer's careers site. Public reads require no authentication.                                | Employer grant required. Link directly to the supplied `absolute_url` with employer and platform credit.                   |
| Lever      | The [Postings API](https://github.com/lever/postings-api) publishes jobs to build an employer's careers page. Public access to the API does not grant redistribution rights over employer content. | Employer grant required. Credit the employer and Lever and link to `hostedUrl`. This adapter uses the global API instance. |
| Ashby      | The [public posting API](https://developers.ashbyhq.com/docs/public-job-posting-api) supports a custom careers page. A posting with `isListed: false` is direct-link-only.                         | Employer grant required. Display listed postings only. Link to `jobUrl` and credit the employer and Ashby.                 |
| Remotive   | The [public API terms](https://remotive.com/remote-jobs/api) require visible attribution, a link to the original posting, ungated viewing, and prohibit submission to third-party job boards.      | Omitted from live imports, cards for discovery and new alerts. Historical references remain accessible to their owners.    |

Before enabling any board, open an actual original posting in a signed-out browser, check the destination and make sure it displays without an account or email. Check one NextJob card and digest against that employer's grant. An employer requiring other displays, login, or unsupported attribution must stay out of the list. No employer has been enabled by this change.

The authenticated hourly digest tick enqueues each configured board once per UTC day in PostgreSQL and claims bounded batches. Failed requests are eligible for retry after the lease expires. A partial page or failed check leaves existing active listings untouched. The last successful verification and original publication date are separate. Older verified listings can disappear from recommendations after a confirmed posting-level 404/410 or an explicit Ashby unlisting. Neither case deletes the listing or its candidate history.

The adapters preserve source evidence and do not estimate market coverage. Before publishing coverage numbers, sample unique currently active job fingerprints by market and role family with the verification date, and report missing or unknown groups.

## Rollback

Remove the boards from the server configuration to stop fetching and suppress the new feed in discovery and alerts. Preserve the database rows and candidate references. Retain the nullable listing reader and permission filter when rolling back worker or UI code. The pre-migration reader cannot hydrate rows with an unknown posting date. A full rollback requires disabling `POST /jobs/sync`, validating recovery against a database copy and owner approval before restoring production data or altering columns.
