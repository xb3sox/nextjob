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
  /** Rows every job_listing read returns. */
  listingRows: [] as Record<string, unknown>[],
  listingTable: undefined as unknown,
}));

/** A query that resolves like drizzle's builder does. */
const rows = (table: unknown) => {
  const result = Promise.resolve(
    table === recorded.listingTable ? recorded.listingRows : [],
  );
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
        return rows(table);
      },
    }),
  },
}));

const { hydrateWorkspaceFromPostgres, syncUserWorkspaceWithPostgres } =
  await import("../db-persistence");
const {
  WORKSPACE_SLICES,
  createFreshUserStore,
  getGlobalJobCatalog,
  getVisibleJobCatalog,
  isPartialWorkspace,
  resetStoreForTesting,
  runInWorkspaceScope,
} = await import("../store");
const { runWithWorkspace } = await import("../workspace-context");
const { READ_ROUTE_SLICES, nextjobRouter } = await import("../router");

const USER = "workspace-slices-user";

const listing = (id: string) => ({
  id,
  externalId: id,
  sourceName: "Test",
  sourceUrl: `https://example.test/${id}`,
  fingerprint: id,
  title: `Rust Engineer ${id}`,
  companyName: "Acme",
  locationCountry: "Remote",
  workMode: "remote",
  salaryMin: null,
  salaryMax: null,
  salaryCurrency: "USD",
  description: "Test listing.",
  requiredSkills: ["Rust"],
  preferredSkills: [],
  minimumYearsExperience: null,
  minimumDegree: null,
  visaSponsorship: false,
  status: "active",
  postedAt: new Date("2026-11-01T00:00:00Z"),
  capturedByUserId: null,
});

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
    recorded.listingRows = [];
    recorded.listingTable = jobListing;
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

  it("keeps a catalog query's listings to the request", async () => {
    recorded.listingRows = [listing("job-page-1"), listing("job-page-2")];
    const processCatalogBefore = getGlobalJobCatalog().map((job) => job.id);

    const store = await hydrateInScope({
      slices: ["catalog"],
      catalogQuery: { search: "rust", workMode: "remote" },
    });

    expect(store.catalogPage?.map((job) => job.id)).toEqual([
      "job-page-1",
      "job-page-2",
    ]);
    // Nothing leaks into the process catalog other requests read.
    expect(getGlobalJobCatalog().map((job) => job.id)).toEqual(
      processCatalogBefore,
    );
    const visible = runInWorkspaceScope({ userId: USER, store }, () =>
      getVisibleJobCatalog(USER).map((job) => job.id),
    );
    expect(visible).toEqual(["job-page-1", "job-page-2"]);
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
