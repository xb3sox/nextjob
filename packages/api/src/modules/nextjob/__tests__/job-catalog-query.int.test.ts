import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { toJobListingRow } from "../job-listing-row";
import { listJobsWithFitForUser } from "../jobs-service";
import {
  computeJobSearchKey,
  getUserStore,
  resetStoreForTesting,
} from "../store";
import { runWithWorkspace } from "../workspace-context";

import type { ListJobsFilter } from "../jobs-service";
import type { RawJobListing } from "../store";

/**
 * Find Jobs from SQL (#510) must list exactly what the in-memory path lists
 * over the whole catalog. Runs only with NEXTJOB_TEST_DATABASE_URL pointing
 * at a disposable, migrated database; fixtures are deleted afterwards.
 */
const TEST_DATABASE_URL = process.env.NEXTJOB_TEST_DATABASE_URL;

const RUN = randomUUID().slice(0, 8);
const USER_ID = `it-catalog-${RUN}`;
const OTHER_ID = `it-catalog-other-${RUN}`;
const PREFIX = `job-it-catalog-${RUN}-`;
const DAY = 24 * 60 * 60 * 1000;

const listing = (
  suffix: string,
  overrides: Partial<RawJobListing> = {},
): RawJobListing => ({
  id: `${PREFIX}${suffix}`,
  externalId: `${PREFIX}${suffix}`,
  sourceName: "Integration Test",
  sourceUrl: `https://example.test/jobs/${suffix}`,
  title: `Engineer ${suffix}`,
  company: `Catalog ${RUN}`,
  location: "Remote",
  workMode: "remote",
  employmentType: "full-time",
  seniorityLevel: null,
  salaryMin: null,
  salaryMax: null,
  salaryCurrency: null,
  description: "Integration test listing.",
  requiredSkills: ["TypeScript"],
  preferredSkills: [],
  requiredExperienceYears: null,
  requiredEducation: null,
  sponsorshipAvailable: null,
  allowedCountries: [],
  status: "active",
  postedAt: new Date(Date.now() - DAY).toISOString(),
  ...overrides,
});

const FIXTURES: RawJobListing[] = [
  // A duplicate group: the newest active copy is canonical.
  listing("dup-new", { title: "Rust Engineer", requiredSkills: ["Rust"] }),
  listing("dup-old", {
    title: "Rust Engineer",
    requiredSkills: ["Rust"],
    workMode: "hybrid",
    postedAt: new Date(Date.now() - 9 * DAY).toISOString(),
  }),
  listing("expired", { status: "expired", requiredSkills: ["Rust"] }),
  listing("unlisted", { status: "unlisted" }),
  listing("hybrid", {
    workMode: "hybrid",
    employmentType: "contract",
    salaryMin: 90_000,
    salaryMax: 120_000,
    salaryCurrency: "USD",
  }),
  listing("onsite", {
    workMode: "on-site",
    employmentType: "part_time",
    salaryMin: 40_000,
    requiredExperienceYears: 2,
    sponsorshipAvailable: true,
  }),
  listing("senior", {
    requiredExperienceYears: 9,
    sponsorshipAvailable: false,
    salaryMax: 200_000,
  }),
  listing("wild%card_", { title: "100% Remote_Lead" }),
  listing("mine", { capturedByUserId: USER_ID }),
  listing("theirs", { capturedByUserId: OTHER_ID }),
  listing("accented", { title: "Ingénieur", location: "MÜNCHEN" }),
  listing("padded", { employmentType: " Full_Time\n" }),
];

const FILTERS: ListJobsFilter[] = [
  {},
  { search: "rust" },
  { search: "  RUST engineer " },
  { search: "100% remote_" },
  { search: "%" },
  { includeDuplicates: true },
  { includeExpired: true, search: "rust" },
  { workMode: "hybrid" },
  { workMode: "hybrid", includeDuplicates: true },
  { employmentType: "part-time,contract" },
  { employmentType: "PART_TIME" },
  { salaryMin: 100_000 },
  { salaryMax: 50_000 },
  { maxExperienceYears: 3 },
  { maxExperienceYears: 2.5 },
  { salaryMin: 100_000.5 },
  { salaryMin: 1e10 },
  { salaryMax: 1e21 },
  { employmentType: "full-time" },
  { search: "münchen" },
  { sponsorshipOnly: true },
  { eligibility: "eligible" },
  { savedOnly: true },
  { savedOnly: true, search: "rust" },
];

const fixtureOnly = (jobs: { id: string }[]) =>
  jobs.filter((job) => job.id.startsWith(PREFIX));

describe.skipIf(!TEST_DATABASE_URL)(
  "Find Jobs in SQL against PostgreSQL (#510)",
  () => {
    beforeAll(async () => {
      vi.stubEnv("DATABASE_URL", TEST_DATABASE_URL);
      resetStoreForTesting();
      const { db } = await import("@workspace/db/server");
      const { jobListing, user } = await import("@workspace/db/schema");
      await db.insert(user).values(
        [USER_ID, OTHER_ID].map((id) => ({
          id,
          name: "Catalog Test",
          email: `${id}@example.test`,
        })),
      );
      await db.insert(jobListing).values([
        ...FIXTURES.map(toJobListingRow),
        // Written before the search key existed: still found by search.
        {
          ...toJobListingRow(listing("no-key", { title: "Rust Platform" })),
          searchKey: null,
        },
      ]);
    });

    afterAll(async () => {
      const { db } = await import("@workspace/db/server");
      const { jobListing, user } = await import("@workspace/db/schema");
      const { inArray, like } = await import("@workspace/db");
      await db.delete(jobListing).where(like(jobListing.id, `${PREFIX}%`));
      await db.delete(user).where(inArray(user.id, [USER_ID, OTHER_ID]));
      vi.unstubAllEnvs();
      resetStoreForTesting();
    });

    it.each(FILTERS)(
      "lists the same jobs as the in-memory path: %o",
      (filter) =>
        runWithWorkspace(USER_ID, async () => {
          const { listJobsWithFitForUserFromDb } =
            await import("../job-catalog-query");
          const store = getUserStore(USER_ID);
          store.savedJobIds.add(`${PREFIX}dup-old`);
          store.savedJobIds.add(`${PREFIX}expired`);

          const fromSql = fixtureOnly(
            await listJobsWithFitForUserFromDb(USER_ID, filter),
          );
          const inMemory = fixtureOnly(listJobsWithFitForUser(USER_ID, filter));
          expect(fromSql).toEqual(inMemory);
        }),
    );

    it("backfills the same key the API writes, ASCII rows only", async () => {
      const { db } = await import("@workspace/db/server");
      const { jobListing } = await import("@workspace/db/schema");
      const { like, sql } = await import("@workspace/db");
      const migration = readFileSync(
        fileURLToPath(
          new URL(
            "../../../../../db/migrations/0031_job_search_indexes.sql",
            import.meta.url,
          ),
        ),
        "utf8",
      );
      const backfill = migration
        .split("--> statement-breakpoint")
        .find((statement) => statement.includes('UPDATE "job_listing"'));
      expect(backfill).toBeDefined();
      const fixtures = like(jobListing.id, `${PREFIX}%`);
      try {
        await db.transaction(async (tx) => {
          await tx.update(jobListing).set({ searchKey: null }).where(fixtures);
          await tx.execute(sql.raw(backfill!));
          const rows = await tx
            .select({ id: jobListing.id, searchKey: jobListing.searchKey })
            .from(jobListing)
            .where(fixtures);
          for (const row of rows) {
            const job = FIXTURES.find((item) => item.id === row.id);
            if (!job) continue;
            expect(row.searchKey).toBe(
              row.id.endsWith("accented") ? null : computeJobSearchKey(job),
            );
          }
          // Roll back: the other tests read the keys the API wrote.
          tx.rollback();
        });
      } catch (error) {
        if (!(error instanceof Error && /rollback/i.test(error.message))) {
          throw error;
        }
      }
    });

    it("finds the expected fixtures", () =>
      runWithWorkspace(USER_ID, async () => {
        const { listJobsWithFitForUserFromDb } =
          await import("../job-catalog-query");
        const ids = (filter: ListJobsFilter) =>
          listJobsWithFitForUserFromDb(USER_ID, filter).then((jobs) =>
            fixtureOnly(jobs).map((job) => job.id.slice(PREFIX.length)),
          );
        expect((await ids({ search: "rust" })).sort()).toEqual([
          "dup-new",
          "no-key",
        ]);
        expect(await ids({ search: "100% remote_" })).toEqual(["wild%card_"]);
        const all = await ids({});
        expect(all).toContain("mine");
        expect(all).not.toContain("theirs");
        expect(all).not.toContain("unlisted");
        expect(all).not.toContain("dup-old");
      }));

    // Fixture tables are tiny, so sequential scans are disabled: the plans
    // show which index each query can use, recorded on the PR.
    it.each([
      [
        "job_listing_search_key_trgm_idx",
        "select id from job_listing where search_key like '%rust engineer%'",
      ],
      [
        "job_listing_status_posted_at_idx",
        "select id from job_listing where status = 'active' order by posted_at desc limit 50",
      ],
      [
        "notification_state_digest_enabled_idx",
        "select user_id from notification_state where digest_enabled = true",
      ],
      [
        "job_application_userId_status_idx",
        "select id from job_application where user_id = 'u' and status = 'Applied'",
      ],
      [
        "job_application_userId_updatedAt_idx",
        "select id from job_application where user_id = 'u' order by updated_at desc limit 20",
      ],
    ])("plans %s", async (index, query) => {
      const { db } = await import("@workspace/db/server");
      const { sql } = await import("@workspace/db");
      const plan = await db.transaction(async (tx) => {
        await tx.execute(sql`set local enable_seqscan = off`);
        return tx.execute(sql.raw(`explain ${query}`));
      });
      const text = JSON.stringify(plan);
      console.info(`[#510] EXPLAIN ${query}\n${text}`);
      // On near-empty tables the planner may pick any equivalent index.
      expect(text).toMatch(/Index (Only )?Scan|Bitmap Index Scan/);
      const exists = await db.execute(
        sql`select 1 from pg_indexes where indexname = ${index}`,
      );
      expect(exists).toHaveLength(1);
    });
  },
);
