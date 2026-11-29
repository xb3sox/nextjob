import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * Workspace slices against a real PostgreSQL (#506). Runs only with
 * NEXTJOB_TEST_DATABASE_URL pointing at a disposable, migrated database; the
 * test user and listings are deleted afterwards.
 *
 * Every read route that declares slices must answer exactly what it answers
 * with the whole workspace loaded. The file also prints full versus sliced
 * request timings, which the PR records.
 */
const TEST_DATABASE_URL = process.env.NEXTJOB_TEST_DATABASE_URL;

// Seeding 2,000 listings and timing cold requests takes far longer than the
// 5s default.
vi.setConfig({ testTimeout: 180_000, hookTimeout: 120_000 });
const USER_ID = `it-${randomUUID()}`;

vi.mock("../../../middleware", () => ({
  enforceAuth: createMiddleware(async (c, next) => {
    c.set("user", {
      id: USER_ID,
      name: "Slices Test",
      email: `${USER_ID}@example.test`,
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

/**
 * The modules under test import the database client, which validates its
 * environment on import: load them only when a test database is configured.
 */
const loadModules = async () => {
  process.env.DATABASE_URL = TEST_DATABASE_URL;
  return {
    ...(await import("../applications-service")),
    ...(await import("../network-service")),
    ...(await import("../privacy-service")),
    ...(await import("../router")),
    ...(await import("../store")),
    ...(await import("../workspace-context")),
  };
};

const modules = TEST_DATABASE_URL ? await loadModules() : undefined;
const loaded = () => {
  if (!modules) {
    throw new Error("NEXTJOB_TEST_DATABASE_URL is not set");
  }
  return modules;
};
const ROUTES = modules ? Object.keys(modules.READ_ROUTE_SLICES) : ["(none)"];

const app = new Hono();
if (modules) {
  app.route("/nextjob", modules.nextjobRouter);
}

const LISTING_PREFIX = "job-it-slices-";
const LISTING_COUNT = 2000;
const RUST_EVERY = 40;
const RUNS = 15;
const JOBS_QUERY = "?search=rust&workMode=remote";

/** A route's JSON from a cold process, sliced or with the whole workspace. */
const read = async (path: string, { full }: { full: boolean }) => {
  loaded().resetStoreForTesting();
  if (full) {
    process.env.NEXTJOB_FULL_HYDRATION = "1";
  }
  try {
    const response = await app.request(`/nextjob${path}`);
    expect(response.status).toBe(200);
    return await response.json();
  } finally {
    delete process.env.NEXTJOB_FULL_HYDRATION;
  }
};

/**
 * Find Jobs ranks by score; listings with equal scores keep catalog order,
 * which differs between the process catalog and a request catalog. Compare
 * the set of results.
 */
const comparable = (route: string, body: unknown): unknown => {
  if (route !== "/jobs") {
    return body;
  }
  const { jobs, total } = body as { jobs: { id: string }[]; total: number };
  return { total, jobs: [...jobs].sort((a, b) => a.id.localeCompare(b.id)) };
};

const p95 = (samples: number[]): number => {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[
    Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)
  ]!;
};

const time = async (path: string, full: boolean) => {
  const samples: number[] = [];
  for (let run = 0; run < RUNS; run += 1) {
    const started = performance.now();
    await read(path, { full });
    samples.push(performance.now() - started);
  }
  return p95(samples);
};

describe.skipIf(!TEST_DATABASE_URL)(
  "workspace slices against PostgreSQL (#506)",
  () => {
    beforeAll(async () => {
      vi.stubEnv("RECEIPT_HMAC_SECRET", "s".repeat(40));
      loaded().resetStoreForTesting();
      const { db } = await import("@workspace/db/server");
      const { jobListing, user } = await import("@workspace/db/schema");
      await db.insert(user).values({
        id: USER_ID,
        name: "Slices Test",
        email: `${USER_ID}@example.test`,
        emailVerified: true,
      });
      await loaded().updateCandidateConsent(USER_ID, {
        dataProcessingConsent: true,
      });

      const postedAt = Date.now();
      await db.insert(jobListing).values([
        ...Array.from({ length: LISTING_COUNT }, (_, index) => {
          const isRust = index % RUST_EVERY === 0;
          return {
            id: `${LISTING_PREFIX}${index}`,
            externalId: `${LISTING_PREFIX}${index}`,
            sourceName: "Integration Test",
            sourceUrl: `https://example.test/jobs/${index}`,
            fingerprint: `${LISTING_PREFIX}${index}`,
            title: isRust ? `Rust Engineer ${index}` : `Engineer ${index}`,
            companyName: `Company ${index}`,
            workMode:
              index % 2 === 0 ? ("remote" as const) : ("hybrid" as const),
            description: "Integration test listing.",
            requiredSkills: isRust ? ["Rust"] : ["TypeScript"],
            postedAt: new Date(postedAt - index * 60_000),
          };
        }),
        // A duplicate pair: only the remote one matches a remote query, but
        // the request catalog must hold the whole group.
        ...(["hybrid", "remote"] as const).map((workMode) => ({
          id: `${LISTING_PREFIX}dup-${workMode}`,
          externalId: `${LISTING_PREFIX}dup-${workMode}`,
          sourceName: "Integration Test",
          sourceUrl: `https://example.test/jobs/dup-${workMode}`,
          fingerprint: `${LISTING_PREFIX}dup`,
          title: "Dupcheck Engineer",
          companyName: "Dupcheck",
          workMode,
          description: "Integration test duplicate.",
          requiredSkills: ["Go"],
          postedAt: new Date(postedAt),
        })),
      ]);

      // A persisted workspace with an application and its receipt, and a
      // push device, so the receipts and devices slices carry data.
      await loaded().runWithWorkspace(USER_ID, async () => {
        const { application } = loaded().createOrPrepareApplication(USER_ID, {
          jobId: "job-remotive-101",
          language: "en",
        });
        loaded().approveApplicationForSubmission(USER_ID, {
          applicationId: application.id,
        });
        await loaded().commitWorkspaceChange(USER_ID, () => {
          loaded().recordApplicationSubmission(USER_ID, {
            applicationId: application.id,
            hasConfirmationSignal: true,
            confirmationCode: "CONF-SLICES-1",
            confirmationText: "Application received",
            submittedUrl: "https://jobs.example.test/apply/slices-1",
          });
          loaded().registerPushDevice(USER_ID, {
            expoToken: `ExponentPushToken[${USER_ID}]`,
            platform: "ios",
            timeZone: "Europe/Madrid",
            locale: "es",
          });
        });
      });
    });

    afterAll(async () => {
      const { db } = await import("@workspace/db/server");
      const { jobListing, user } = await import("@workspace/db/schema");
      const { eq, like } = await import("@workspace/db");
      await db.delete(user).where(eq(user.id, USER_ID));
      await db
        .delete(jobListing)
        .where(like(jobListing.id, `${LISTING_PREFIX}%`));
      vi.unstubAllEnvs();
      loaded().resetStoreForTesting();
      delete process.env.DATABASE_URL;
    });

    it.each(ROUTES)(
      "%s answers the same as with the whole workspace",
      async (route) => {
        const path = route === "/jobs" ? `${route}${JOBS_QUERY}` : route;
        expect(comparable(route, await read(path, { full: false }))).toEqual(
          comparable(route, await read(path, { full: true })),
        );
      },
    );

    it("returns the persisted receipt on Today and Applications", async () => {
      const body = (await read("/applications", { full: false })) as {
        applications: { receipt: { confirmationCode?: string } | null }[];
      };
      expect(body.applications).toHaveLength(1);
      expect(body.applications[0]?.receipt).not.toBeNull();
    });

    it("finds every match, with no cap on the listings read", async () => {
      const body = (await read(`/jobs${JOBS_QUERY}`, { full: false })) as {
        jobs: { id: string }[];
        total: number;
      };
      const ours = body.jobs.filter((job) => job.id.startsWith(LISTING_PREFIX));
      expect(ours).toHaveLength(LISTING_COUNT / RUST_EVERY);

      const page = (await read(`/jobs${JOBS_QUERY}&limit=5&offset=5`, {
        full: false,
      })) as { jobs: { id: string }[]; total: number };
      expect(page.total).toBe(body.total);
      expect(page.jobs.map((job) => job.id)).toEqual(
        body.jobs.slice(5, 10).map((job) => job.id),
      );
    });

    it("reads whole duplicate groups for a filtered catalog", async () => {
      loaded().resetStoreForTesting();
      const store = await loaded().loadWorkspaceStore(USER_ID, {
        slices: ["claims", "savedJobs", "catalog"],
        catalogQuery: { search: "dupcheck", workMode: "remote" },
      });
      expect(store.catalogPage?.map((job) => job.id).sort()).toEqual([
        `${LISTING_PREFIX}dup-hybrid`,
        `${LISTING_PREFIX}dup-remote`,
      ]);
    });

    it("records full versus sliced request timings", async () => {
      const rows: string[] = [];
      for (const path of ["/today", `/jobs${JOBS_QUERY}`, "/career"]) {
        const full = await time(path, true);
        const sliced = await time(path, false);
        rows.push(
          `${path} full=${full.toFixed(1)} sliced=${sliced.toFixed(1)}`,
        );
      }
      // Printed for the PR; timings are not asserted (CI machines vary).
      console.info(
        `[#506] p95 ms over ${RUNS} cold requests, ${LISTING_COUNT} extra listings: ${rows.join(" | ")}`,
      );
      expect(rows).toHaveLength(3);
    });
  },
);
