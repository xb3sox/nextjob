import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { requireDurableSync } from "../db-persistence";
import { listJobsWithFitForUser, setSavedJob } from "../jobs-service";
import { resetStoreForTesting, runInWorkspaceScope } from "../store";
import { loadWorkspaceStore, runWithWorkspace } from "../workspace-context";

/**
 * The deleted-account fence is decided by PostgreSQL, not by one process's
 * memory (#508). Instance B never hears the in-process deletion event that
 * instance A emits, so it must learn from the database that the account is
 * gone. Each test simulates instance A by deleting the user row directly
 * (no `onUserDeleted` in this process). Runs only with
 * NEXTJOB_TEST_DATABASE_URL pointing at a disposable, migrated database.
 */
const TEST_DATABASE_URL = process.env.NEXTJOB_TEST_DATABASE_URL;

const ACCOUNT_DELETED = { status: 401, code: "error.unauthorized" };

const createTestUser = async (): Promise<string> => {
  const { db } = await import("@workspace/db/server");
  const { user } = await import("@workspace/db/schema");
  const id = `it-${randomUUID()}`;
  await db.insert(user).values({
    id,
    name: "Deleted Account Fence Test",
    email: `${id}@example.test`,
    emailVerified: true,
  });
  return id;
};

/** Instance A deletes the account; this process gets no event. */
const deleteOnOtherInstance = async (userId: string): Promise<void> => {
  const { db } = await import("@workspace/db/server");
  const { user } = await import("@workspace/db/schema");
  const { eq } = await import("@workspace/db");
  await db.delete(user).where(eq(user.id, userId));
};

const savedRows = async (userId: string): Promise<number> => {
  const { db } = await import("@workspace/db/server");
  const { careerProfile, savedJob } = await import("@workspace/db/schema");
  const { eq } = await import("@workspace/db");
  const saved = await db
    .select({ id: savedJob.id })
    .from(savedJob)
    .where(eq(savedJob.userId, userId));
  const profiles = await db
    .select({ id: careerProfile.id })
    .from(careerProfile)
    .where(eq(careerProfile.userId, userId));
  return saved.length + profiles.length;
};

describe.skipIf(!TEST_DATABASE_URL)(
  "deleted-account fence across instances (#508)",
  () => {
    beforeAll(() => {
      process.env.DATABASE_URL = TEST_DATABASE_URL;
    });

    beforeEach(() => {
      resetStoreForTesting();
    });

    afterAll(() => {
      delete process.env.DATABASE_URL;
    });

    it("refuses a write from an instance that hydrated before the deletion", async () => {
      const userId = await createTestUser();
      const jobId = await runWithWorkspace(userId, async () => {
        const job = listJobsWithFitForUser(userId, {}).find(
          (item) => !item.isSaved,
        );
        await requireDurableSync(userId);
        return job!.id;
      });

      const inFlight = await loadWorkspaceStore(userId);
      await deleteOnOtherInstance(userId);

      await expect(
        runInWorkspaceScope({ userId, store: inFlight }, async () => {
          setSavedJob(userId, jobId, true);
          await requireDurableSync(userId);
        }),
      ).rejects.toMatchObject(ACCOUNT_DELETED);
      expect(await savedRows(userId)).toBe(0);
    });

    it("refuses a first-time writer that hydrated before the deletion", async () => {
      const userId = await createTestUser();
      const inFlight = await loadWorkspaceStore(userId);
      await deleteOnOtherInstance(userId);

      await expect(
        runInWorkspaceScope({ userId, store: inFlight }, () =>
          requireDurableSync(userId),
        ),
      ).rejects.toMatchObject(ACCOUNT_DELETED);
      expect(await savedRows(userId)).toBe(0);
    });

    it("refuses to load the workspace of an account deleted elsewhere", async () => {
      const userId = await createTestUser();
      await runWithWorkspace(userId, () => requireDurableSync(userId));
      await deleteOnOtherInstance(userId);

      await expect(loadWorkspaceStore(userId)).rejects.toMatchObject(
        ACCOUNT_DELETED,
      );
    });
  },
);
