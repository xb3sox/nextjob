import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { saveApplicationReply } from "../application-replies";
import {
  createOrPrepareApplication,
  listApplicationsForUser,
} from "../applications-service";
import { getCareerWorkspace, createManualCareerClaim } from "../career-service";
import {
  applyWebhookMatchKeyBackfill,
  backfillLegacyWebhookMatchKeys,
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

    /**
     * Three applications for one user, rewound to the pre-key shape that
     * deployed data has. The Arabic one is the webhook target.
     */
    const createLegacyApplications = async () => {
      const userId = await createTestUser();
      // Unique per call, so tests never match each other's applications.
      const company = `مؤسسة النجم الرقمية ${randomUUID().slice(0, 8)}`;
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
      const { db } = await import("@workspace/db/server");
      const { jobApplication } = await import("@workspace/db/schema");
      const { eq, sql } = await import("@workspace/db");
      await db
        .update(jobApplication)
        .set({
          sourceSnapshot: sql`${jobApplication.sourceSnapshot} - 'companyKey' - 'roleTitleKey'`,
          companyTokens: null,
          roleTitleTokens: null,
        })
        .where(eq(jobApplication.userId, userId));
      const snapshots = async () =>
        db
          .select({
            companyTokens: jobApplication.companyTokens,
            roleTitleTokens: jobApplication.roleTitleTokens,
          })
          .from(jobApplication)
          .where(eq(jobApplication.userId, userId));
      return { userId, company, title, snapshots };
    };

    it("matches legacy rows page by page without writing to them", async () => {
      const { userId, company, title, snapshots } =
        await createLegacyApplications();

      expect(
        await findWebhookCandidateOwnersInPostgres(
          { companies: [company], titles: [title] },
          { legacyPageSize: 1 },
        ),
      ).toEqual([userId]);
      // The request path is read-only: match words are the backfill's job.
      for (const snapshot of await snapshots()) {
        expect(snapshot.companyTokens).toBeNull();
      }
    });

    it("defers with a retryable 503 instead of acknowledging an incomplete search", async () => {
      const { company, title } = await createLegacyApplications();

      await expect(
        findWebhookCandidateOwnersInPostgres(
          { companies: [company], titles: [title] },
          { legacyPageSize: 1, maxLegacyRows: 1 },
        ),
      ).rejects.toMatchObject({ code: "error.webhookLookupDeferred" });
    });

    it("treats a scan that ends exactly on the budget as complete", async () => {
      const { userId, company, title } = await createLegacyApplications();
      const { db } = await import("@workspace/db/server");
      const { jobApplication } = await import("@workspace/db/schema");
      const { sql } = await import("@workspace/db");
      const [count] = await db
        .select({ legacyRows: sql<number>`count(*)::int` })
        .from(jobApplication)
        .where(sql`${jobApplication.companyTokens} is null`);

      // One row per page and a budget of exactly every legacy row: the last
      // page is full, yet nothing remains, so this must not defer.
      expect(
        await findWebhookCandidateOwnersInPostgres(
          { companies: [company], titles: [title] },
          { legacyPageSize: 1, maxLegacyRows: count!.legacyRows },
        ),
      ).toEqual([userId]);
    });

    it("backfills keys in the background, never over a rewritten snapshot", async () => {
      const { userId, company, title, snapshots } =
        await createLegacyApplications();
      const { db } = await import("@workspace/db/server");
      const { jobApplication } = await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      const [someRow] = await db
        .select({ id: jobApplication.id })
        .from(jobApplication)
        .where(eq(jobApplication.userId, userId))
        .limit(1);

      // Values read before a concurrent sync rewrote the row: skipped.
      expect(
        await applyWebhookMatchKeyBackfill([
          { id: someRow!.id, company: "Stale Name", title: "Stale Title" },
        ]),
      ).toBe(0);

      const run = await backfillLegacyWebhookMatchKeys();
      expect(run.updated).toBeGreaterThanOrEqual(3);
      for (const snapshot of await snapshots()) {
        expect(snapshot.companyTokens?.length).toBeGreaterThan(0);
        expect(snapshot.roleTitleTokens?.length).toBeGreaterThan(0);
      }

      // The keyed path alone now resolves the owner, with no legacy budget.
      expect(
        await findWebhookCandidateOwnersInPostgres(
          { companies: [company], titles: [title] },
          { maxLegacyRows: 0 },
        ),
      ).toEqual([userId]);
    });

    it("leaves a single Arabic company and title match unassigned", async () => {
      resetWebhookDedupForTesting();
      const userId = await createTestUser();
      // Webhooks only change the workspace of an owner who consented.
      await updateCandidateConsent(userId, { dataProcessingConsent: true });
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
      expect(result.handled).toBe(false);

      simulateColdInstance();
      const status = await runWithWorkspace(
        userId,
        async () =>
          listApplicationsForUser(userId).find((app) => app.jobId === jobId)
            ?.uiStatus,
      );
      expect(status).toBe("Needs Approval");
    });

    it("records a delivery once even when another instance replays it", async () => {
      resetWebhookDedupForTesting();
      const userId = await createTestUser();
      // Webhooks only change the workspace of an owner who consented.
      await updateCandidateConsent(userId, { dataProcessingConsent: true });
      const company = `Replay Robotics ${randomUUID().slice(0, 8)}`;
      const title = "Staff Platform Engineer";
      const jobId = await createTestJob(company, title);
      const applicationId = await runWithWorkspace(userId, async () => {
        const { application } = createOrPrepareApplication(userId, {
          jobId,
          language: "en",
        });
        saveApplicationReply(userId, {
          action: "associate",
          applicationId: application.id,
          association: {
            provider: "lever",
            externalId: "synthetic-opportunity",
          },
        });
        await requireDurableSync(userId);
        return application.id;
      });
      const delivery = {
        event: "candidateStageChange",
        applicationId,
        data: {
          opportunityId: "synthetic-opportunity",
          company,
          position: title,
        },
      };

      simulateColdInstance();
      expect(
        (await processAtsWebhookEventDurably("lever", delivery, true)).handled,
      ).toBe(true);

      // Another instance (or a restart): no in-memory dedup survives.
      resetWebhookDedupForTesting();
      simulateColdInstance();
      const replay = await processAtsWebhookEventDurably(
        "lever",
        delivery,
        true,
      );
      expect(replay.handled).toBe(false);
      expect(replay.details?.resolution).toBe("duplicate_suppressed");

      simulateColdInstance();
      const webhookEvents = await runWithWorkspace(userId, async () =>
        (
          listApplicationsForUser(userId).find((app) => app.jobId === jobId)
            ?.events ?? []
        ).filter((event) => event.reason.startsWith("ATS webhook event")),
      );
      expect(webhookEvents).toHaveLength(1);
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

    it("counts applications made on another instance toward the plan quota", async () => {
      const userId = await createTestUser();
      await runWithWorkspace(userId, async () => {
        const jobs = listJobsWithFitForUser(userId, {}).slice(0, 2);
        expect(jobs).toHaveLength(2);
        for (const job of jobs) {
          createOrPrepareApplication(userId, { jobId: job.id, language: "en" });
        }
        await requireDurableSync(userId);
      });

      // The quota check (`assertApplicationQuota`) reads this count; a cold
      // instance must see both, not start again from zero.
      simulateColdInstance();
      const count = await runWithWorkspace(
        userId,
        async () => listApplicationsForUser(userId).length,
      );
      expect(count).toBe(2);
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
