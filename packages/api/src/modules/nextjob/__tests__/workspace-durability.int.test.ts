import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { getCareerWorkspace, createManualCareerClaim } from "../career-service";
import { requireDurableSync } from "../db-persistence";
import { listJobsWithFitForUser, toggleSavedJob } from "../jobs-service";
import {
  getCandidateConsent,
  updateCandidateConsent,
} from "../privacy-service";
import { resetStoreForTesting } from "../store";
import { runWithWorkspace } from "../workspace-context";

/**
 * Real-PostgreSQL durability checks. Runs only when NEXTJOB_TEST_DATABASE_URL
 * points at a disposable, migrated database (CI provides one; locally use a
 * separate database, never the dev one). Each test user is created here and
 * deleted afterwards; career rows cascade with it.
 */
const TEST_DATABASE_URL = process.env.NEXTJOB_TEST_DATABASE_URL;

/** A cold instance: nothing cached in this process survives. */
const simulateColdInstance = () => resetStoreForTesting();

describe.skipIf(!TEST_DATABASE_URL)(
  "workspace durability against PostgreSQL (M1a)",
  () => {
    const userIds: string[] = [];

    const createTestUser = async (): Promise<string> => {
      const { db } = await import("@workspace/db/server");
      const { user } = await import("@workspace/db/schema");
      const id = `it-${randomUUID()}`;
      await db.insert(user).values({
        id,
        name: "Durability Test",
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

    it("returns a claim written by one instance from a cold instance", async () => {
      const userId = await createTestUser();
      const title = `Durability claim ${randomUUID()}`;

      await runWithWorkspace(userId, async () => {
        createManualCareerClaim(userId, {
          category: "skill",
          title,
          description: "Written by instance A",
          skills: ["PostgreSQL"],
        });
        await requireDurableSync(userId);
      });

      simulateColdInstance();

      const claims = await runWithWorkspace(
        userId,
        async () => getCareerWorkspace(userId).claims,
      );
      expect(claims.some((claim) => claim.title === title)).toBe(true);
    });

    it("returns a saved job written by one instance from a cold instance", async () => {
      const userId = await createTestUser();

      const jobId = await runWithWorkspace(userId, async () => {
        const job = listJobsWithFitForUser(userId, {})[0];
        expect(job).toBeDefined();
        toggleSavedJob(userId, job!.id);
        await requireDurableSync(userId);
        return job!.id;
      });

      simulateColdInstance();

      const saved = await runWithWorkspace(userId, async () =>
        listJobsWithFitForUser(userId, { savedOnly: true }).map((j) => j.id),
      );
      expect(saved).toContain(jobId);
    });

    it("sees a consent revocation made by another instance", async () => {
      const userId = await createTestUser();

      // This instance stores and reads consent (before M1a it cached it).
      await runWithWorkspace(userId, async () => {
        await updateCandidateConsent(userId, { aiAnalysisConsent: true });
        expect((await getCandidateConsent(userId)).aiAnalysisConsent).toBe(
          true,
        );
      });

      // Another instance revokes AI consent. It writes straight to the
      // database, bypassing anything this process holds in memory.
      const { db } = await import("@workspace/db/server");
      const { privacyConsent } = await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      await db
        .update(privacyConsent)
        .set({ aiAnalysisConsent: false, updatedAt: new Date() })
        .where(eq(privacyConsent.userId, userId));

      const consent = await runWithWorkspace(userId, async () =>
        getCandidateConsent(userId),
      );
      expect(consent.aiAnalysisConsent).toBe(false);
    });
  },
);
