import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getStatusCode } from "@workspace/shared/utils";

import {
  enforceGuestIpRateLimit,
  enforceUserRateLimit,
} from "../../../rate-limit";

vi.mock("../../../lib/shared-counter", () => ({
  incrementSharedCounter: vi.fn<() => Promise<number>>(),
}));
vi.mock("@workspace/shared/logger", () => ({
  logger: {
    debug: vi.fn<(...args: unknown[]) => void>(),
    info: vi.fn<(...args: unknown[]) => void>(),
    warn: vi.fn<(...args: unknown[]) => void>(),
    error: vi.fn<(...args: unknown[]) => void>(),
  },
}));

const { incrementSharedCounter } = await import("../../../lib/shared-counter");
const counter = vi.mocked(incrementSharedCounter);

const withUser = createMiddleware<{ Variables: { user: { id: string } } }>(
  async (c, next) => {
    c.set("user", { id: "limited-user" });
    await next();
  },
);

const appWith = (
  limiter: ReturnType<
    typeof enforceUserRateLimit | typeof enforceGuestIpRateLimit
  >,
) =>
  new Hono()
    .onError((err, c) => c.json({}, getStatusCode(err) as 500))
    .use(withUser)
    .get("/", limiter, (c) => c.json({ ok: true }));

describe("shared rate limits with a database configured", () => {
  beforeEach(() => {
    process.env.DATABASE_URL = "postgres://counter-is-mocked";
    counter.mockReset();
  });

  afterEach(() => {
    delete process.env.DATABASE_URL;
    delete process.env.TRUSTED_CLIENT_IP_HEADER;
  });

  it("allows up to the limit and refuses past it", async () => {
    const app = appWith(enforceUserRateLimit({ limit: 2, bucket: "modes" }));
    counter.mockResolvedValueOnce(2).mockResolvedValueOnce(3);

    expect((await app.request("/")).status).toBe(200);
    expect((await app.request("/")).status).toBe(429);
    expect(counter).toHaveBeenCalledWith(
      expect.objectContaining({ key: "user:modes:limited-user" }),
    );
  });

  it("fails closed by default when the counter store is down", async () => {
    const app = appWith(enforceUserRateLimit({ bucket: "modes" }));
    counter.mockRejectedValue(new Error("database down"));

    expect((await app.request("/")).status).toBe(503);
  });

  it("fails open where the route asks for it", async () => {
    const app = appWith(
      enforceUserRateLimit({ bucket: "sync", onStoreError: "allow" }),
    );
    counter.mockRejectedValue(new Error("database down"));

    expect((await app.request("/")).status).toBe(200);
  });

  it("keys guests on the trusted IP header only", async () => {
    const app = appWith(enforceGuestIpRateLimit({ limit: 5 }));
    counter.mockResolvedValue(1);

    await app.request("/", {
      headers: { "x-real-ip": "203.0.113.7", "cf-connecting-ip": "6.6.6.6" },
    });
    expect(counter).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: "guest:203.0.113.7", userId: null }),
    );

    // Without the edge header, forged headers (another platform's, or
    // X-Forwarded-For) do not mint fresh keys: one shared bucket.
    await app.request("/", {
      headers: {
        "cf-connecting-ip": "6.6.6.6",
        "x-forwarded-for": "1.2.3.4, 198.51.100.9",
      },
    });
    expect(counter).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: "guest:unattributed" }),
    );

    // Not an address: the same shared bucket.
    await app.request("/", { headers: { "x-real-ip": "not-an-ip" } });
    expect(counter).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: "guest:unattributed" }),
    );

    process.env.TRUSTED_CLIENT_IP_HEADER = "cf-connecting-ip";
    await app.request("/", { headers: { "cf-connecting-ip": "192.0.2.44" } });
    expect(counter).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: "guest:192.0.2.44" }),
    );
  });

  it("refuses guests when the counter store is down", async () => {
    const app = appWith(enforceGuestIpRateLimit());
    counter.mockRejectedValue(new Error("database down"));

    expect((await app.request("/")).status).toBe(503);
  });
});
