import { zValidator } from "@hono/zod-validator";
import { createMiddleware } from "hono/factory";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  careerClaim,
  careerEvidence,
  careerPreference,
  careerProfile,
  jobListing,
  savedJob,
} from "@workspace/db/schema";

const recorded = vi.hoisted(() => ({
  tables: [] as unknown[],
  limits: [] as number[],
}));

/** A query that resolves to no rows, shaped like drizzle's builder. */
const rows = () => {
  const result = Promise.resolve([] as unknown[]);
  const builder = {
    where: () => builder,
    orderBy: () => builder,
    limit: (count: number) => {
      recorded.limits.push(count);
      return builder;
    },
    // eslint-disable-next-line unicorn/no-thenable -- mimics drizzle's builder
    then: result.then.bind(result),
  };
  return builder;
};

// The router's real middleware pulls in auth and email configuration; the
// route table is all this file reads from it.
vi.mock("../../../middleware", () => ({
  enforceAuth: createMiddleware(async (_, next) => {
    await next();
  }),
  enforceUserRateLimit: () =>
    createMiddleware(async (_, next) => {
      await next();
    }),
  enforceGuestIpRateLimit: () =>
    createMiddleware(async (_, next) => {
      await next();
    }),
  validate: (
    target: "json" | "query",
    schema: Parameters<typeof zValidator>[1],
  ) => zValidator(target, schema),
}));

vi.mock("@workspace/db/server", () => ({
  db: {
    select: () => ({
      from: (table: unknown) => {
        recorded.tables.push(table);
        return rows();
      },
    }),
  },
}));

const {
  CATALOG_PAGE_SIZE,
  hydrateWorkspaceFromPostgres,
  syncUserWorkspaceWithPostgres,
} = await import("../db-persistence");
const {
  WORKSPACE_SLICES,
  createFreshUserStore,
  isPartialWorkspace,
  resetStoreForTesting,
  runInWorkspaceScope,
} = await import("../store");
const { READ_ROUTE_SLICES, nextjobRouter } = await import("../router");

const USER = "workspace-slices-user";

const hydrateInScope = async (
  options: Parameters<typeof hydrateWorkspaceFromPostgres>[1],
) => {
  const store = createFreshUserStore(USER);
  await runInWorkspaceScope({ userId: USER, store }, () =>
    hydrateWorkspaceFromPostgres(USER, options),
  );
  return store;
};

describe("workspace slices (#506)", () => {
  beforeEach(() => {
    process.env.DATABASE_URL = "postgres://test.invalid/none";
    resetStoreForTesting();
    recorded.tables.length = 0;
    recorded.limits.length = 0;
  });

  it("reads only the profile, preferences and the requested slices", async () => {
    const store = await hydrateInScope({ slices: ["claims"] });

    expect(new Set(recorded.tables)).toEqual(
      new Set([careerProfile, careerPreference, careerClaim, careerEvidence]),
    );
    expect(store.postgresHydrated).toBe(true);
    expect(isPartialWorkspace(store)).toBe(true);
  });

  it("reads every table and marks the store whole without slices", async () => {
    const store = await hydrateInScope({});

    expect(recorded.tables).toContain(savedJob);
    expect(recorded.tables).toContain(jobListing);
    expect(store.hydratedSlices).toBeUndefined();
    expect(isPartialWorkspace(store)).toBe(false);
  });

  it("treats a request for every slice as a whole workspace", async () => {
    const store = await hydrateInScope({ slices: [...WORKSPACE_SLICES] });

    expect(isPartialWorkspace(store)).toBe(false);
  });

  it("reads one bounded catalog page for a catalog query", async () => {
    await hydrateInScope({
      slices: ["catalog"],
      catalogQuery: { search: "react", workMode: "remote" },
    });

    expect(recorded.tables).toContain(jobListing);
    expect(recorded.limits).toEqual([CATALOG_PAGE_SIZE]);
  });

  it("refuses to persist a partially hydrated workspace", async () => {
    const store = await hydrateInScope({ slices: ["claims"] });

    await expect(
      runInWorkspaceScope({ userId: USER, store }, () =>
        syncUserWorkspaceWithPostgres(USER),
      ),
    ).rejects.toThrow(/partially hydrated/u);
  });
});

describe("read routes that declare slices", () => {
  it("are GET routes of the NextJob router", () => {
    const getPaths = new Set(
      nextjobRouter.routes
        .filter((route) => route.method === "GET")
        .map((route) => route.path),
    );

    for (const path of Object.keys(READ_ROUTE_SLICES)) {
      expect([...getPaths]).toContain(path);
    }
  });
});
