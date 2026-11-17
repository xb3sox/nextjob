import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getStatusCode } from "@workspace/shared/utils";

import { purgeExpiredSharedCounters } from "../../../lib/shared-counter";
import { enforceUserRateLimit } from "../../../rate-limit";
import {
  CAPTURE_CLAIM_TTL_MINUTES,
  consumeCaptureBudget,
  MAX_CAPTURED_JOBS_PER_USER,
} from "../store";

/**
 * Shared counters against a real PostgreSQL (M2a): limits hold across API
 * instances and under concurrency. Runs only with NEXTJOB_TEST_DATABASE_URL
 * pointing at a disposable, migrated database; test users are deleted
 * afterwards and their counters cascade.
 */
const TEST_DATABASE_URL = process.env.NEXTJOB_TEST_DATABASE_URL;

/** One API instance: its own Hono app and limiter middleware. */
const createInstance = (userId: string, bucket: string, limit: number) =>
  new Hono()
    .onError((err, c) => c.json({}, getStatusCode(err) as 500))
    .use(
      createMiddleware<{ Variables: { user: { id: string } } }>(
        async (c, next) => {
          c.set("user", { id: userId });
          await next();
        },
      ),
    )
    .get("/", enforceUserRateLimit({ limit, bucket }), (c) => c.json({}));

describe.skipIf(!TEST_DATABASE_URL)(
  "shared rate limits against PostgreSQL (M2a)",
  () => {
    const userIds: string[] = [];

    const createTestUser = async (): Promise<string> => {
      const { db } = await import("@workspace/db/server");
      const { user } = await import("@workspace/db/schema");
      const id = `it-${randomUUID()}`;
      await db.insert(user).values({
        id,
        name: "Rate Limit Test",
        email: `${id}@example.test`,
        emailVerified: true,
      });
      userIds.push(id);
      return id;
    };

    beforeAll(() => {
      process.env.DATABASE_URL = TEST_DATABASE_URL;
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

    it("enforces one limit across two instances under concurrency", async () => {
      const userId = await createTestUser();
      const bucket = `it-${randomUUID().slice(0, 8)}`;
      const instances = [
        createInstance(userId, bucket, 3),
        createInstance(userId, bucket, 3),
      ];

      const statuses = await Promise.all(
        Array.from({ length: 8 }, async (_, i) => {
          const res = await instances[i % 2]!.request("/");
          return res.status;
        }),
      );

      expect(statuses.filter((status) => status === 200)).toHaveLength(3);
      expect(statuses.filter((status) => status === 429)).toHaveLength(5);
    });

    it("never lets concurrent captures overspend the budget", async () => {
      const userId = await createTestUser();
      const attempts = MAX_CAPTURED_JOBS_PER_USER + 7;

      const outcomes = await Promise.allSettled(
        Array.from({ length: attempts }, (_, i) =>
          consumeCaptureBudget(userId, `job-cap-it-${userId}-${i}`),
        ),
      );

      expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(
        MAX_CAPTURED_JOBS_PER_USER,
      );
      const { db } = await import("@workspace/db/server");
      const { captureClaim } = await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      // Refused attempts left no claim behind.
      const claims = await db
        .select({ jobId: captureClaim.jobId })
        .from(captureClaim)
        .where(eq(captureClaim.userId, userId));
      expect(claims).toHaveLength(MAX_CAPTURED_JOBS_PER_USER);
    });

    it("charges two concurrent captures of one page once", async () => {
      const userId = await createTestUser();
      const page = `job-cap-it-${userId}-same`;

      const outcomes = await Promise.allSettled([
        consumeCaptureBudget(userId, page),
        consumeCaptureBudget(userId, page),
      ]);

      expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(1);
      const refused = outcomes.find((o) => o.status === "rejected");
      expect(refused?.status === "rejected" && refused.reason).toMatchObject({
        code: "error.captureInProgress",
      });
    });

    it("stops counting a claim its capture never finished", async () => {
      const userId = await createTestUser();
      const { db } = await import("@workspace/db/server");
      const { captureClaim } = await import("@workspace/db/schema");
      // A full budget of claims left by captures that died (no listing, no
      // refund), all older than the claim lifetime.
      const old = new Date(
        Date.now() - (CAPTURE_CLAIM_TTL_MINUTES + 1) * 60_000,
      );
      await db.insert(captureClaim).values(
        Array.from({ length: MAX_CAPTURED_JOBS_PER_USER }, (_, i) => ({
          jobId: `job-cap-it-${userId}-stale-${i}`,
          userId,
          createdAt: old,
        })),
      );

      await expect(
        consumeCaptureBudget(userId, `job-cap-it-${userId}-fresh`),
      ).resolves.toBeUndefined();
      // Retrying a page whose earlier claim went stale takes it over.
      await expect(
        consumeCaptureBudget(userId, `job-cap-it-${userId}-stale-0`),
      ).resolves.toBeUndefined();
    });

    it("purges ended windows and keeps lifetime budgets", async () => {
      const userId = await createTestUser();
      const { db } = await import("@workspace/db/server");
      const { rateLimitCounter } = await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      await db.insert(rateLimitCounter).values([
        {
          key: `user:old:${userId}`,
          windowStart: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
          count: 4,
          userId,
        },
        {
          key: `user:recent:${userId}`,
          windowStart: new Date(Date.now() - 60 * 60 * 1000),
          count: 2,
          userId,
        },
      ]);
      const { captureClaim } = await import("@workspace/db/schema");
      await db.insert(captureClaim).values([
        {
          jobId: `job-cap-it-${userId}-old`,
          userId,
          createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        },
        { jobId: `job-cap-it-${userId}-new`, userId },
      ]);

      expect(await purgeExpiredSharedCounters()).toBeGreaterThanOrEqual(2);

      const keys = (
        await db
          .select({ key: rateLimitCounter.key })
          .from(rateLimitCounter)
          .where(eq(rateLimitCounter.userId, userId))
      ).map((row) => row.key);
      expect(keys).not.toContain(`user:old:${userId}`);
      expect(keys).toContain(`user:recent:${userId}`);
      const claimIds = (
        await db
          .select({ jobId: captureClaim.jobId })
          .from(captureClaim)
          .where(eq(captureClaim.userId, userId))
      ).map((row) => row.jobId);
      expect(claimIds).toEqual([`job-cap-it-${userId}-new`]);
    });
  },
);
