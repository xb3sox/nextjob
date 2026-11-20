import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { WORKSPACE_CONFLICT_CODE, requireDurableSync } from "../db-persistence";
import {
  claimDeviceDigest,
  claimDigestSend,
  isDigestStillWanted,
  loadCurrentDigestSettings,
  giveBackUnsentClaim,
  releaseDeviceDigestClaim,
  releaseDigestClaim,
  releasingClaimOnFailure,
} from "../digest-service";
import {
  listJobsWithFitForUser,
  setSavedJob,
  toggleSavedJob,
} from "../jobs-service";
import { resetStoreForTesting, runInWorkspaceScope } from "../store";
import {
  commitWorkspaceChange,
  loadWorkspaceStore,
  runWithWorkspace,
} from "../workspace-context";

import type { UserCareerStore } from "../store";

/**
 * Concurrent writers against a real PostgreSQL (M1b). Same contract as
 * workspace-durability.int.test.ts: runs only with NEXTJOB_TEST_DATABASE_URL
 * pointing at a disposable, migrated database; test users are deleted
 * afterwards and their rows cascade.
 */
const TEST_DATABASE_URL = process.env.NEXTJOB_TEST_DATABASE_URL;

const simulateColdInstance = () => resetStoreForTesting();

/** Runs `fn` against `store`, as a request that hydrated it would. */
const inScopeOf = <T>(
  userId: string,
  store: UserCareerStore,
  fn: () => Promise<T>,
) => runInWorkspaceScope({ userId, store }, fn);

/** Two unsaved job ids from the catalog, persisted by an initial sync. */
const prepareWorkspace = async (userId: string) =>
  runWithWorkspace(userId, async () => {
    // Seeded stores pre-save a job; toggling it would unsave it. Listings
    // other integration files create (job-it-*) are deleted by those files
    // while this one may still run, so they are never picked.
    const jobs = listJobsWithFitForUser(userId, {}).filter(
      (job) => !job.isSaved && !job.id.startsWith("job-it-"),
    );
    expect(jobs.length).toBeGreaterThanOrEqual(2);
    await requireDurableSync(userId);
    return [jobs[0]!.id, jobs[1]!.id] as const;
  });

/** Saved job ids as a cold instance reads them. */
const savedJobIds = async (userId: string) => {
  simulateColdInstance();
  return runWithWorkspace(userId, async () =>
    listJobsWithFitForUser(userId, { savedOnly: true }).map((j) => j.id),
  );
};

describe.skipIf(!TEST_DATABASE_URL)(
  "concurrent workspace writers against PostgreSQL (M1b)",
  () => {
    const userIds: string[] = [];

    const createTestUser = async (): Promise<string> => {
      const { db } = await import("@workspace/db/server");
      const { user } = await import("@workspace/db/schema");
      const id = `it-${randomUUID()}`;
      await db.insert(user).values({
        id,
        name: "Concurrency Test",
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

    it("refuses a stale writer instead of deleting the other writer's row", async () => {
      const userId = await createTestUser();
      const [jobA, jobB] = await prepareWorkspace(userId);

      // Two requests hydrate the same version of the workspace.
      const storeA = await loadWorkspaceStore(userId);
      const storeB = await loadWorkspaceStore(userId);

      await inScopeOf(userId, storeB, async () => {
        toggleSavedJob(userId, jobB);
        await requireDurableSync(userId);
      });

      // Without the guard, A's mirror-delete would drop B's saved job.
      await expect(
        inScopeOf(userId, storeA, async () => {
          toggleSavedJob(userId, jobA);
          await requireDurableSync(userId);
        }),
      ).rejects.toMatchObject({ code: WORKSPACE_CONFLICT_CODE });

      const saved = await savedJobIds(userId);
      expect(saved).toContain(jobB);
      expect(saved).not.toContain(jobA);
    });

    it("re-applies a stale writer's change on fresh state, keeping both", async () => {
      const userId = await createTestUser();
      const [jobA, jobB] = await prepareWorkspace(userId);

      const storeA = await loadWorkspaceStore(userId);
      const storeB = await loadWorkspaceStore(userId);

      await inScopeOf(userId, storeB, () =>
        commitWorkspaceChange(userId, () => toggleSavedJob(userId, jobB)),
      );
      await inScopeOf(userId, storeA, () =>
        commitWorkspaceChange(userId, () => toggleSavedJob(userId, jobA)),
      );

      expect(await savedJobIds(userId)).toEqual(
        expect.arrayContaining([jobA, jobB]),
      );
    });

    it("keeps a job saved when two stale requests both save it", async () => {
      const userId = await createTestUser();
      const [job] = await prepareWorkspace(userId);

      const storeA = await loadWorkspaceStore(userId);
      const storeB = await loadWorkspaceStore(userId);

      await inScopeOf(userId, storeB, () =>
        commitWorkspaceChange(userId, () => setSavedJob(userId, job, true)),
      );
      // A conflicts, re-hydrates (job already saved) and re-applies the
      // same desired state; a toggle here would have unsaved it.
      await inScopeOf(userId, storeA, () =>
        commitWorkspaceChange(userId, () => setSavedJob(userId, job, true)),
      );

      expect(await savedJobIds(userId)).toContain(job);
    });

    it("lets exactly one of two first-time writers win", async () => {
      const userId = await createTestUser();
      // No career_profile row yet: both writers expect version 0.
      const storeA = await loadWorkspaceStore(userId);
      const storeB = await loadWorkspaceStore(userId);

      const outcomes = await Promise.allSettled([
        inScopeOf(userId, storeA, () => requireDurableSync(userId)),
        inScopeOf(userId, storeB, () => requireDurableSync(userId)),
      ]);

      expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(1);
      const rejected = outcomes.find((o) => o.status === "rejected");
      expect(rejected?.status === "rejected" && rejected.reason).toMatchObject({
        code: WORKSPACE_CONFLICT_CODE,
      });
    });

    it("lets only one instance claim a candidate's digest", async () => {
      const userId = await createTestUser();
      const { db } = await import("@workspace/db/server");
      const { notificationState } = await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      const previous = new Date(Date.now() - 26 * 60 * 60 * 1000);
      await db.insert(notificationState).values({
        userId,
        digestEnabled: true,
        pushEnabled: true,
        emailEnabled: true,
        lastDigestSentAt: previous,
      });

      // Both instances hydrated the same lastDigestSentAt and race to claim.
      const claims = await Promise.all([
        claimDigestSend(
          userId,
          previous.toISOString(),
          new Date().toISOString(),
        ),
        claimDigestSend(
          userId,
          previous.toISOString(),
          new Date(Date.now() + 1).toISOString(),
        ),
      ]);
      expect(claims.filter(Boolean)).toHaveLength(1);

      // A failed delivery gives the claim back for the next run.
      const [row] = await db
        .select({ sentAt: notificationState.lastDigestSentAt })
        .from(notificationState)
        .where(eq(notificationState.userId, userId));
      await releaseDigestClaim(
        userId,
        previous.toISOString(),
        row!.sentAt!.toISOString(),
      );
      const [released] = await db
        .select({ sentAt: notificationState.lastDigestSentAt })
        .from(notificationState)
        .where(eq(notificationState.userId, userId));
      expect(released!.sentAt!.toISOString()).toBe(previous.toISOString());
    });

    it("refuses the digest claim after the user opted out mid-run", async () => {
      const userId = await createTestUser();
      const { db } = await import("@workspace/db/server");
      const { notificationState } = await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      const previous = new Date(Date.now() - 26 * 60 * 60 * 1000);
      await db.insert(notificationState).values({
        userId,
        digestEnabled: true,
        pushEnabled: true,
        emailEnabled: true,
        lastDigestSentAt: previous,
      });

      // The cron already read this candidate as opted in; the user now
      // turns digests off before the claim.
      await db
        .update(notificationState)
        .set({ digestEnabled: false })
        .where(eq(notificationState.userId, userId));

      expect(
        await claimDigestSend(
          userId,
          previous.toISOString(),
          new Date().toISOString(),
        ),
      ).toBe(false);
    });

    it("re-checks opt-ins and consent right before dispatch", async () => {
      const userId = await createTestUser();
      const { db } = await import("@workspace/db/server");
      const { notificationState, privacyConsent } =
        await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      await db.insert(notificationState).values({
        userId,
        digestEnabled: true,
        pushEnabled: true,
        emailEnabled: true,
      });
      // An explicit choice to allow processing (none is the default).
      await db.insert(privacyConsent).values({
        userId,
        dataProcessingConsent: true,
        aiAnalysisConsent: false,
        autoApplyConsent: false,
      });
      expect(
        await claimDigestSend(userId, null, new Date().toISOString()),
      ).toBe(true);
      expect(await isDigestStillWanted(userId)).toBe(true);

      // Opt-out after the claim succeeded, before the push goes out.
      await db
        .update(notificationState)
        .set({ pushEnabled: false })
        .where(eq(notificationState.userId, userId));
      expect(await isDigestStillWanted(userId)).toBe(false);

      // Consent revoked instead: also blocks the send.
      await db
        .update(notificationState)
        .set({ pushEnabled: true })
        .where(eq(notificationState.userId, userId));
      await db
        .update(privacyConsent)
        .set({ dataProcessingConsent: false })
        .where(eq(privacyConsent.userId, userId));
      expect(await isDigestStillWanted(userId)).toBe(false);
    });

    it("lets only one instance claim a phone's digest, and reads the phone back", async () => {
      const userId = await createTestUser();
      const { db } = await import("@workspace/db/server");
      const { pushDevice } = await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      const token = `ExponentPushToken[claim-${randomUUID()}]`;
      await db.insert(pushDevice).values({ userId, expoToken: token });
      // Reported after the run read the device list.
      await db
        .update(pushDevice)
        .set({ timeZone: "Asia/Dubai", locale: "ar" })
        .where(eq(pushDevice.expoToken, token));

      const claimedAt = new Date().toISOString();
      const [first, second] = await Promise.all([
        claimDeviceDigest(userId, token, null, claimedAt),
        claimDeviceDigest(userId, token, null, claimedAt),
      ]);
      const winners = [first, second].filter((device) => device !== null);
      expect(winners).toHaveLength(1);
      expect(winners[0]).toMatchObject({
        timeZone: "Asia/Dubai",
        locale: "ar",
        lastDigestSentAt: claimedAt,
      });

      // Another user cannot claim this phone.
      const otherUser = await createTestUser();
      expect(
        await claimDeviceDigest(otherUser, token, claimedAt, claimedAt),
      ).toBeNull();

      // Given back after a refused push: due again, and claimable.
      await releaseDeviceDigestClaim(userId, token, null, claimedAt);
      const [row] = await db
        .select({ sentAt: pushDevice.lastDigestSentAt })
        .from(pushDevice)
        .where(eq(pushDevice.expoToken, token));
      expect(row?.sentAt).toBeNull();
    });

    it("keeps a newer claim when an older run releases", async () => {
      const userId = await createTestUser();
      const { db } = await import("@workspace/db/server");
      const { pushDevice } = await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      const token = `ExponentPushToken[release-${randomUUID()}]`;
      const newer = new Date();
      await db
        .insert(pushDevice)
        .values({ userId, expoToken: token, lastDigestSentAt: newer });

      // Nothing of the older run's is left to give back: done, not a failure.
      expect(
        await releaseDeviceDigestClaim(
          userId,
          token,
          null,
          new Date(newer.getTime() - 60_000).toISOString(),
        ),
      ).toBe(true);
      const [row] = await db
        .select({ sentAt: pushDevice.lastDigestSentAt })
        .from(pushDevice)
        .where(eq(pushDevice.expoToken, token));
      expect(row?.sentAt?.toISOString()).toBe(newer.toISOString());
    });

    it("counts a release as done only once no claim of its own is left", async () => {
      const userId = await createTestUser();
      const { db } = await import("@workspace/db/server");
      const { notificationState, pushDevice } =
        await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");

      // A phone removed after the claim: nothing to give back.
      const removed = `ExponentPushToken[removed-${randomUUID()}]`;
      const claimedAt = new Date().toISOString();
      await db.insert(pushDevice).values({
        userId,
        expoToken: removed,
        lastDigestSentAt: new Date(claimedAt),
      });
      await db.delete(pushDevice).where(eq(pushDevice.expoToken, removed));
      expect(
        await releaseDeviceDigestClaim(userId, removed, null, claimedAt),
      ).toBe(true);

      // The account claim, released for real.
      await db.insert(notificationState).values({
        userId,
        digestEnabled: true,
        emailEnabled: true,
        lastDigestSentAt: new Date(claimedAt),
      });
      expect(await releaseDigestClaim(userId, null, claimedAt)).toBe(true);
      const [state] = await db
        .select({ sentAt: notificationState.lastDigestSentAt })
        .from(notificationState)
        .where(eq(notificationState.userId, userId));
      expect(state?.sentAt).toBeNull();
    });

    it("reports a release whose update matched nothing while the claim is still in place", async () => {
      const userId = await createTestUser();
      const { db } = await import("@workspace/db/server");
      const { pushDevice } = await import("@workspace/db/schema");
      const { eq, sql } = await import("@workspace/db");
      const token = `ExponentPushToken[blocked-${randomUUID()}]`;
      const claimedAt = new Date().toISOString();
      await db.insert(pushDevice).values({
        userId,
        expoToken: token,
        lastDigestSentAt: new Date(claimedAt),
      });

      // The database silently drops updates to this one phone, so the
      // compare-and-set matches no row while the claim stays.
      await db.execute(sql`
        create or replace function it_drop_blocked_update() returns trigger
        language plpgsql as $fn$
        begin
          if new.expo_token like 'ExponentPushToken[blocked-%' then
            return null;
          end if;
          return new;
        end $fn$`);
      await db.execute(
        sql`create trigger it_drop_blocked_update before update on push_device for each row execute function it_drop_blocked_update()`,
      );
      try {
        expect(
          await releaseDeviceDigestClaim(userId, token, null, claimedAt),
        ).toBe(false);
        expect(
          await giveBackUnsentClaim(
            userId,
            () => releaseDeviceDigestClaim(userId, token, null, claimedAt),
            0,
          ),
        ).toBe(false);
      } finally {
        await db.execute(
          sql`drop trigger if exists it_drop_blocked_update on push_device`,
        );
        await db.execute(sql`drop function if exists it_drop_blocked_update()`);
      }
      const [row] = await db
        .select({ sentAt: pushDevice.lastDigestSentAt })
        .from(pushDevice)
        .where(eq(pushDevice.expoToken, token));
      expect(row?.sentAt?.toISOString()).toBe(claimedAt);
    });

    it("sends with the quiet hours, zone and language saved after the claim", async () => {
      const userId = await createTestUser();
      const { db } = await import("@workspace/db/server");
      const { notificationState, privacyConsent } =
        await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      await db.insert(notificationState).values({
        userId,
        digestEnabled: true,
        pushEnabled: true,
        emailEnabled: true,
      });
      await db.insert(privacyConsent).values({
        userId,
        dataProcessingConsent: true,
        aiAnalysisConsent: false,
        autoApplyConsent: false,
      });
      const runSettings = {
        pushEnabled: true,
        emailEnabled: true,
        quietHoursStart: "22:00",
        quietHoursEnd: "07:00",
        timeZone: null,
        locale: null,
      };
      expect(
        await claimDigestSend(userId, null, new Date().toISOString()),
      ).toBe(true);

      // Saved in settings while the run was working.
      await db
        .update(notificationState)
        .set({
          quietHoursStart: "08:00",
          quietHoursEnd: "18:00",
          timeZone: "Asia/Dubai",
          locale: "ar",
        })
        .where(eq(notificationState.userId, userId));
      expect(await loadCurrentDigestSettings(userId, runSettings)).toEqual({
        pushEnabled: true,
        emailEnabled: true,
        quietHoursStart: "08:00",
        quietHoursEnd: "18:00",
        timeZone: "Asia/Dubai",
        locale: "ar",
      });

      // A stored value this runtime does not know falls back.
      await db
        .update(notificationState)
        .set({ timeZone: "Mars/Olympus_Mons", locale: "fr" })
        .where(eq(notificationState.userId, userId));
      expect(
        await loadCurrentDigestSettings(userId, runSettings),
      ).toMatchObject({ timeZone: null, locale: null });
    });

    it("gives the digest claim back when a pre-send read fails", async () => {
      const userId = await createTestUser();
      const { db } = await import("@workspace/db/server");
      const { notificationState } = await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      const previous = new Date(Date.now() - 26 * 60 * 60 * 1000);
      await db.insert(notificationState).values({
        userId,
        digestEnabled: true,
        pushEnabled: true,
        emailEnabled: true,
        lastDigestSentAt: previous,
      });
      const claimedAt = new Date().toISOString();
      expect(
        await claimDigestSend(userId, previous.toISOString(), claimedAt),
      ).toBe(true);

      await expect(
        releasingClaimOnFailure(userId, previous.toISOString(), claimedAt, () =>
          Promise.reject(new Error("database unavailable")),
        ),
      ).rejects.toThrow("database unavailable");

      const [row] = await db
        .select({ sentAt: notificationState.lastDigestSentAt })
        .from(notificationState)
        .where(eq(notificationState.userId, userId));
      expect(row!.sentAt!.toISOString()).toBe(previous.toISOString());
    });
  },
);
