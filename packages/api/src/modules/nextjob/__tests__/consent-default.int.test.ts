import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { runDailyDigest } from "../digest-service";
import {
  getCandidateConsent,
  updateCandidateConsent,
} from "../privacy-service";
import { resetStoreForTesting } from "../store";

/**
 * Explicit consent against a real PostgreSQL (M2b): a user with no stored
 * choice consents to nothing and is asked once; a saved choice, even "no",
 * is kept. Runs only with NEXTJOB_TEST_DATABASE_URL pointing at a
 * disposable, migrated database; test users are deleted afterwards.
 */
const TEST_DATABASE_URL = process.env.NEXTJOB_TEST_DATABASE_URL;

describe.skipIf(!TEST_DATABASE_URL)(
  "explicit consent against PostgreSQL (M2b)",
  () => {
    const userIds: string[] = [];

    const createTestUser = async (): Promise<string> => {
      const { db } = await import("@workspace/db/server");
      const { user } = await import("@workspace/db/schema");
      const id = `it-${randomUUID()}`;
      await db.insert(user).values({
        id,
        name: "Consent Default Test",
        email: `${id}@example.test`,
        emailVerified: true,
      });
      userIds.push(id);
      return id;
    };

    beforeAll(async () => {
      process.env.DATABASE_URL = TEST_DATABASE_URL;
      await import("@workspace/db/server");
    }, 30_000);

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

    it("consents to nothing until the user chooses", async () => {
      const userId = await createTestUser();

      expect(await getCandidateConsent(userId)).toMatchObject({
        dataProcessingConsent: false,
        aiAnalysisConsent: false,
        autoApplyConsent: false,
        hasChosen: false,
      });
    });

    it("keeps a saved choice, including declining everything", async () => {
      const yes = await createTestUser();
      const no = await createTestUser();
      await updateCandidateConsent(yes, {
        dataProcessingConsent: true,
        aiAnalysisConsent: false,
      });
      await updateCandidateConsent(no, {
        dataProcessingConsent: false,
        aiAnalysisConsent: false,
        autoApplyConsent: false,
      });

      resetStoreForTesting();
      expect(await getCandidateConsent(yes)).toMatchObject({
        dataProcessingConsent: true,
        aiAnalysisConsent: false,
        hasChosen: true,
      });
      // Not asked again: declining is a choice.
      expect(await getCandidateConsent(no)).toMatchObject({
        dataProcessingConsent: false,
        hasChosen: true,
      });
    });

    it("never runs the digest for a user who has not allowed processing", async () => {
      const userId = await createTestUser();
      const { db } = await import("@workspace/db/server");
      const { notificationState, pushDevice } =
        await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      await db.insert(notificationState).values({
        userId,
        digestEnabled: true,
        pushEnabled: true,
      });
      await db.insert(pushDevice).values({
        userId,
        expoToken: `ExponentPushToken[consent-${randomUUID()}]`,
      });

      await runDailyDigest();

      // Skipped before its workspace is loaded: no digest claimed.
      const [state] = await db
        .select({ sentAt: notificationState.lastDigestSentAt })
        .from(notificationState)
        .where(eq(notificationState.userId, userId));
      expect(state?.sentAt).toBeNull();
    });
  },
);
