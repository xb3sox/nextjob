import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getStatusCode } from "@workspace/shared/utils";

import { purgeExpiredSharedCounters } from "../../../lib/shared-counter";
import { enforceUserRateLimit } from "../../../rate-limit";
import { consumeCaptureBudget, MAX_CAPTURED_JOBS_PER_USER } from "../store";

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
        Array.from({ length: attempts }, () => consumeCaptureBudget(userId)),
      );

      expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(
        MAX_CAPTURED_JOBS_PER_USER,
      );
      const { db } = await import("@workspace/db/server");
      const { rateLimitCounter } = await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      const [row] = await db
        .select({ count: rateLimitCounter.count })
        .from(rateLimitCounter)
        .where(eq(rateLimitCounter.key, `capture:${userId}`));
      // Refused attempts gave their unit back.
      expect(row?.count).toBe(MAX_CAPTURED_JOBS_PER_USER);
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
      await consumeCaptureBudget(userId);

      expect(await purgeExpiredSharedCounters()).toBeGreaterThanOrEqual(1);

      const keys = (
        await db
          .select({ key: rateLimitCounter.key })
          .from(rateLimitCounter)
          .where(eq(rateLimitCounter.userId, userId))
      ).map((row) => row.key);
      expect(keys).not.toContain(`user:old:${userId}`);
      expect(keys).toEqual(
        expect.arrayContaining([`user:recent:${userId}`, `capture:${userId}`]),
      );
    });
  },
);
