import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getStatusCode, HttpException } from "@workspace/shared/utils";

const { getSession } = vi.hoisted(() => ({
  getSession: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("@workspace/auth/server", () => ({
  auth: { api: { getSession }, handler: vi.fn<() => Response>() },
}));
vi.mock("@workspace/i18n", () => ({
  getValidationLocale: vi.fn<() => undefined>(),
}));
vi.mock("@workspace/i18n/server", () => ({
  getLocaleFromRequest: vi.fn<() => string>(),
}));
vi.mock("../env", () => ({ env: { NODE_ENV: "test" } }));
// Refused requests never reach a query; any that did would fail here.
vi.mock("@workspace/db/server", () => ({
  db: new Proxy(
    {},
    {
      get: () => {
        throw new Error("an admin query ran for a refused request");
      },
    },
  ),
}));

const { adminRouter } = await import("../modules/admin/router");
const app = new Hono().route("/admin", adminRouter).onError(
  (error) =>
    new Response(null, {
      status: error instanceof HttpException ? getStatusCode(error) : 500,
    }),
);

/** Reads and writes across every admin area. */
const ROUTES = [
  ["GET", "/admin/summary"],
  ["GET", "/admin/users"],
  ["DELETE", "/admin/users/u1/accounts/a1"],
  ["GET", "/admin/organizations"],
  ["PATCH", "/admin/organizations/o1"],
  ["DELETE", "/admin/organizations/o1"],
  ["DELETE", "/admin/organizations/o1/members/m1"],
  ["GET", "/admin/customers"],
] as const;

const userWith = (role: string | null) => ({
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

describe("admin API", () => {
  beforeEach(() => {
    getSession.mockReset();
  });

  it.each(ROUTES)("refuses %s %s without a session", async (method, path) => {
    getSession.mockResolvedValue(null);
    expect((await app.request(path, { method })).status).toBe(401);
  });

  it.each(ROUTES)(
    "refuses %s %s for a signed-in non-admin",
    async (method, path) => {
      getSession.mockResolvedValue(userWith("user"));
      expect((await app.request(path, { method })).status).toBe(403);
    },
  );
});
