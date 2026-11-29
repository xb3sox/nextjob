import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { requireDurableSync } from "../db-persistence";
import { listJobsWithFitForUser } from "../jobs-service";
import {
  getVisibleJobCatalog,
  isPartialWorkspace,
  resetStoreForTesting,
  runInWorkspaceScope,
} from "../store";
import { loadWorkspaceStore, runWithWorkspace } from "../workspace-context";

import type { HydrateWorkspaceOptions } from "../db-persistence";

/**
 * Workspace slices and the catalog page against a real PostgreSQL (#506).
 * Runs only with NEXTJOB_TEST_DATABASE_URL pointing at a disposable, migrated
 * database; the test user and listings are deleted afterwards. It also
 * prints full versus sliced hydration timings, which the PR records.
 */
const TEST_DATABASE_URL = process.env.NEXTJOB_TEST_DATABASE_URL;

const LISTING_PREFIX = "job-it-slices-";
const LISTING_COUNT = 2000;
const RUST_EVERY = 40;
const RUNS = 25;

const JOBS_ROUTE: HydrateWorkspaceOptions = {
  slices: ["claims", "savedJobs", "catalog"],
  catalogQuery: { search: "rust", workMode: "remote" },
};

const p95 = (samples: number[]): number => {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[
    Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)
  ]!;
};

/** Hydration time in ms, from a cold process each run (no catalog cache). */
const time = async (userId: string, options?: HydrateWorkspaceOptions) => {
  const samples: number[] = [];
  for (let run = 0; run < RUNS; run += 1) {
    resetStoreForTesting();
    const started = performance.now();
    await loadWorkspaceStore(userId, options);
    samples.push(performance.now() - started);
  }
  return samples;
};

describe.skipIf(!TEST_DATABASE_URL)(
  "workspace slices against PostgreSQL (#506)",
  () => {
    const userId = `it-${randomUUID()}`;

    beforeAll(async () => {
      process.env.DATABASE_URL = TEST_DATABASE_URL;
      resetStoreForTesting();
      const { db } = await import("@workspace/db/server");
      const { jobListing, user } = await import("@workspace/db/schema");
      await db.insert(user).values({
        id: userId,
        name: "Slices Test",
        email: `${userId}@example.test`,
        emailVerified: true,
      });
      const postedAt = Date.now();
      await db.insert(jobListing).values(
        Array.from({ length: LISTING_COUNT }, (_, index) => {
          const isRust = index % RUST_EVERY === 0;
          return {
            id: `${LISTING_PREFIX}${index}`,
            externalId: `${LISTING_PREFIX}${index}`,
            sourceName: "Integration Test",
            sourceUrl: `https://example.test/jobs/${index}`,
            fingerprint: `${LISTING_PREFIX}${index}`,
            title: isRust ? `Rust Engineer ${index}` : `Engineer ${index}`,
            companyName: `Company ${index}`,
            workMode: index % 2 === 0 ? "remote" : "hybrid",
            description: "Integration test listing.",
            requiredSkills: isRust ? ["Rust"] : ["TypeScript"],
            postedAt: new Date(postedAt - index * 60_000),
          } as const;
        }),
      );
      // A persisted workspace: the seeded store, written once.
      await runWithWorkspace(userId, () => requireDurableSync(userId));
    });

    afterAll(async () => {
      const { db } = await import("@workspace/db/server");
      const { jobListing, user } = await import("@workspace/db/schema");
      const { eq, like } = await import("@workspace/db");
      await db.delete(user).where(eq(user.id, userId));
      await db
        .delete(jobListing)
        .where(like(jobListing.id, `${LISTING_PREFIX}%`));
      resetStoreForTesting();
      delete process.env.DATABASE_URL;
    });

    it("loads only the matching catalog page for Find Jobs", async () => {
      resetStoreForTesting();
      const store = await loadWorkspaceStore(userId, JOBS_ROUTE);
      expect(isPartialWorkspace(store)).toBe(true);

      const ours = await runInWorkspaceScope({ userId, store }, async () =>
        getVisibleJobCatalog(userId).filter((job) =>
          job.id.startsWith(LISTING_PREFIX),
        ),
      );
      // Rust listings are every 40th index, all even, so all remote.
      expect(ours).toHaveLength(LISTING_COUNT / RUST_EVERY);
      expect(ours.every((job) => job.title.startsWith("Rust"))).toBe(true);

      const listed = await runInWorkspaceScope({ userId, store }, async () =>
        listJobsWithFitForUser(userId, { search: "rust", workMode: "remote" }),
      );
      expect(
        listed.filter((job) => job.id.startsWith(LISTING_PREFIX)),
      ).toHaveLength(LISTING_COUNT / RUST_EVERY);
    });

    it("refuses to persist a partial workspace", async () => {
      resetStoreForTesting();
      const store = await loadWorkspaceStore(userId, JOBS_ROUTE);
      await expect(
        runInWorkspaceScope({ userId, store }, () =>
          requireDurableSync(userId),
        ),
      ).rejects.toThrow(/partially hydrated/u);
    });

    it("records full versus sliced hydration timings", async () => {
      const full = await time(userId);
      const today = await time(userId, {
        slices: ["claims", "applications", "documents", "savedJobs", "catalog"],
      });
      const jobs = await time(userId, JOBS_ROUTE);
      const career = await time(userId, { slices: ["claims", "answers"] });

      const rows = { full, today, jobs, career };
      // Printed for the PR; timings are not asserted (CI machines vary).
      console.info(
        `[#506] hydration p95 over ${RUNS} cold runs, ${LISTING_COUNT} extra listings (ms): ${Object.entries(
          rows,
        )
          .map(([name, samples]) => `${name}=${p95(samples).toFixed(1)}`)
          .join(" ")}`,
      );
      expect(full).toHaveLength(RUNS);
    });
  },
);
