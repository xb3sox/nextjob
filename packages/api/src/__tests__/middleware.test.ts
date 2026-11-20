import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MemberRole } from "@workspace/auth";
import { getStatusCode, HttpException } from "@workspace/shared/utils";

import type { User } from "@workspace/auth";
import type { MiddlewareHandler } from "hono";

const { getSession, hasPermission, listMembers } = vi.hoisted(() => ({
  getSession: vi.fn<() => Promise<unknown>>(),
  hasPermission: vi.fn<(input: unknown) => Promise<{ success: boolean }>>(),
  listMembers:
    vi.fn<
      (input: {
        query: { organizationId: string; filterValue: string };
      }) => Promise<{ members: unknown[] }>
    >(),
}));

// The guards only call these; the real auth server needs runtime env.
vi.mock("@workspace/auth/server", () => ({
  auth: {
    api: { getSession, hasPermission, listMembers },
    handler: vi.fn<() => Response>(),
  },
}));
vi.mock("@workspace/i18n", () => ({
  getValidationLocale: vi.fn<() => undefined>(),
}));
vi.mock("@workspace/i18n/server", () => ({
  getLocaleFromRequest: vi.fn<() => string>(),
}));
vi.mock("../env", () => ({ env: { NODE_ENV: "test" } }));

const {
  enforceAdmin,
  enforceAuth,
  enforceMembership,
  enforceOrganizationPermission,
  enforceUserPermission,
} = await import("../middleware");

const userWith = (role: string | null) => ({
  id: "user-1",
  email: "person@example.com",
  emailVerified: true,
  name: "Person",
  role,
  createdAt: new Date(),
  updatedAt: new Date(),
});

type GuardEnv = { Variables: { user: User } };

/** An app whose only route answers 200 once its guards let it through. */
const guarded = (...guards: MiddlewareHandler<GuardEnv>[]) => {
  const app = new Hono<GuardEnv>();
  for (const guard of guards) app.use(guard);
  app.get("/", (c) => c.json({ userId: c.var.user.id }));
  app.onError(
    (error) =>
      new Response(null, {
        status: error instanceof HttpException ? getStatusCode(error) : 500,
      }),
  );
  return app;
};

beforeEach(() => {
  getSession.mockReset();
  hasPermission.mockReset();
  listMembers.mockReset();
});

describe("enforceAuth", () => {
  it("refuses a request without a session", async () => {
    getSession.mockResolvedValue(null);
    expect((await guarded(enforceAuth).request("/")).status).toBe(401);
  });

  it("lets a signed-in user through and exposes them to the handler", async () => {
    getSession.mockResolvedValue({ user: userWith("user") });
    const response = await guarded(enforceAuth).request("/");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ userId: "user-1" });
  });
});

describe("enforceAdmin", () => {
  it.each([["user"], [null]])("refuses role %j", async (role) => {
    getSession.mockResolvedValue({ user: userWith(role) });
    expect((await guarded(enforceAuth, enforceAdmin).request("/")).status).toBe(
      403,
    );
  });

  it("lets an admin through", async () => {
    getSession.mockResolvedValue({ user: userWith("admin") });
    expect((await guarded(enforceAuth, enforceAdmin).request("/")).status).toBe(
      200,
    );
  });
});

describe("permission guards", () => {
  it("allows a user with the permission, asking for exactly that permission", async () => {
    getSession.mockResolvedValue({ user: userWith("user") });
    hasPermission.mockResolvedValue({ success: true });
    const app = guarded(
      enforceAuth,
      enforceUserPermission({ permissions: { member: ["create"] } }),
    );
    expect((await app.request("/")).status).toBe(200);
    expect(hasPermission).toHaveBeenCalledOnce();
    expect(hasPermission).toHaveBeenCalledWith(
      expect.objectContaining({
        body: { permissions: { member: ["create"] } },
        headers: expect.any(Headers),
      }),
    );
  });

  it("refuses when the user lacks the permission", async () => {
    getSession.mockResolvedValue({ user: userWith("user") });
    hasPermission.mockResolvedValue({ success: false });
    const app = guarded(
      enforceAuth,
      enforceUserPermission({ permissions: { member: ["create"] } }),
    );
    expect((await app.request("/")).status).toBe(403);
  });

  it("checks organization permissions for that organization", async () => {
    getSession.mockResolvedValue({ user: userWith("user") });
    hasPermission.mockResolvedValue({ success: true });
    const app = guarded(
      enforceAuth,
      enforceOrganizationPermission({
        organizationId: "org-1",
        permissions: { member: ["create"] },
      }),
    );
    expect((await app.request("/")).status).toBe(200);
    expect(hasPermission).toHaveBeenCalledWith(
      expect.objectContaining({
        body: { organizationId: "org-1", permissions: { member: ["create"] } },
      }),
    );
  });
});

describe("enforceMembership", () => {
  const membership = (role: MemberRole | undefined) =>
    guarded(enforceAuth, enforceMembership({ organizationId: "org-1", role }));

  beforeEach(() => {
    getSession.mockResolvedValue({ user: userWith("user") });
  });

  it("refuses someone who is not a member", async () => {
    listMembers.mockResolvedValue({ members: [] });
    expect((await membership(undefined).request("/")).status).toBe(403);
  });

  /** Members of each organization; the lookup answers for the one asked. */
  const MEMBERS: Record<string, { userId: string; role: MemberRole }[]> = {};
  const answerFor = () =>
    listMembers.mockImplementation(async ({ query }) => ({
      members: (MEMBERS[query.organizationId] ?? []).filter(
        (member) => member.userId === query.filterValue,
      ),
    }));

  it("looks up this user's membership in the organization asked", async () => {
    MEMBERS["org-1"] = [{ userId: "user-1", role: MemberRole.MEMBER }];
    answerFor();
    expect((await membership(undefined).request("/")).status).toBe(200);
    expect(listMembers).toHaveBeenCalledOnce();
    expect(listMembers).toHaveBeenCalledWith(
      expect.objectContaining({
        query: expect.objectContaining({
          organizationId: "org-1",
          filterField: "userId",
          filterValue: "user-1",
        }),
      }),
    );
  });

  it("does not let a membership in another organization through", async () => {
    MEMBERS["org-1"] = [];
    MEMBERS["org-2"] = [{ userId: "user-1", role: MemberRole.OWNER }];
    answerFor();
    expect((await membership(MemberRole.MEMBER).request("/")).status).toBe(403);
  });

  const RANK = [MemberRole.MEMBER, MemberRole.ADMIN, MemberRole.OWNER];
  const BOUNDARIES = RANK.flatMap((required) =>
    RANK.map(
      (held) =>
        [
          held,
          required,
          RANK.indexOf(held) >= RANK.indexOf(required) ? 200 : 403,
        ] as const,
    ),
  );

  it.each(BOUNDARIES)(
    "a %s, where %s is required, gets %i",
    async (held, required, status) => {
      MEMBERS["org-1"] = [{ userId: "user-1", role: held }];
      answerFor();
      expect((await membership(required).request("/")).status).toBe(status);
    },
  );

  it("ignores other users' memberships", async () => {
    listMembers.mockResolvedValue({
      members: [{ userId: "someone-else", role: MemberRole.OWNER }],
    });
    expect((await membership(undefined).request("/")).status).toBe(403);
  });

  it("fails closed when the membership lookup fails", async () => {
    listMembers.mockRejectedValue(new Error("database unavailable"));
    expect((await membership(undefined).request("/")).status).toBe(403);
  });
});
