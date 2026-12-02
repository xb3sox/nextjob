# Owner actions: production and real-device steps

These are the steps an agent cannot or should not do: they touch production data, live accounts, real devices or legal text. Each item says what it is, what to prepare, the exact steps, how to confirm it worked, and how to undo it. Nothing here is automated on purpose.

Order that works well: **1 database, 2 secrets, 3 Sentry**, then deploy; the rest are independent.

---

## Employer response research

The owner coordinates the [employer response pilot](https://github.com/xb3sox/nextjob/issues/571). Agree the role, review deadline, data shared and candidate opt-in before an introduction. Track substantive replies and denominators privately, honor withdrawal, and publish aggregate results. The [outcome study](https://github.com/xb3sox/nextjob/issues/570) measures interviews and offers separately.

## 1. Run the production database migration

**What:** applies the pending Drizzle migrations (`packages/db/migrations`, newest `0026_dizzy_jasper_sitwell.sql`) to the production Postgres.

**Know what you are running**

- `pnpm --filter @workspace/db db:status` (with the production `DATABASE_URL`) shows which migrations are applied; the rest are pending. Read each pending `.sql` file before you run it.
- Migrations `0022` to `0026` contain no `DROP`, `TRUNCATE` or `DELETE`. Older ones did (for example `0014` drops a column); those are already applied. If a pending file drops, deletes or changes a column type, treat it as destructive and plan accordingly.

**Before you start**

- Take a backup or snapshot of the production database with your provider.
- Rehearse: restore that backup into a **scratch** database and run `pnpm --filter @workspace/db db:migrate` against it. (`db:check` only checks that the migration files are consistent; it does not try them on data.)
- `DATABASE_URL` must be set as a secret in the GitHub **Production** environment (the workflow reads `secrets.DATABASE_URL`). This is separate from the `DATABASE_URL` the deployed app uses at runtime.
- GitHub Actions must be able to run (billing in good standing).
- Pick a low-traffic moment.

**Steps**

1. In GitHub: Actions, then **CI / Publish db**, then _Run workflow_ (it has no inputs). Or `gh workflow run "CI / Publish db"`.
2. The job runs `db:check`, then `db:migrate`, with the Production environment's `DATABASE_URL`. If you configured approval rules for that environment, approve it.

**Confirm**

- The job is green, and `db:status` now ends at the newest migration.
- Open the app and the Career page; nothing should error.

**Undo:** for additive changes (new tables or columns) the usual undo is to leave them in place and redeploy the previous app version; they are harmless to older code. Restoring the snapshot also discards every write made since the snapshot, so use it only if data was damaged, and only after stopping writes. Do not hand-edit the `__drizzle_migrations` table.

---

## 2. Production secrets

Set these where the web app is hosted (the **Production** environment of the deploy: see `.github/workflows/publish-web.yml` and `vercel.json`). Secrets the app owns (`BETTER_AUTH_SECRET`, `RECEIPT_HMAC_SECRET`, `CRON_SECRET`) you generate yourself with `openssl rand -base64 32`; never reuse the sample values from `.env.example`. Everything else comes from its provider: the database URL from your database host, API keys and webhook signing secrets from Stripe, RevenueCat, OpenAI and the ATS dashboards, OAuth client secrets from Google, GitHub and Apple.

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

`DATABASE_URL` and `BETTER_AUTH_SECRET` are always required; the other variables are needed only for the providers and features you turn on. Every variable the code declares is documented in an `.env.example` (`pnpm verify:governance` checks this).

**Confirm:** deploy, sign up with a new account, import a resume, and approve a test application on a staging or preview deploy first. Check the host's logs for configuration errors on boot.

**Undo:** secrets are replaceable; keep the previous value until the new deploy is healthy. Rotate any value you pasted into a chat or ticket.

---

## 3. Sentry DSN

**What:** turns on error reporting for the web app and the browser extension. Reporting is off until a DSN is set.

**How it is configured:** `sendDefaultPii` is `false` for the web client, the web server and the extension, and traces are sampled at 10% in production. There is **no custom scrubbing** of error messages or breadcrumbs, so an error message that contains text a user typed would be sent.

**Steps**

1. In Sentry, create a project for the web app (platform: Next.js) and one for the extension (browser JavaScript). Copy each project's DSN.
2. Set, in the production environment of each build:
   - Web: `NEXT_PUBLIC_SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_ENVIRONMENT` (for example `production`).
   - Extension: `VITE_SENTRY_DSN` and `VITE_SENTRY_ENVIRONMENT`.
3. Redeploy the web app; rebuild the extension.

**Confirm:** trigger a deliberate error on a preview deploy and check the event appears in the matching Sentry project. Open it and look for personal text (resume content, names, emails) in the message, breadcrumbs and request data. If you find any, add scrubbing before going live.

**Undo:** remove the DSN variable and redeploy; reporting stops.

---

## 4. #335: counsel-reviewed privacy policy and terms

**What:** the legal pages in `packages/cms/src/collections/legal/content/` are templates. A person must own legal text.

**Steps**

1. Give counsel these facts: resume text is sent to OpenAI only when the candidate consents to AI analysis; submission receipts are kept (a SHA-256 ledger); users can export and erase their data; hosting and sub-processors are those you actually use.
2. Counsel supplies the privacy policy, the terms and conditions and the cookie policy (the three folders under that path), including AI processing disclosure, retention periods, the receipt ledger and export and erasure rights.
3. Commit the reviewed English and Spanish texts over the templates, and **add the Arabic versions** (none exist today) as `ar.mdx` next to `en.mdx` and `es.mdx` in each folder, reviewed by a native legal reader. The content collection reads every `.mdx` file and takes the language from the file name, so no code change is needed for the files themselves.
4. Check the consent step still links to the policy.

**Confirm:** open each of the three pages under `/en/legal/<name>`, `/es/legal/<name>` and `/ar/legal/<name>` (`privacy-policy`, `terms-and-conditions`, `cookie-policy`) and check the reviewed text and the language. Check the consent step's link works in each language.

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

Find every table that references listings **and what a delete does to it**:

```sql
SELECT conrelid::regclass AS referencing_table, conname, confdeltype
FROM pg_constraint WHERE confrelid = 'job_listing'::regclass;
```

`confdeltype`: `c` = deleting a listing also deletes the referencing rows (cascade); `a` or `r` = the delete is blocked; `n` = the reference is set to null. Then count references to these ids in each table found (for example `SELECT count(*) FROM saved_job WHERE job_id IN (…)`). Also search columns that hold a listing id **without** a foreign key (for example `canonical_job_id` in `packages/db/src/schema/career.ts`) and any JSON columns that could mention them.

**Decide:** if nothing references them, deleting is safe. If a user saved or applied to one, a cascade would erase that user's rows: then keep them (they are invisible anyway).

**Delete (only after a backup, at a quiet moment).** N is the number of listings the read-only check above returned (up to six; some may already be gone). Use only the ids it found. Do the lock, the recheck and the delete in one transaction. `FOR UPDATE` on the listing rows blocks any concurrent insert of a row that references them (such an insert needs a share lock on the listing), so nothing can appear between the recheck and the delete:

```sql
BEGIN;
SELECT id FROM job_listing
WHERE id IN (… the ids the read-only check found …) FOR UPDATE;   -- expect N rows; this is the lock
-- recheck here: every reference count from above must still be 0
DELETE FROM job_listing WHERE id IN (… the same ids …);   -- expect N rows
-- COMMIT only if the counts were 0 and the row count is N; otherwise ROLLBACK
```

This protects foreign-key references. A column that holds a listing id **without** a foreign key (such as `canonical_job_id`) is not cascaded and not locked: deleting leaves its value pointing at nothing, so check those columns first and decide whether that is acceptable. Nothing in the database can stop a concurrent write to such a column. If a dangling id would matter, pause the app's writers for the window (a maintenance page, or scale the app to zero) and repeat the check on those columns inside the transaction, before the delete.

**Undo:** `ROLLBACK` before committing; afterwards, restore the backup.

---

## 6. #366: Workday and LinkedIn multi-step connectors

**What:** the connectors fill only the step that is open (Workday) and miss forms inside an iframe (LinkedIn Easy Apply). The code work needs real pages to build fixtures from.

**What an agent needs from you:** saved copies of real pages, with personal data removed: for Workday, the HTML of each step (My Information, My Experience, Application Questions, Voluntary Disclosures, Review) of a real posting; for LinkedIn, the Easy Apply modal HTML and the iframe structure. Do **not** submit a real application for this.

**Manual check after the code is built** (a person runs it; it is an external site): load the built extension in a browser profile, open a real posting of each site, confirm each step is filled as it appears, nothing already typed is overwritten, and a submission is reported only after you press the site's own submit. Note the result on #366.

**Undo:** disable the extension.

---

## 7. Stripe SDK 23 (done in test mode) and the price IDs (before launch)

**Status:** the SDK 22 to 23 bump was run end to end in Stripe **test mode** on 2026-11-22 with the pin moved to `2026-11-18.endive` (SDK 23 only accepts its own latest version, so the old `2026-07-29.dahlia` pin fails typecheck). Checked: the checkout session was created with the 7-day trial, a test card (`4242 4242 4242 4242`) paid, the app redirected back, the app's billing page showed the plan as _Trialing_, the Stripe customer portal opened and cancelled the subscription, and **all 19 webhook deliveries returned 200** (customer, subscription created and updated, invoice created and paid). **Changelog read** (Stripe's Endive page, 2026-11-22). The **2026-11-18.endive** release has 22 changes, **all non-breaking**, none touching Checkout Sessions, Customers, billing portal sessions, Subscriptions, promotion codes or webhook events and signatures. **2026-10-28** is non-breaking only. **2026-09-30** has 67 changes, **28 of them breaking**, and the whole table was read. Every breaking area was checked against the code, and **none is used by this app**: automatic tax calculation, Stripe.js and Elements, PaymentIntents and SetupIntents, Connect and Account Links, Financial Connections, Treasury and reserves, Issuing and dispute evidence, mandates and the BLIK, PayTo and MB WAY payment methods, Radar payment evaluations, 3D Secure results on charges, `billing_cycle_anchor` and `payment_method_types` (the two that touch Checkout and Subscriptions: the billing code never sets or reads a billing cycle anchor, and its only `subscriptions.update` call changes an item's quantity). For five of the 28 breaking changes the individual change page was read; for the other 23 the title and affected product were matched against the code, which is what the check relies on. **What the app calls:** `checkout.sessions.create` and `retrieve`, `customers.create` and `retrieve`, `billingPortal.sessions.create`, `subscriptions.retrieve` and `update`, `promotionCodes.list`, `webhooks.constructEvent`; it handles the webhook events `customer.subscription.created`, `updated` and `deleted` and `checkout.session.completed`. The test exercised all of these except `subscriptions.update`, `promotionCodes.list` (no discount is configured now) and `customer.subscription.deleted` (the test subscription only had a cancel scheduled). Repeat the flow once on any other account you use, and watch the first live webhooks.

**To repeat the test:** use **test** keys (`sk_test_…`) in your local `.env`; run `stripe login`; `stripe listen --forward-to localhost:3000/api/billing/webhook/stripe` (the path is the API base `/api`, the billing mount `/billing` and the route `/webhook/<provider>`); copy the signing secret it prints into `STRIPE_WEBHOOK_SECRET`; start a paid plan checkout from `/pricing`; pay with the test card; confirm the webhook shows 200; open _Manage_ on the billing page and cancel.

### Before launch: the app's Stripe price IDs

**Status (2026-11-22):** the two Starter variants (flat, monthly with the 7-day trial and yearly with the 14-day trial) now point at prices created in the owner's **test-mode** Stripe account (product "NextJob Starter": $19 a month and $89 a year). Both were tested end to end (checkout with the trial, test card, redirect back, 22 webhook deliveries all 200). Every other Stripe-backed variant (the one-time, daily, weekly, per-seat and metered ones, and the Power plan's credits) still carries the old template id and **fails with _No such price_ if someone picks it**. Those variants are a template matrix, not a decision anyone made for this product, so they were left alone. **For production** set `NEXT_PUBLIC_STRIPE_PRICE_STARTER_MONTHLY` and `NEXT_PUBLIC_STRIPE_PRICE_STARTER_YEARLY` to the **live-mode** price ids (live and test ids differ). Outside production they default to the test ids above; in production, if they are unset, checkout fails with _No such price_ rather than using a test id. They are `NEXT_PUBLIC_` because the pricing page (browser) and the checkout (server) share one config, so set them **before the build**.

**Originally, the billing config's price IDs belonged to a different Stripe account.** `packages/billing/shared/src/config/index.ts` listed variant ids such as `price_1SnNne…`. In the owner's own (test) Stripe account Stripe answered _No such price_, so checkout failed for every paid plan. **Starter monthly and yearly are now fixed** (see the status above); **every other paid variant still has such an id and still fails if picked.** This applies to any deployment whose Stripe account is not the one that owns those ids; confirm which account production uses.

1. In Stripe, create the products and prices the app sells (Starter, Pro, Power: the amounts, currency and intervals in the config; the trials, 7 days monthly and 14 days yearly, are applied by the app at checkout), **first in test mode, then in live mode**. Keep a note of which id is which.
2. **Starter monthly and yearly:** set `NEXT_PUBLIC_STRIPE_PRICE_STARTER_MONTHLY` and `NEXT_PUBLIC_STRIPE_PRICE_STARTER_YEARLY` per deployment (live ids in production, test ids elsewhere); no code change is needed. **Every other paid variant** still has a hard-coded id in the config: replace the `id` with the id from the account and mode the deployment uses. **Stripe ids differ between test and live mode, and for those remaining variants the config holds a single set**, so one build can serve only one mode for them; per-environment ids for them are **not done** (ask for it, or leave those variants unused).
3. Remove every variant you do not sell (daily, weekly, one-time, per-seat, metered, and the Power plan's credit variants), or give them real ids too; a variant with no real price must not be offered, because the pricing page's selectors can reach it. **Staging and preview builds**: Next sets `NODE_ENV=production` for them too, so they get no test fallback; set the two Starter variables (test ids) in those environments or Starter checkout fails there.
4. Re-run the checkout test above against that account. For mobile, RevenueCat products are configured separately in RevenueCat and the app stores.

**Undo:** the config change is a normal code change; revert it. Archive any test products you created.

---

## 8. #413: RevenueCat SDK 10 to 11 (real device)

**What:** a major bump of `react-native-purchases` (and `-ui`) in `packages/billing/mobile`. Purchases cannot be verified in a simulator or CI.

**Prepare:** a physical device registered for development (iOS needs Apple signing and the device's UDID registered; Android needs USB debugging); a **sandbox tester** (an App Store Connect sandbox account, or a Google Play license tester); the sandbox products and offering configured in RevenueCat; the RevenueCat webhook pointed at `<your API URL>/api/billing/webhook/revenuecat` with `REVENUECAT_WEBHOOK_SECRET` set to match.

**Steps**

1. Build a development client for the device with an EAS profile from `apps/mobile/eas.json` (use `development`, not `development-simulator`): `eas build --profile development --platform ios` (or `android`), then install it. For a quick local build, `pnpm --filter mobile ios -- --device` or `android -- --device` also works if signing is set up.
2. Check: the paywall opens; a sandbox purchase completes and the entitlement shows in the app; **Restore purchases** brings it back after reinstalling; the RevenueCat dashboard shows the sandbox event; and the webhook reaches the API (look for the request in the API logs).
3. Note the device, OS version and result on #413.

**Undo:** do not merge the bump; production stays on SDK 10.
