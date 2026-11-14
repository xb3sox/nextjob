import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";

import { HttpStatusCode } from "@workspace/shared/constants";
import { getStatusCode, HttpException } from "@workspace/shared/utils";

import { enforceUserRateLimit } from "../../../rate-limit";

import type { User } from "@workspace/auth";

const createUser = (id: string): User =>
  ({
    id,
    name: "Rate Limit Test User",
    email: `${id}@example.com`,
    createdAt: new Date(),
    updatedAt: new Date(),
    emailVerified: true,
  }) as User;

const createTestApp = (
  userId: string,
  options?: { limit: number; windowMs: number },
) =>
  new Hono<{ Variables: { user: User } }>()
    .onError((err, c) => {
      const status = getStatusCode(err) as 429;
      if (err instanceof HttpException) {
        return c.json({ code: err.code, message: err.message }, status);
      }
      return c.json({ message: err.message }, status);
    })
    .use(async (c, next) => {
      c.set("user", createUser(userId));
      await next();
    })
    .use(enforceUserRateLimit(options))
    .post("/expensive", (c) => c.json({ ok: true }));

describe("Per-User Sliding-Window Rate Limiter", () => {
  it("allows requests up to the limit within the window", async () => {
    const app = createTestApp("rate-limit-user-1", {
      limit: 3,
      windowMs: 60_000,
    });

    for (let i = 0; i < 3; i++) {
      const res = await app.request("/expensive", { method: "POST" });
      expect(res.status).toBe(200);
    }
  });

  it("returns 429 with error.rateLimited once the limit is exceeded", async () => {
    const app = createTestApp("rate-limit-user-2", {
      limit: 3,
      windowMs: 60_000,
    });

    for (let i = 0; i < 3; i++) {
      const okRes = await app.request("/expensive", { method: "POST" });
      expect(okRes.status).toBe(200);
    }

    const blockedRes = await app.request("/expensive", { method: "POST" });
    expect(blockedRes.status).toBe(HttpStatusCode.TOO_MANY_REQUESTS);
    const body = (await blockedRes.json()) as { code: string; message: string };
    expect(body.code).toBe("error.rateLimited");
    expect(body.message).toContain("Too many requests");

    // Further requests remain blocked within the same window
    const stillBlocked = await app.request("/expensive", { method: "POST" });
    expect(stillBlocked.status).toBe(HttpStatusCode.TOO_MANY_REQUESTS);
  });

  it("isolates windows per user", async () => {
    const appA = createTestApp("rate-limit-user-a", {
      limit: 1,
      windowMs: 60_000,
    });
    const appB = createTestApp("rate-limit-user-b", {
      limit: 1,
      windowMs: 60_000,
    });

    const resA1 = await appA.request("/expensive", { method: "POST" });
    expect(resA1.status).toBe(200);
    const resA2 = await appA.request("/expensive", { method: "POST" });
    expect(resA2.status).toBe(HttpStatusCode.TOO_MANY_REQUESTS);

    // User B is unaffected by user A's exhausted window
    const resB1 = await appB.request("/expensive", { method: "POST" });
    expect(resB1.status).toBe(200);
  });

  it("evicts timestamps older than the window", async () => {
    // Fake timers: a 5 ms real-clock window races under load (the two
    // requests can be more than windowMs apart), so control Date.now().
    vi.useFakeTimers();
    try {
      const app = createTestApp("rate-limit-user-3", { limit: 1, windowMs: 5 });

      const first = await app.request("/expensive", { method: "POST" });
      expect(first.status).toBe(200);

      const blocked = await app.request("/expensive", { method: "POST" });
      expect(blocked.status).toBe(HttpStatusCode.TOO_MANY_REQUESTS);

      // Advance past the 5 ms window; the stale timestamp is evicted.
      vi.advanceTimersByTime(20);
      const afterWindow = await app.request("/expensive", { method: "POST" });
      expect(afterWindow.status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });

  it("defaults to 20 requests per 10 minutes when no options are passed", async () => {
    const app = createTestApp("rate-limit-user-4");

    for (let i = 0; i < 20; i++) {
      const res = await app.request("/expensive", { method: "POST" });
      expect(res.status).toBe(200);
    }
    const blocked = await app.request("/expensive", { method: "POST" });
    expect(blocked.status).toBe(HttpStatusCode.TOO_MANY_REQUESTS);
  });
});
