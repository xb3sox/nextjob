import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";

import { HttpStatusCode } from "@workspace/shared/constants";
import { getStatusCode, HttpException } from "@workspace/shared/utils";

import {
  enforceGuestIpRateLimit,
  enforceUserRateLimit,
} from "../../../rate-limit";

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

  it("keeps separate buckets apart so cheap routes never spend the AI budget", async () => {
    const userId = "rate-limit-user-buckets";
    const app = new Hono<{ Variables: { user: User } }>()
      .onError((err, c) => c.json({}, getStatusCode(err) as 429))
      .use(async (c, next) => {
        c.set("user", createUser(userId));
        await next();
      })
      .post("/ai", enforceUserRateLimit({ limit: 2, windowMs: 60_000 }), (c) =>
        c.json({ ok: true }),
      )
      .post(
        "/sync",
        enforceUserRateLimit({ bucket: "sync", limit: 1, windowMs: 60_000 }),
        (c) => c.json({ ok: true }),
      );

    expect((await app.request("/sync", { method: "POST" })).status).toBe(200);
    expect((await app.request("/sync", { method: "POST" })).status).toBe(
      HttpStatusCode.TOO_MANY_REQUESTS,
    );

    // The exhausted sync bucket leaves the AI budget untouched, and vice versa.
    expect((await app.request("/ai", { method: "POST" })).status).toBe(200);
    expect((await app.request("/ai", { method: "POST" })).status).toBe(200);
    expect((await app.request("/ai", { method: "POST" })).status).toBe(
      HttpStatusCode.TOO_MANY_REQUESTS,
    );
  });

  it("shares one AI budget across every mount of the default bucket", async () => {
    const userId = "rate-limit-user-shared-ai";
    const app = new Hono<{ Variables: { user: User } }>()
      .onError((err, c) => c.json({}, getStatusCode(err) as 429))
      .use(async (c, next) => {
        c.set("user", createUser(userId));
        await next();
      })
      .post(
        "/import",
        enforceUserRateLimit({ limit: 2, windowMs: 60_000 }),
        (c) => c.json({ ok: true }),
      )
      .post(
        "/tailor",
        enforceUserRateLimit({ limit: 2, windowMs: 60_000 }),
        (c) => c.json({ ok: true }),
      );

    expect((await app.request("/import", { method: "POST" })).status).toBe(200);
    expect((await app.request("/tailor", { method: "POST" })).status).toBe(200);
    expect((await app.request("/import", { method: "POST" })).status).toBe(
      HttpStatusCode.TOO_MANY_REQUESTS,
    );
  });
});

const createGuestApp = (options?: { limit: number; windowMs: number }) =>
  new Hono()
    .onError((err, c) => {
      const status = getStatusCode(err) as 429;
      if (err instanceof HttpException) {
        return c.json({ code: err.code }, status);
      }
      return c.json({ message: err.message }, status);
    })
    .use(enforceGuestIpRateLimit(options))
    .post("/guest/preview", (c) => c.json({ ok: true }));

const guestRequest = (app: Hono, ip: string) =>
  app.request("/guest/preview", {
    method: "POST",
    // The edge-set client IP header (TRUSTED_CLIENT_IP_HEADER, x-real-ip).
    headers: { "x-real-ip": ip },
  });

describe("Guest IP Sliding-Window Rate Limiter", () => {
  it("throttles a single IP past the limit while leaving others untouched", async () => {
    const app = createGuestApp({ limit: 3, windowMs: 60_000 });
    for (let i = 0; i < 3; i += 1) {
      const res = await guestRequest(app, "203.0.113.10");
      expect(res.status).toBe(200);
    }
    expect((await guestRequest(app, "203.0.113.10")).status).toBe(429);
    expect((await guestRequest(app, "203.0.113.11")).status).toBe(200);
  });

  it("prunes expired entries so spoofed-IP floods cannot permanently saturate the map", async () => {
    const app = createGuestApp({ limit: 1, windowMs: 50 });
    vi.useFakeTimers();
    try {
      // Saturate the cap with unique spoofed IPs.
      for (let i = 0; i < 12_000; i += 1) {
        vi.advanceTimersByTime(60);
        await guestRequest(app, `198.51.${(i >> 8) % 254}.${i % 254}`);
      }
      // Every entry is now expired (windowMs 50ms << last advance).
      vi.advanceTimersByTime(60);
      // A brand-new IP must be admitted: pruning freed the map.
      const res = await guestRequest(app, "203.0.113.99");
      expect(res.status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
    // 12,000 requests: seconds of work, longer when every package tests at once.
  }, 20_000);
});
