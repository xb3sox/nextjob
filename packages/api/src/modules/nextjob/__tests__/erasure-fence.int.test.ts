import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { WORKSPACE_CONFLICT_CODE, requireDurableSync } from "../db-persistence";
import {
  captureJobFromPage,
  listJobsWithFitForUser,
  setSavedJob,
} from "../jobs-service";
import { eraseCandidateData } from "../privacy-service";
import { resetStoreForTesting, runInWorkspaceScope } from "../store";
import { loadWorkspaceStore, runWithWorkspace } from "../workspace-context";

/**
 * Erasure fences writers already in flight (M2a): a request that hydrated
 * the workspace before the erasure, on any instance, cannot write the
 * erased data back. Runs only with NEXTJOB_TEST_DATABASE_URL pointing at a
 * disposable, migrated database; test users are deleted afterwards.
 */
const TEST_DATABASE_URL = process.env.NEXTJOB_TEST_DATABASE_URL;

const countRows = async (userId: string) => {
  const { db } = await import("@workspace/db/server");
  const { jobListing, savedJob } = await import("@workspace/db/schema");
  const { eq } = await import("@workspace/db");
  const saved = await db
    .select({ id: savedJob.id })
    .from(savedJob)
    .where(eq(savedJob.userId, userId));
  const captured = await db
    .select({ id: jobListing.id })
    .from(jobListing)
    .where(eq(jobListing.capturedByUserId, userId));
  return { saved: saved.length, captured: captured.length };
};

describe.skipIf(!TEST_DATABASE_URL)(
  "erasure against in-flight writers (M2a)",
  () => {
    const userIds: string[] = [];

    const createTestUser = async (): Promise<string> => {
      const { db } = await import("@workspace/db/server");
      const { user } = await import("@workspace/db/schema");
      const id = `it-${randomUUID()}`;
      await db.insert(user).values({
        id,
        name: "Erasure Fence Test",
        email: `${id}@example.test`,
        emailVerified: true,
      });
      userIds.push(id);
      return id;
    };

    beforeAll(() => {
      process.env.DATABASE_URL = TEST_DATABASE_URL;
    });

    beforeEach(() => {
      resetStoreForTesting();
    });

    afterAll(async () => {
      if (userIds.length > 0) {
        const { db } = await import("@workspace/db/server");
        const { user } = await import("@workspace/db/schema");
        const { inArray } = await import("@workspace/db");
        await db.delete(user).where(inArray(user.id, userIds));
      }
      delete process.env.DATABASE_URL;
    });

    it("refuses a write from a request that hydrated before the erasure", async () => {
      const userId = await createTestUser();
      const jobId = await runWithWorkspace(userId, async () => {
        const job = listJobsWithFitForUser(userId, {}).find(
          (item) => !item.isSaved && !item.id.startsWith("job-it-"),
        );
        await requireDurableSync(userId);
        return job!.id;
      });

      // Another instance hydrates, then the user erases their data.
      const inFlight = await loadWorkspaceStore(userId);
      await eraseCandidateData(userId);

      await expect(
        runInWorkspaceScope({ userId, store: inFlight }, async () => {
          setSavedJob(userId, jobId, true);
          await requireDurableSync(userId);
        }),
      ).rejects.toMatchObject({ code: WORKSPACE_CONFLICT_CODE });
      expect((await countRows(userId)).saved).toBe(0);
    });

    it("refuses a first-time writer's capture that started before the erasure", async () => {
      const userId = await createTestUser();
      // No profile row yet: this writer expects version 0.
      const inFlight = await loadWorkspaceStore(userId);
      await eraseCandidateData(userId);

      await expect(
        runInWorkspaceScope({ userId, store: inFlight }, async () => {
          await captureJobFromPage(userId, {
            url: `https://jobs.lever.co/erasure-it/${randomUUID()}`,
            title: "Site Reliability Engineer | Lever",
            text: `Site Reliability Engineer
Erasure Fence Labs is hiring a Site Reliability Engineer for its core team.
Location: Remote
Required skills: Linux, Kubernetes, Terraform`,
          });
          await requireDurableSync(userId);
        }),
      ).rejects.toMatchObject({ code: WORKSPACE_CONFLICT_CODE });
      expect(await countRows(userId)).toEqual({ saved: 0, captured: 0 });
    });

    it("waits out a first-time writer mid-transaction, then erases its rows", async () => {
      const userId = await createTestUser();
      const { db } = await import("@workspace/db/server");
      const { careerProfile, jobListing, savedJob } =
        await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      const jobId = `job-it-erasure-${randomUUID()}`;
      await db.insert(jobListing).values({
        id: jobId,
        sourceName: "Erasure Fence Test",
        fingerprint: jobId,
        title: "Platform Engineer",
        companyName: "Erasure Fence Labs",
        description: "Fixture listing for the erasure fence test.",
        sourceUrl: `https://example.test/${jobId}`,
      });

      // A first-time writer has inserted its profile and a row, and is still
      // inside its transaction when the erasure starts.
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      let inserted!: () => void;
      const hasInserted = new Promise<void>((resolve) => {
        inserted = resolve;
      });
      const writer = db.transaction(async (tx) => {
        await tx.insert(careerProfile).values({ userId });
        await tx.insert(savedJob).values({ userId, jobId });
        inserted();
        await gate;
      });
      await hasInserted;

      const erasure = eraseCandidateData(userId);
      // Give the erasure time to reach the profile row and wait on it.
      await new Promise((resolve) => setTimeout(resolve, 300));
      release();
      await writer;

      expect((await erasure).erased).toBe(true);
      expect((await countRows(userId)).saved).toBe(0);
      const profiles = await db
        .select({
          version: careerProfile.version,
          headline: careerProfile.headline,
        })
        .from(careerProfile)
        .where(eq(careerProfile.userId, userId));
      expect(profiles).toHaveLength(1);
      expect(profiles[0]!.headline).toBeNull();
      await db.delete(jobListing).where(eq(jobListing.id, jobId));
    });
  },
);
