// Writes one public job listing for the e2e journeys. Production builds
// show no sample listings, so without it the job journeys have nothing to
// act on. Idempotent; run against the e2e database only (the same one
// global setup migrates and seeds users into).
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../..",
);
const require = createRequire(path.join(repoRoot, "packages/db/package.json"));
const postgres = require("postgres");

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required to seed the e2e job listing.");
}

const sql = postgres(process.env.DATABASE_URL, { max: 1 });
try {
  await sql`
    insert into job_listing (
      id, source_name, fingerprint, title, company_name, location_country,
      remote, work_mode, seniority_level, employment_type, role_family,
      salary_min, salary_max, description, required_skills, source_url, status
    ) values (
      'job-e2e-fixture', 'e2e', 'e2e-fixture-frontend-engineer',
      'E2E Fixture Frontend Engineer', 'Fixture Labs', 'Remote',
      true, 'remote', 'mid', 'full-time', 'Engineering',
      90000, 120000,
      'A listing written by the e2e setup so job journeys have something to act on.',
      ${sql.json(["TypeScript", "React"])},
      'https://example.com/jobs/e2e-fixture', 'active'
    )
    on conflict (id) do update
      set status = 'active', captured_by_user_id = null`;
  console.log("e2e job listing ready");
} finally {
  await sql.end();
}
