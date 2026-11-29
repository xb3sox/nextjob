import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  careerClaim,
  careerEvidence,
  careerPreference,
  careerProfile,
  jobApplication,
  jobListing,
  reusableAnswer,
  savedJob,
  tailoredDocument,
} from "@workspace/db/schema";

const recorded = vi.hoisted(() => ({
  tables: [] as unknown[],
}));

/** A query that resolves like drizzle's builder does. */
const rows = () => {
  const result = Promise.resolve([] as unknown[]);
  const builder = {
    where: () => builder,
    orderBy: () => builder,
    // eslint-disable-next-line unicorn/no-thenable -- mimics drizzle's builder
    then: result.then.bind(result),
  };
  return builder;
};

// The router's real middleware pulls in auth and email configuration; the
// route table is all this file reads from it.
vi.mock("../../../middleware", () => ({
  enforceAuth: createMiddleware(async (c, next) => {
    c.set("user", {
      id: "workspace-slices-user",
      name: "Test",
      email: "t@example.test",
    });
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

// Consent is covered elsewhere; here every request has it.
vi.mock("../privacy-service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../privacy-service")>()),
  ensureDataProcessingConsent: async () => {},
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

const { hydrateWorkspaceFromPostgres, syncUserWorkspaceWithPostgres } =
  await import("../db-persistence");
const {
  WORKSPACE_SLICES,
  createFreshUserStore,
  isPartialWorkspace,
  resetStoreForTesting,
  runInWorkspaceScope,
} = await import("../store");
const { runWithWorkspace } = await import("../workspace-context");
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

  it("still reads the job ids a sliced listing route references", async () => {
    await hydrateInScope({ slices: ["claims", "savedJobs", "catalog"] });

    // Applications and documents are not loaded, but the listings they
    // reference are, as with the whole workspace.
    expect(recorded.tables).toContain(jobApplication);
    expect(recorded.tables).toContain(tailoredDocument);
    expect(recorded.tables).toContain(jobListing);
  });

  it("refuses to persist a partially hydrated workspace", async () => {
    const store = await hydrateInScope({ slices: ["claims"] });

    await expect(
      runInWorkspaceScope({ userId: USER, store }, () =>
        syncUserWorkspaceWithPostgres(USER),
      ),
    ).rejects.toThrow(/partially hydrated/u);
  });

  it("refuses a nested read that needs slices the request did not load", async () => {
    const store = await hydrateInScope({ slices: ["claims"] });

    await expect(
      runInWorkspaceScope({ userId: USER, store }, () =>
        runWithWorkspace(USER, async () => "read"),
      ),
    ).rejects.toThrow(/nested workspace read/u);
    await expect(
      runInWorkspaceScope({ userId: USER, store }, () =>
        runWithWorkspace(USER, async () => "read", { slices: ["claims"] }),
      ),
    ).resolves.toBe("read");
  });
});

describe("read routes that declare slices", () => {
  const app = new Hono().route("/nextjob", nextjobRouter);

  beforeEach(() => {
    process.env.DATABASE_URL = "postgres://test.invalid/none";
    resetStoreForTesting();
    recorded.tables.length = 0;
  });

  it("hydrate only their slices through the router", async () => {
    const response = await app.request("/nextjob/career");

    expect(response.status).toBe(200);
    expect(new Set(recorded.tables)).toEqual(
      new Set([
        careerProfile,
        careerPreference,
        careerClaim,
        careerEvidence,
        reusableAnswer,
      ]),
    );
  });

  it("hydrate everything with the kill switch on", async () => {
    vi.stubEnv("NEXTJOB_FULL_HYDRATION", "1");
    try {
      const response = await app.request("/nextjob/career");
      expect(response.status).toBe(200);
    } finally {
      vi.unstubAllEnvs();
    }

    expect(recorded.tables).toContain(savedJob);
    expect(recorded.tables).toContain(jobListing);
  });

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

  it("load receipts wherever they return applications", () => {
    for (const path of ["/today", "/applications"]) {
      expect(READ_ROUTE_SLICES[path]).toContain("receipts");
    }
  });
});
