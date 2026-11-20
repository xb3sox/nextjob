import { randomUUID } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { listJobsWithFitForUser, setSavedJob } from "../jobs-service";
import {
  getGlobalJobCatalog,
  getUserStore,
  resetStoreForTesting,
  SEED_JOB_IDS,
  seedCareerRecordIdsFor,
  seedMarkersFor,
} from "../store";
import { generateTailoredDocumentForJob } from "../tailoring-service";
import { commitWorkspaceChange, runWithWorkspace } from "../workspace-context";

/**
 * Sample listings an earlier build wrote to PostgreSQL stay out of the
 * production catalog (M1d). Rows are left in place: a user who saved one
 * still sees it. Runs only with NEXTJOB_TEST_DATABASE_URL pointing at a
 * disposable, migrated database; test users are deleted afterwards.
 */
const TEST_DATABASE_URL = process.env.NEXTJOB_TEST_DATABASE_URL;

const SEED_JOB = SEED_JOB_IDS[0]!;

const simulateColdInstance = () => resetStoreForTesting();

describe.skipIf(!TEST_DATABASE_URL)(
  "sample listings in production against PostgreSQL (M1d)",
  () => {
    const userIds: string[] = [];

    const createTestUser = async (): Promise<string> => {
      const { db } = await import("@workspace/db/server");
      const { user } = await import("@workspace/db/schema");
      const id = `it-${randomUUID()}`;
      await db.insert(user).values({
        id,
        name: "Production Seeds Test",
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

    afterEach(() => {
      vi.unstubAllEnvs();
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

    it("skips stored sample listings but keeps one a user saved", async () => {
      // A pre-fix build: sample listings are written, and a user saves one.
      const earlyUser = await createTestUser();
      await runWithWorkspace(earlyUser, () =>
        commitWorkspaceChange(earlyUser, () =>
          setSavedJob(earlyUser, SEED_JOB, true),
        ),
      );

      vi.stubEnv("NODE_ENV", "production");
      simulateColdInstance();
      const newUser = await createTestUser();
      const newUserJobs = await runWithWorkspace(newUser, async () =>
        listJobsWithFitForUser(newUser, {}).map((job) => job.id),
      );
      expect(newUserJobs.filter((id) => SEED_JOB_IDS.includes(id))).toEqual([]);
      expect(
        getGlobalJobCatalog().filter((job) => SEED_JOB_IDS.includes(job.id)),
      ).toEqual([]);

      // The early user's saved sample listing still loads for them.
      const saved = await runWithWorkspace(earlyUser, async () =>
        listJobsWithFitForUser(earlyUser, { savedOnly: true }).map(
          (job) => job.id,
        ),
      );
      expect(saved).toContain(SEED_JOB);
    });

    it("never serves a stored seeded workspace as the user's own in production", async () => {
      // A pre-fix build stored this user's seeded workspace, including a
      // resume tailored from the sample claims.
      const userId = await createTestUser();
      await runWithWorkspace(userId, () =>
        commitWorkspaceChange(userId, () =>
          generateTailoredDocumentForJob(userId, {
            jobId: SEED_JOB,
            language: "en",
            includeCoverLetter: false,
          }),
        ),
      );
      const { db } = await import("@workspace/db/server");
      const { careerClaim } = await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      const stored = await db
        .select({ id: careerClaim.id })
        .from(careerClaim)
        .where(eq(careerClaim.userId, userId));
      const seedIds = seedCareerRecordIdsFor(userId);
      expect(stored.some((row) => seedIds.has(row.id))).toBe(true);
      const { tailoredDocument } = await import("@workspace/db/schema");
      const storedDocuments = await db
        .select({ id: tailoredDocument.id })
        .from(tailoredDocument)
        .where(eq(tailoredDocument.userId, userId));
      expect(storedDocuments.length).toBeGreaterThan(0);
      // And one real claim of their own.
      await db.insert(careerClaim).values({
        id: `claim-real-${randomUUID()}`,
        userId,
        type: "skill",
        title: "TypeScript",
        verificationStatus: "verified",
      });

      vi.stubEnv("NODE_ENV", "production");
      simulateColdInstance();
      const workspace = await runWithWorkspace(userId, async () => {
        const store = getUserStore(userId);
        return {
          claims: store.claims.map((claim) => claim.id),
          documents: store.tailoredDocuments.length,
          headline: store.profile.headline,
          targetRoles: store.preferences.targetRoles,
        };
      });
      const markers = seedMarkersFor(userId);
      expect(workspace.claims.filter((id) => seedIds.has(id))).toEqual([]);
      expect(workspace.claims.some((id) => id.startsWith("claim-real-"))).toBe(
        true,
      );
      expect(workspace.documents).toBe(0);
      expect(workspace.headline).not.toBe(markers.headline);
      expect(workspace.targetRoles).not.toEqual(markers.targetRoles);
    });

    it("keeps a user's own edits to a seeded profile and preferences", async () => {
      const userId = await createTestUser();
      // Seeded workspace stored by a pre-fix build; the user then changed
      // one profile field and one preference, leaving the rest as seeded.
      await runWithWorkspace(userId, () =>
        commitWorkspaceChange(userId, () => {
          const store = getUserStore(userId);
          store.profile.location = "Amman, Jordan";
          store.preferences.dailyApplicationCap = 3;
        }),
      );

      vi.stubEnv("NODE_ENV", "production");
      simulateColdInstance();
      // Any later write syncs the hydrated workspace back.
      await runWithWorkspace(userId, () =>
        commitWorkspaceChange(userId, () => undefined),
      );
      simulateColdInstance();
      const after = await runWithWorkspace(userId, async () => {
        const store = getUserStore(userId);
        return {
          location: store.profile.location,
          headline: store.profile.headline,
          cap: store.preferences.dailyApplicationCap,
          targetRoles: store.preferences.targetRoles,
        };
      });
      const markers = seedMarkersFor(userId);
      expect(after.location).toBe("Amman, Jordan");
      expect(after.cap).toBe(3);
      expect(after.headline).not.toBe(markers.headline);
      expect(after.targetRoles).not.toEqual(markers.targetRoles);
    });
  },
);
