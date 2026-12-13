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
  user,
} from "@workspace/db/schema";

import type { RawJobListing } from "../store";

const recorded = vi.hoisted(() => ({
  tables: [] as unknown[],
  /** Rows the n-th read (from 0) of each table returns; none when unset. */
  rowsByTable: new Map<unknown, (call: number) => unknown[]>(),
  calls: new Map<unknown, number>(),
}));

/** A query that resolves like drizzle's builder does. */
const rows = (table: unknown) => {
  const call = recorded.calls.get(table) ?? 0;
  recorded.calls.set(table, call + 1);
  const result = Promise.resolve(recorded.rowsByTable.get(table)?.(call) ?? []);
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
  markJobCatalogRefreshed,
  mergePersistedJobListings,
  isPartialWorkspace,
  resetStoreForTesting,
  runInWorkspaceScope,
} = await import("../store");
const { runWithWorkspace } = await import("../workspace-context");
const { listJobsWithFitForUser } = await import("../jobs-service");
const { READ_ROUTE_SLICES, nextjobRouter } = await import("../router");

const USER = "workspace-slices-user";

const listing = (id: string, title: string) => ({
  id,
  externalId: id,
  sourceName: "Test",
  sourceUrl: `https://example.test/${id}`,
  fingerprint: id,
  title,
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

/** The listing as the process catalog holds it. */
const toRaw = (row: ReturnType<typeof listing>): RawJobListing => ({
  id: row.id,
  externalId: row.externalId,
  sourceName: row.sourceName,
  sourceUrl: row.sourceUrl,
  title: row.title,
  company: row.companyName,
  location: row.locationCountry,
  workMode: "remote",
  employmentType: "full-time",
  seniorityLevel: "Senior",
  salaryMin: null,
  salaryMax: null,
  salaryCurrency: row.salaryCurrency,
  description: row.description,
  requiredSkills: row.requiredSkills,
  preferredSkills: [],
  requiredExperienceYears: null,
  requiredEducation: null,
  sponsorshipAvailable: false,
  allowedCountries: ["Global"],
  status: "active",
  postedAt: row.postedAt.toISOString(),
  capturedByUserId: row.capturedByUserId,
});

/** A job_application row with only what hydration reads. */
const appRow = (id: string, jobId: string) => ({
  id,
  jobId,
  documentId: null,
  status: "Saved",
  machineState: "SAVED",
  sourceSnapshot: {},
  submittedAt: null,
  notes: null,
  createdAt: new Date("2026-11-01T00:00:00Z"),
  updatedAt: new Date("2026-11-01T00:00:00Z"),
});

/** Reads of `job_listing` so far. */
const listingReads = () => recorded.calls.get(jobListing) ?? 0;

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
    recorded.rowsByTable.clear();
    recorded.calls.clear();
    // The account still exists (hydration's deleted-account check reads it).
    recorded.rowsByTable.set(user, () => [{ id: USER }]);
  });

  it("reads only the profile, preferences and the requested slices", async () => {
    const store = await hydrateInScope({ slices: ["claims"] });

    expect(new Set(recorded.tables)).toEqual(
      new Set([
        user,
        careerProfile,
        careerPreference,
        careerClaim,
        careerEvidence,
      ]),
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

  it("reads the full catalog once per refresh window, not per request (#508)", async () => {
    await hydrateInScope({ slices: ["catalog"] });
    const firstRequest = listingReads();
    await hydrateInScope({ slices: ["catalog"] });
    const secondRequest = listingReads() - firstRequest;

    // The first request reads the catalog and the user's captures; the
    // second, inside the window, only the user's captures.
    expect(firstRequest).toBe(2);
    expect(secondRequest).toBe(1);
  });

  it("loads a listing referenced only by an unloaded slice", async () => {
    // A fresh catalog copy: no catalog query, so only the reference lookup
    // (the second listing read, after the user's captures) can load it.
    markJobCatalogRefreshed();
    recorded.rowsByTable.set(jobApplication, () => [{ jobId: "job-ref-1" }]);
    recorded.rowsByTable.set(jobListing, (call) =>
      call === 1 ? [listing("job-ref-1", "Engineer")] : [],
    );

    await hydrateInScope({ slices: ["claims", "savedJobs", "catalog"] });

    expect(getGlobalJobCatalog().map((job) => job.id)).toContain("job-ref-1");
  });

  it("re-reads referenced listings once the catalog window has expired", async () => {
    mergePersistedJobListings([toRaw(listing("job-ref-1", "Old title"))]);
    recorded.rowsByTable.set(jobListing, (call) =>
      call === 1 ? [listing("job-ref-1", "New title")] : [],
    );

    recorded.rowsByTable.set(jobApplication, () => [
      appRow("app-ref", "job-ref-1"),
    ]);

    // Applications, without the catalog: the cached copy is stale, so the
    // request re-reads the listing it references and uses the new details.
    const store = await hydrateInScope({ slices: ["applications"] });

    expect(store.applications[0]?.roleTitle).toBe("New title");
    // The process catalog is left to catalog reads.
    expect(
      getGlobalJobCatalog().find((job) => job.id === "job-ref-1")?.title,
    ).toBe("Old title");
  });

  it("resolves each reference by id even when a merge evicts the other", async () => {
    // A is cached and fresh; B shares A's external id and is read now.
    // Merging B evicts A from the process catalog, but an application that
    // references A still gets A's details.
    markJobCatalogRefreshed();
    mergePersistedJobListings([
      { ...toRaw(listing("job-a", "Alpha role")), externalId: "ext-shared" },
    ]);
    recorded.rowsByTable.set(jobApplication, () => [
      appRow("app-a", "job-a"),
      appRow("app-b", "job-b"),
    ]);
    recorded.rowsByTable.set(jobListing, (call) =>
      call === 1
        ? [{ ...listing("job-b", "Beta role"), externalId: "ext-shared" }]
        : [],
    );

    // With the catalog slice (kept warm), the merge does run and evicts A.
    const store = await hydrateInScope({ slices: ["applications", "catalog"] });

    expect(getGlobalJobCatalog().map((job) => job.id)).not.toContain("job-a");
    const titles = Object.fromEntries(
      store.applications.map((app) => [app.id, app.roleTitle]),
    );
    expect(titles["app-a"]).toBe("Alpha role");
    expect(titles["app-b"]).toBe("Beta role");
  });

  it("reconciles captures only on routes that read the catalog", async () => {
    mergePersistedJobListings([
      { ...toRaw(listing("job-cap-gone", "Captured")), capturedByUserId: USER },
    ]);

    await hydrateInScope({ slices: ["applications"] });
    expect(getGlobalJobCatalog().map((job) => job.id)).toContain(
      "job-cap-gone",
    );

    await hydrateInScope({ slices: ["claims", "savedJobs", "catalog"] });
    expect(getGlobalJobCatalog().map((job) => job.id)).not.toContain(
      "job-cap-gone",
    );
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
    recorded.rowsByTable.set(user, () => [{ id: USER }]);
  });

  it("hydrate only their slices through the router", async () => {
    vi.stubEnv("NEXTJOB_FULL_HYDRATION", "0");
    let response: Response;
    try {
      response = await app.request("/nextjob/career");
    } finally {
      vi.unstubAllEnvs();
    }

    expect(response.status).toBe(200);
    expect(new Set(recorded.tables)).toEqual(
      new Set([
        user,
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

/** Find Jobs ids for the tie fixtures, with the catalog loaded in `order`. */
const idsFor = (order: RawJobListing[]) => {
  resetStoreForTesting();
  mergePersistedJobListings(order);
  return listJobsWithFitForUser(USER, { search: "rust tie" })
    .filter((job) => job.id.startsWith("job-tie-"))
    .map((job) => job.id);
};

/** A Rust listing for the tie fixtures, all posted at the same time. */
const tie = (id: string, company: string): RawJobListing => ({
  ...toRaw(listing(id, "Rust Tie Engineer")),
  company,
});

describe("job list order", () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
    resetStoreForTesting();
  });

  it("does not depend on the order the process catalog was loaded in", () => {
    const canonical = tie("job-tie-a", "Tie Co");
    const duplicate = tie("job-tie-b", "Tie Co");
    const peer = tie("job-tie-c", "Tie Co Peer");

    const forward = idsFor([canonical, duplicate, peer]);
    const backward = idsFor([peer, duplicate, canonical]);

    // Same posting time: the lower id is canonical; equal scores by id.
    expect(forward).toEqual(["job-tie-a", "job-tie-c"]);
    expect(backward).toEqual(forward);
  });
});
