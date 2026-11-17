import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  createOrPrepareApplication,
  listApplicationsForUser,
} from "../applications-service";
import { getCareerWorkspace, createManualCareerClaim } from "../career-service";
import {
  findWebhookCandidateOwnersInPostgres,
  requireDurableSync,
} from "../db-persistence";
import { listJobsWithFitForUser, toggleSavedJob } from "../jobs-service";
import {
  getCandidateConsent,
  updateCandidateConsent,
} from "../privacy-service";
import { resetStoreForTesting } from "../store";
import {
  processAtsWebhookEventDurably,
  resetWebhookDedupForTesting,
} from "../webhook-service";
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
    const jobIds: string[] = [];

    /** A job listing that only this test run owns. */
    const createTestJob = async (company: string, title: string) => {
      const { db } = await import("@workspace/db/server");
      const { jobListing } = await import("@workspace/db/schema");
      const id = `job-it-${randomUUID()}`;
      await db.insert(jobListing).values({
        id,
        sourceName: "integration-test",
        externalId: id,
        fingerprint: id,
        title,
        companyName: company,
        locationCountry: "SA",
        remote: true,
        workMode: "remote",
        description: `${title} — ${company}`,
        sourceUrl: `https://jobs.example.test/${id}`,
      });
      jobIds.push(id);
      return id;
    };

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
      const { db } = await import("@workspace/db/server");
      const { jobListing, user } = await import("@workspace/db/schema");
      const { inArray } = await import("@workspace/db");
      if (userIds.length > 0) {
        await db.delete(user).where(inArray(user.id, userIds));
      }
      if (jobIds.length > 0) {
        await db.delete(jobListing).where(inArray(jobListing.id, jobIds));
      }
      delete process.env.DATABASE_URL;
    });

    it("scans every legacy row page by page and backfills their keys", async () => {
      const userId = await createTestUser();
      const company = "مؤسسة النجم الرقمية";
      const title = "محلل بيانات";
      const jobIdsForUser = [
        await createTestJob("Northwind Analytics", "Platform Engineer"),
        await createTestJob(company, title),
        await createTestJob("Contoso Labs", "Data Engineer"),
      ];

      await runWithWorkspace(userId, async () => {
        for (const jobId of jobIdsForUser) {
          createOrPrepareApplication(userId, { jobId, language: "ar" });
        }
        await requireDurableSync(userId);
      });

      // Rewind the rows to the pre-key shape, as deployed data has it.
      const { db } = await import("@workspace/db/server");
      const { jobApplication } = await import("@workspace/db/schema");
      const { eq, sql } = await import("@workspace/db");
      await db
        .update(jobApplication)
        .set({
          sourceSnapshot: sql`${jobApplication.sourceSnapshot} - 'companyKey' - 'roleTitleKey'`,
        })
        .where(eq(jobApplication.userId, userId));

      // One row per page: the match is found wherever it sits, with no cap.
      expect(
        await findWebhookCandidateOwnersInPostgres(
          { companies: [company], titles: [title] },
          { legacyPageSize: 1 },
        ),
      ).toEqual([userId]);

      // Every scanned row now carries its keys for the exact keyed path.
      const rows = await db
        .select({ snapshot: jobApplication.sourceSnapshot })
        .from(jobApplication)
        .where(eq(jobApplication.userId, userId));
      expect(rows).toHaveLength(jobIdsForUser.length);
      for (const row of rows) {
        expect(typeof row.snapshot.companyKey).toBe("string");
        expect(typeof row.snapshot.roleTitleKey).toBe("string");
      }

      // And the keyed path alone now resolves the owner.
      expect(
        await findWebhookCandidateOwnersInPostgres({
          companies: [company],
          titles: [title],
        }),
      ).toEqual([userId]);
    });

    it("attributes and persists a webhook for an Arabic company and title", async () => {
      resetWebhookDedupForTesting();
      const userId = await createTestUser();
      const company = "شركة الأفق للتقنية";
      const title = "مهندس برمجيات أول";
      const jobId = await createTestJob(company, title);

      await runWithWorkspace(userId, async () => {
        createOrPrepareApplication(userId, { jobId, language: "ar" });
        await requireDurableSync(userId);
      });

      simulateColdInstance();
      // Hints arrive with different spacing and punctuation than the stored
      // names; the stored keys and the hints share one normalizer.
      expect(
        await findWebhookCandidateOwnersInPostgres({
          companies: [`  ${company}!`],
          titles: [title],
        }),
      ).toEqual([userId]);

      const result = await processAtsWebhookEventDurably("lever", {
        event: "candidateRejected",
        data: { company, position: title },
      });
      expect(result.handled).toBe(true);

      simulateColdInstance();
      const status = await runWithWorkspace(
        userId,
        async () =>
          listApplicationsForUser(userId).find((app) => app.jobId === jobId)
            ?.uiStatus,
      );
      expect(status).toBe("Rejected");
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
