import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  captureJobFromPage,
  listJobsWithFitForUser,
  setSavedJob,
} from "../jobs-service";
import { getGlobalJobCatalog, resetStoreForTesting } from "../store";
import { commitWorkspaceChange, runWithWorkspace } from "../workspace-context";

/**
 * Captured listings are private to their owner across instances (M1d).
 * Runs only with NEXTJOB_TEST_DATABASE_URL pointing at a disposable,
 * migrated database; test users are deleted afterwards and their rows,
 * captured listings included, cascade.
 */
const TEST_DATABASE_URL = process.env.NEXTJOB_TEST_DATABASE_URL;

const simulateColdInstance = () => resetStoreForTesting();

const visibleJobIds = (userId: string) =>
  runWithWorkspace(userId, async () =>
    listJobsWithFitForUser(userId, {}).map((job) => job.id),
  );

/** Captures a unique page for `userId`, then unsaves it. */
const captureThenUnsave = async (userId: string) => {
  const payload = {
    url: `https://jobs.lever.co/ownership-it/${randomUUID()}`,
    title: "Principal Platform Engineer | Lever",
    text: `Principal Platform Engineer
Ownership Test Labs is hiring a Principal Platform Engineer for its runtime team.
Location: Remote
Required skills: Go, Kubernetes, PostgreSQL`,
  };
  return runWithWorkspace(userId, async () => {
    const { id } = await commitWorkspaceChange(
      userId,
      () => captureJobFromPage(userId, payload),
      { retryOnConflict: false },
    );
    await commitWorkspaceChange(userId, () => setSavedJob(userId, id, false));
    return id;
  });
};

describe.skipIf(!TEST_DATABASE_URL)(
  "captured job ownership against PostgreSQL (M1d)",
  () => {
    const userIds: string[] = [];

    const createTestUser = async (): Promise<string> => {
      const { db } = await import("@workspace/db/server");
      const { user } = await import("@workspace/db/schema");
      const id = `it-${randomUUID()}`;
      await db.insert(user).values({
        id,
        name: "Capture Ownership Test",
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
      simulateColdInstance();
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

    it("drops a capture removed in PostgreSQL from this process on the next read", async () => {
      const owner = await createTestUser();
      const jobId = await captureThenUnsave(owner);
      // Still in this process's catalog after the capture request.
      expect(getGlobalJobCatalog().some((job) => job.id === jobId)).toBe(true);

      // Removed through another instance (erasure there).
      const { db } = await import("@workspace/db/server");
      const { jobListing } = await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      await db.delete(jobListing).where(eq(jobListing.id, jobId));

      expect(await visibleJobIds(owner)).not.toContain(jobId);
      expect(getGlobalJobCatalog().some((job) => job.id === jobId)).toBe(false);
    });

    it("stores the owner and never loads the listing for another user", async () => {
      const owner = await createTestUser();
      const other = await createTestUser();
      const jobId = await captureThenUnsave(owner);

      const { db } = await import("@workspace/db/server");
      const { jobListing } = await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      const [row] = await db
        .select({ owner: jobListing.capturedByUserId })
        .from(jobListing)
        .where(eq(jobListing.id, jobId));
      expect(row?.owner).toBe(owner);

      simulateColdInstance();
      expect(await visibleJobIds(other)).not.toContain(jobId);
      // Not even held in this process's catalog after the other user's read.
      expect(getGlobalJobCatalog().map((job) => job.id)).not.toContain(jobId);
    });

    it("loads the owner's unsaved capture even while the catalog is fresh", async () => {
      const owner = await createTestUser();
      const other = await createTestUser();
      const jobId = await captureThenUnsave(owner);

      // Another user's request refreshes the public catalog first; the
      // owner's read within the refresh window still finds their capture.
      simulateColdInstance();
      await visibleJobIds(other);
      expect(await visibleJobIds(owner)).toContain(jobId);
    });
  },
);
