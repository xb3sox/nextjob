// The e2e suite's writes to its database, in one place.
//
//   node e2e-database.mjs check   refuse unless DATABASE_URL is disposable
//   node e2e-database.mjs seed    write the public job listing the journeys
//                                 use and one e2e user per browser project
//   node e2e-database.mjs remove  delete that listing again
//
// Global setup migrates, seeds users and writes the listing; it runs
// `check` first so none of that can land in a database people use. A
// database is disposable when its name contains "test" or "e2e"
// (e.g. nextjob_test), or when E2E_ALLOW_DATABASE_WRITES=1 says so.
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FIXTURE_ID = "job-e2e-fixture";
const FIXTURE_SOURCE = "e2e";
const DISPOSABLE_NAME = /(^|[_-])(test|e2e)([_-]|$)/i;

const fail = (message) => {
  console.error(`e2e database: ${message}`);
  process.exit(1);
};

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) fail("DATABASE_URL is not set.");

const databaseName = decodeURIComponent(
  new URL(databaseUrl).pathname.replace(/^\//, ""),
);
const isDisposable =
  DISPOSABLE_NAME.test(databaseName) ||
  process.env.E2E_ALLOW_DATABASE_WRITES === "1";
if (!isDisposable) {
  fail(
    `refusing to write to database "${databaseName}". Point DATABASE_URL at a disposable database whose name contains "test" or "e2e", or set E2E_ALLOW_DATABASE_WRITES=1.`,
  );
}

const command = process.argv[2];
if (command === "check") process.exit(0);
if (command !== "seed" && command !== "remove") {
  fail(`unknown command "${command}" (check, seed or remove).`);
}

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../..",
);
const require = createRequire(path.join(repoRoot, "packages/db/package.json"));
const postgres = require("postgres");
const sql = postgres(databaseUrl, { max: 1 });

// Browser projects run in parallel, so each signs in as its own copy of the
// seeded e2e user (same role and password): one project's writes cannot
// change what another counts (#563). Global setup passes
// "<seeded email>,<browser>,..." as the second argument; a user is created
// once and then left as it is.
const seedBrowserUsers = async () => {
  const [sourceEmail = "", ...browsers] = (process.argv[3] ?? "").split(",");
  const [local, domain] = sourceEmail.split("@");
  if (!local || !domain) fail("the seeded e2e user's email is missing.");
  for (const browser of browsers) {
    const email = `${local}-${browser}@${domain}`;
    await sql`
      insert into "user" (id, name, email, email_verified, role, is_anonymous)
      select ${`e2e-user-${email}`}, ${`${local}-${browser}`}, ${email},
        true, src.role, false
      from "user" src
      where src.email = ${sourceEmail}
      on conflict (email) do nothing`;
    const [created] = await sql`
      insert into account (id, account_id, provider_id, user_id, password, updated_at)
      select ${`e2e-account-${email}`}, dst.id, 'credential', dst.id,
        credential.password, now()
      from "user" dst, "user" src
      join account credential
        on credential.user_id = src.id
        and credential.provider_id = 'credential'
      where dst.email = ${email} and src.email = ${sourceEmail}
      on conflict (id) do update set password = excluded.password,
        updated_at = now()
      returning id`;
    if (!created) fail(`no seeded user ${sourceEmail} to copy for ${browser}.`);
  }
};

try {
  if (command === "seed") {
    // Only ever (re)activates the row this script created.
    await sql`
      insert into job_listing (
        id, source_name, fingerprint, title, company_name, location_country,
        remote, work_mode, seniority_level, employment_type, role_family,
        salary_min, salary_max, description, required_skills, source_url,
        status
      ) values (
        ${FIXTURE_ID}, ${FIXTURE_SOURCE}, 'e2e-fixture-frontend-engineer',
        'E2E Fixture Frontend Engineer', 'Fixture Labs', 'Remote',
        true, 'remote', 'mid', 'full-time', 'Engineering',
        90000, 120000,
        'A listing written by the e2e setup so job journeys have something to act on.',
        ${sql.json(["TypeScript", "React"])},
        'https://example.com/jobs/e2e-fixture', 'active'
      )
      on conflict (id) do update set status = 'active'
        where job_listing.source_name = ${FIXTURE_SOURCE}
          and job_listing.captured_by_user_id is null`;
    await seedBrowserUsers();
  } else {
    // Same ownership rule as seed: never a row someone captured.
    await sql`
      delete from job_listing
      where id = ${FIXTURE_ID}
        and source_name = ${FIXTURE_SOURCE}
        and captured_by_user_id is null`;
  }
  console.log(`e2e database: ${command} done`);
} finally {
  await sql.end();
}
