import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getStatusCode, HttpException } from "@workspace/shared/utils";

const { getSession } = vi.hoisted(() => ({
  getSession: vi.fn<() => Promise<unknown>>(),
}));

// Only the session lookup matters here; the real server needs runtime env.
vi.mock("@workspace/auth/server", () => ({
  auth: { api: { getSession }, handler: vi.fn<() => Response>() },
}));

// The i18n entry re-exports React client code this config does not
// transform; the guards under test use none of it.
vi.mock("@workspace/i18n", () => ({
  getValidationLocale: vi.fn<() => undefined>(),
}));
vi.mock("@workspace/i18n/server", () => ({
  getLocaleFromRequest: vi.fn<() => string>(),
}));
vi.mock("../env", () => ({ env: { NODE_ENV: "test" } }));
vi.mock("@workspace/db/server", () => ({
  db: { execute: vi.fn<() => Promise<unknown>>() },
}));

const { statusRouter } = await import("../status");
const app = new Hono().route("/status", statusRouter).onError(
  (error) =>
    new Response(null, {
      status: error instanceof HttpException ? getStatusCode(error) : 500,
    }),
);

const sessionFor = (role: string) => ({
  session: { id: "session-1", userId: "user-1" },
  user: {
    id: "user-1",
    email: "person@example.com",
    emailVerified: true,
    name: "Person",
    role,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
});

describe("status monitor", () => {
  beforeEach(() => {
    getSession.mockReset();
  });

  it("refuses visitors without a session", async () => {
    getSession.mockResolvedValue(null);
    expect((await app.request("/status")).status).toBe(401);
  });

  it("refuses signed-in users who are not admins", async () => {
    getSession.mockResolvedValue(sessionFor("user"));
    expect((await app.request("/status")).status).toBe(403);
  });
});
