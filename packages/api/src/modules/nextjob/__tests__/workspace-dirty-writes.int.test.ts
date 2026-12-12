import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { requireDurableSync } from "../db-persistence";
import { listJobsWithFitForUser, setSavedJob } from "../jobs-service";
import { resetStoreForTesting, runInWorkspaceScope } from "../store";
import { loadWorkspaceStore, runWithWorkspace } from "../workspace-context";

import type { UserCareerStore } from "../store";

/**
 * A durable sync writes only what the request changed (#507). Same contract
 * as workspace-concurrency.int.test.ts: runs only with
 * NEXTJOB_TEST_DATABASE_URL pointing at a disposable, migrated database.
 */
const TEST_DATABASE_URL = process.env.NEXTJOB_TEST_DATABASE_URL;

const inScopeOf = <T>(
  userId: string,
  store: UserCareerStore,
  fn: () => Promise<T>,
) => runInWorkspaceScope({ userId, store }, fn);

const contact = (userId: string, name: string) => ({
  id: `contact-${randomUUID()}`,
  userId,
  name,
  company: null,
  role: null,
  email: null,
  relationship: "connection",
  notes: null,
  linkedApplicationIds: [],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});

const readVersion = async (userId: string) => {
  const { db } = await import("@workspace/db/server");
  const { careerProfile } = await import("@workspace/db/schema");
  const { eq } = await import("@workspace/db");
  const [row] = await db
    .select({ version: careerProfile.version })
    .from(careerProfile)
    .where(eq(careerProfile.userId, userId));
  return row?.version;
};

const readContacts = async (userId: string) => {
  const { db } = await import("@workspace/db/server");
  const { networkContact } = await import("@workspace/db/schema");
  const { eq } = await import("@workspace/db");
  return db
    .select({
      id: networkContact.id,
      name: networkContact.name,
      updatedAt: networkContact.updatedAt,
    })
    .from(networkContact)
    .where(eq(networkContact.userId, userId));
};

describe.skipIf(!TEST_DATABASE_URL)(
  "dirty-only workspace writes against PostgreSQL (#507)",
  () => {
    const userIds: string[] = [];

    const createTestUser = async (): Promise<string> => {
      const { db } = await import("@workspace/db/server");
      const { user } = await import("@workspace/db/schema");
      const id = `it-${randomUUID()}`;
      await db.insert(user).values({
        id,
        name: "Dirty Writes Test",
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

    it("does not bump the workspace version when nothing changed", async () => {
      const userId = await createTestUser();
      await runWithWorkspace(userId, () => requireDurableSync(userId));
      const before = await readVersion(userId);
      expect(before).toBeGreaterThan(0);

      const store = await loadWorkspaceStore(userId);
      await inScopeOf(userId, store, () => requireDurableSync(userId));

      expect(await readVersion(userId)).toBe(before);
      expect(store.workspaceVersion).toBe(before);
    });

    it("rewrites only the changed row and deletes only the removed one", async () => {
      const userId = await createTestUser();
      const kept = contact(userId, "Kept");
      const edited = contact(userId, "Before");
      const removed = contact(userId, "Removed");
      await runWithWorkspace(userId, async () => {
        const { getUserStore } = await import("../store");
        getUserStore(userId).contacts.push(kept, edited, removed);
        await requireDurableSync(userId);
      });
      const keptBefore = (await readContacts(userId)).find(
        (row) => row.id === kept.id,
      );

      const store = await loadWorkspaceStore(userId);
      await inScopeOf(userId, store, async () => {
        const target = store.contacts.find((item) => item.id === edited.id);
        target!.name = "After";
        store.contacts = store.contacts.filter(
          (item) => item.id !== removed.id,
        );
        await requireDurableSync(userId);
      });

      const rows = await readContacts(userId);
      expect(rows.map((row) => row.id).sort()).toEqual(
        [kept.id, edited.id].sort(),
      );
      expect(rows.find((row) => row.id === edited.id)?.name).toBe("After");
      // The untouched contact was not rewritten.
      expect(
        rows.find((row) => row.id === kept.id)?.updatedAt.toISOString(),
      ).toBe(keptBefore!.updatedAt.toISOString());
    });

    it("unsaves with an explicit delete, leaving saved rows it never read", async () => {
      const userId = await createTestUser();
      const [jobA, jobB] = await runWithWorkspace(userId, async () => {
        const jobs = listJobsWithFitForUser(userId, {}).filter(
          (job) => !job.isSaved && !job.id.startsWith("job-it-"),
        );
        expect(jobs.length).toBeGreaterThanOrEqual(2);
        setSavedJob(userId, jobs[0]!.id, true);
        await requireDurableSync(userId);
        return [jobs[0]!.id, jobs[1]!.id] as const;
      });

      const store = await loadWorkspaceStore(userId);
      // Saved outside this request's snapshot without a version bump.
      const { db } = await import("@workspace/db/server");
      const { savedJob } = await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      await db.insert(savedJob).values({ userId, jobId: jobB });

      await inScopeOf(userId, store, async () => {
        setSavedJob(userId, jobA, false);
        await requireDurableSync(userId);
      });

      const saved = await db
        .select({ jobId: savedJob.jobId })
        .from(savedJob)
        .where(eq(savedJob.userId, userId));
      const savedIds = saved.map((row) => row.jobId);
      expect(savedIds).not.toContain(jobA);
      expect(savedIds).toContain(jobB);
    });
  },
);
