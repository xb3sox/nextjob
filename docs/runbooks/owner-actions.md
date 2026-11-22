# Owner actions: production and real-device steps

These are the steps an agent cannot or should not do: they touch production data, live accounts, real devices or legal text. Each item says what it is, what to prepare, the exact steps, how to confirm it worked, and how to undo it. Nothing here is automated on purpose.

Order that works well: **1 database, 2 secrets, 3 Sentry**, then deploy; the rest are independent.

---

## 1. Run the production database migration

**What:** applies the pending Drizzle migrations (`packages/db/migrations`, currently up to `0026_…`) to the production Postgres. The migrations are additive by policy (new tables and columns, no drops).

**Before you start**

- Take a backup or snapshot of the production database with your provider. This is the undo.
- `DATABASE_URL` must be set as a secret in the GitHub **Production** environment (the workflow reads `secrets.DATABASE_URL`).
- GitHub Actions must be able to run (billing in good standing).

**Steps**

1. Optional dry run against a copy: `pnpm --filter @workspace/db db:check` (checks migration files are consistent).
2. In GitHub: Actions → **CI / Publish db** → _Run workflow_ (it has no inputs). Or `gh workflow run "CI / Publish db"`.
3. The job checks the migrations (`db:check`) and then migrates (`db:migrate`) with the Production environment's `DATABASE_URL`. Production-environment protection rules, if you set any, will ask you to approve.

**Confirm**

- The job is green.
- With the production `DATABASE_URL` in your shell: `pnpm --filter @workspace/db db:status` lists applied migrations and ends at the newest one.
- Open the app and the Career page; nothing should error.

**Undo:** restore the backup. Do not hand-edit the `__drizzle_migrations` table.

---

## 2. Production secrets

Set these where the web app is hosted (the **Production** environment of the deploy: see `.github/workflows/publish-web.yml` and `vercel.json`). Generate random secrets with `openssl rand -base64 32`; never reuse the sample values from `.env.example`.

| Secret                                                                    | Needed for                                     | Notes                                                                                                           |
| ------------------------------------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                            | everything                                     | production Postgres                                                                                             |
| `BETTER_AUTH_SECRET`                                                      | sign-in sessions                               | the app refuses to boot in production with the sample value                                                     |
| `RECEIPT_HMAC_SECRET`                                                     | submission receipts                            | to rotate, move the old value to `RECEIPT_HMAC_PREVIOUS_SECRETS` (comma-separated) so old receipts still verify |
| `CRON_SECRET`                                                             | scheduled jobs (digest, rate-limit cleanup)    | must match what the cron caller sends                                                                           |
| `OPENAI_API_KEY`                                                          | AI features                                    | optional: without it the AI paths fall back to the deterministic parser                                         |
| `GREENHOUSE_WEBHOOK_SECRET`, `LEVER_WEBHOOK_SECRET`, `ATS_WEBHOOK_SECRET` | employer status webhooks                       | optional; set the ones you enable                                                                               |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`                              | web billing (if Stripe is the provider)        | live keys here, test keys everywhere else                                                                       |
| `REVENUECAT_API_KEY`, `REVENUECAT_WEBHOOK_SECRET`                         | mobile billing (if RevenueCat is the provider) |                                                                                                                 |
| `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_SECRET`, `APPLE_CLIENT_SECRET`     | social sign-in                                 | optional                                                                                                        |

Only the providers you actually enable need their variables. Every variable the code declares is documented in an `.env.example` (`pnpm verify:governance` checks this).

**Confirm:** deploy, sign up with a new account, import a resume, and approve a test application on a staging or preview deploy first. Check the host's logs for configuration errors on boot.

**Undo:** secrets are replaceable; keep the previous value until the new deploy is healthy. Rotate any value you pasted into a chat or ticket.

---

## 3. Sentry DSN

**What:** turns on error reporting for the web app and the browser extension. Reporting is off until a DSN is set.

**Steps**

1. In Sentry, create a project for the web app (platform: Next.js) and one for the extension (browser JavaScript). Copy each project's DSN.
2. Set, in the production environment of each build:
   - Web: `NEXT_PUBLIC_SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_ENVIRONMENT` (for example `production`).
   - Extension: `VITE_SENTRY_DSN` and `VITE_SENTRY_ENVIRONMENT`.
3. Redeploy the web app; rebuild the extension.

**Confirm:** trigger a deliberate error on a preview deploy (for example by visiting a route that throws) and check the event appears in the matching Sentry project. Check that events do not contain resume text or other personal data; the configuration is meant to send none (`sendDefaultPii` off).

**Undo:** remove the DSN variable and redeploy; reporting stops.

---

## 4. #335: counsel-reviewed privacy policy and terms

**What:** the legal pages in `packages/cms/src/collections/legal/content/` are templates. A person must own legal text.

**Steps**

1. Give counsel these facts: resume text is sent to OpenAI only when the candidate consents to AI analysis; submission receipts are kept (a SHA-256 ledger); users can export and erase their data; hosting and sub-processors are those you actually use.
2. Counsel supplies the privacy policy, the terms and conditions and the cookie policy (the three folders under that path), including AI processing disclosure, retention periods, the receipt ledger and export and erasure rights.
3. Commit the reviewed English and Spanish texts over the templates, and **add the Arabic versions** (none exist today), reviewed by a native legal reader.
4. Confirm the consent step links to the reviewed policy.

**Confirm:** the privacy policy, terms and conditions and cookie policy pages show the reviewed text in all three languages, and the template sentence "replace it with counsel-reviewed language" is gone.

**Undo:** revert the commit; the templates return.

---

## 5. #341: delete the stored sample job listings (decision)

**What:** six fictional sample listings (`job-remotive-101`, `job-greenhouse-102`, `job-lever-203`, `job-remotive-304`, `job-greenhouse-405`, `job-remotive-506`) may still sit in the production `job_listing` table. Production no longer shows them. Deleting is destructive, so it is your call.

**Check first (read-only)**

```sql
SELECT id, company_name, title FROM job_listing
WHERE id IN ('job-remotive-101','job-greenhouse-102','job-lever-203',
             'job-remotive-304','job-greenhouse-405','job-remotive-506');
```

List every table that references listings, then count references to these ids in each:

```sql
SELECT conrelid::regclass AS referencing_table, conname
FROM pg_constraint WHERE confrelid = 'job_listing'::regclass;
```

For each table found (for example `saved_job`, `match_evaluation`), `SELECT count(*) … WHERE job_id IN (…)`.

**Decide:** if nobody references them, deleting is safe. If a user saved or applied to one, deleting cascades or is blocked, and you would erase that user's data: then keep them (they are invisible anyway).

**Delete (only after a backup and a zero-reference check):** `DELETE FROM job_listing WHERE id IN (…)` inside a transaction; check the row count before `COMMIT`.

**Undo:** roll back before commit; afterwards, restore the backup.

---

## 6. #366: Workday and LinkedIn multi-step connectors

**What:** the connectors fill only the step that is open (Workday) and miss forms inside an iframe (LinkedIn Easy Apply). The code work needs real pages to build fixtures from.

**What an agent needs from you:** saved copies of real pages, with personal data removed: for Workday, the HTML of each step (My Information, My Experience, Application Questions, Voluntary Disclosures, Review) of a real posting; for LinkedIn, the Easy Apply modal HTML and the iframe structure. Do **not** submit a real application for this.

**Manual check after the code is built** (a person runs it; it is an external site): load the built extension in a browser profile, open a real posting of each site, confirm each step is filled as it appears, nothing already typed is overwritten, and a submission is reported only after you press the site's own submit. Note the result on #366.

**Undo:** disable the extension.

---

## 7. #410: Stripe SDK 22 to 23 (test-mode run)

**What:** the SDK bump can move the Stripe API version. The code pins it (`packages/billing/web/src/providers/stripe/sdk.ts`, `apiVersion`), so the bump should not change behaviour, but a real checkout and webhook must be seen working first.

**Steps (test mode only)**

1. Use **test** keys: `STRIPE_SECRET_KEY` (`sk_test_…`) and the test webhook secret.
2. On a branch with the bump, run the web app locally and forward events: `stripe listen --forward-to localhost:3000/api/billing/webhook/stripe` (the route is `/webhook/<provider>` in `packages/api/src/modules/billing/router.ts`); copy the printed signing secret into `STRIPE_WEBHOOK_SECRET`.
3. Start a checkout for a paid plan from `/pricing` and pay with the test card `4242 4242 4242 4242`.
4. Confirm: the checkout completes, the Stripe CLI shows the webhook delivered with a 200, and the subscription appears in the app's billing settings. Then cancel it and confirm that too.

**Undo:** do not merge the bump; the pin keeps the current behaviour.

---

## 8. #413: RevenueCat SDK 10 to 11 (real device)

**What:** a major bump of `react-native-purchases` (and `-ui`) in `packages/billing/mobile`. Purchases cannot be verified in a simulator or CI.

**Steps**

1. Build a development client on a **physical device** (`pnpm --filter mobile ios` or `android`, or an EAS development build from `apps/mobile/eas.json`).
2. Use a **sandbox tester** (App Store Connect sandbox account, or a Google Play license tester).
3. Check: the paywall opens; a sandbox purchase completes and the entitlement shows in the app; **Restore purchases** brings it back after reinstalling; the RevenueCat dashboard shows the sandbox event and the webhook reaches the API.
4. Note the device, OS version and result on #413.

**Undo:** do not merge the bump; production stays on SDK 10.
