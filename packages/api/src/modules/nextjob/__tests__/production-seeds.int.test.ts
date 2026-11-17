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
} from "../store";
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

    it("never serves stored sample claims as the user's facts in production", async () => {
      // A pre-fix build stored this user's sample claims.
      const userId = await createTestUser();
      await runWithWorkspace(userId, () =>
        commitWorkspaceChange(userId, () => getUserStore(userId).claims.length),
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
      const claims = await runWithWorkspace(userId, async () =>
        getUserStore(userId).claims.map((claim) => claim.id),
      );
      expect(claims.filter((id) => seedIds.has(id))).toEqual([]);
      expect(claims.some((id) => id.startsWith("claim-real-"))).toBe(true);
    });
  },
);
