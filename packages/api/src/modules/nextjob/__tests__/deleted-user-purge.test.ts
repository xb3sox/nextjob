import { beforeEach, describe, expect, it } from "vitest";

import { emitUserDeleted } from "@workspace/shared/events";

import { captureJobFromPage } from "../jobs-service";
import {
  createFreshUserStore,
  getGlobalJobCatalog,
  getUserStore,
  resetStoreForTesting,
  runInWorkspaceScope,
} from "../store";

const DELETED = "purge-deleted-user";
const KEPT = "purge-kept-user";

const capture = (userId: string) =>
  captureJobFromPage(userId, {
    url: `https://jobs.lever.co/purge-test/${userId}`,
    title: "Senior Data Engineer | Lever",
    text: `Senior Data Engineer
Purge Test Labs is hiring a Senior Data Engineer for its analytics team.
Location: Remote
Required skills: Python, SQL, Airflow`,
  });

describe("process state after an account is deleted", () => {
  beforeEach(() => {
    resetStoreForTesting();
  });

  it("drops the deleted user's store and captured listings only", async () => {
    const deletedJob = await capture(DELETED);
    const keptJob = await capture(KEPT);
    const deletedStore = getUserStore(DELETED);
    deletedStore.profile.headline = "Should not survive";

    await emitUserDeleted(DELETED);

    const catalogIds = getGlobalJobCatalog().map((job) => job.id);
    expect(catalogIds).not.toContain(deletedJob.id);
    expect(catalogIds).toContain(keptJob.id);
    // A fresh store, not the deleted user's cached one.
    expect(getUserStore(DELETED)).not.toBe(deletedStore);
    expect(getUserStore(DELETED).profile.headline).not.toBe(
      "Should not survive",
    );
  });

  it("stops a request that hydrated the account before it was deleted", async () => {
    const store = createFreshUserStore(DELETED);
    await runInWorkspaceScope({ userId: DELETED, store }, async () => {
      expect(getUserStore(DELETED)).toBe(store);
      // The deletion lands while this request is still running.
      await emitUserDeleted(DELETED);
      expect(() => getUserStore(DELETED)).toThrow(/deleted/i);
    });
  });
});
