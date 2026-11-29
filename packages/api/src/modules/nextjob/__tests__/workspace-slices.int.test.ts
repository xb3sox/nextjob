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

// Unique per run: concurrent runs on one database never share fixtures.
const RUN = USER_ID.slice(3, 11);
const LISTING_PREFIX = `job-it-slices-${RUN}-`;
const LISTING_COUNT = 2000;
const RUST_EVERY = 40;
const RUNS = 15;
const JOBS_QUERY = "?search=rust&workMode=remote";

/** A route's JSON from a cold process, sliced or with the whole workspace. */
const read = async (
  path: string,
  { full, cold = true }: { full: boolean; cold?: boolean },
) => {
  if (cold) {
    loaded().resetStoreForTesting();
  }
  // Set either way: an inherited value must not turn a sliced read full.
  const previous = process.env.NEXTJOB_FULL_HYDRATION;
  process.env.NEXTJOB_FULL_HYDRATION = full ? "1" : "0";
  try {
    const response = await app.request(`/nextjob${path}`);
    expect(response.status).toBe(200);
    return await response.json();
  } finally {
    if (previous === undefined) {
      delete process.env.NEXTJOB_FULL_HYDRATION;
    } else {
      process.env.NEXTJOB_FULL_HYDRATION = previous;
    }
  }
};

// Seeded workspaces stamp records with the current time; one frozen clock
// keeps two hydrations of the same data byte-identical.
const withFrozenClock = async (fn: () => Promise<void>) => {
  vi.useFakeTimers({
    toFake: ["Date"],
    now: new Date("2026-11-29T00:00:00Z"),
  });
  try {
    await fn();
  } finally {
    vi.useRealTimers();
  }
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
        // A duplicate of listing 0 (same company, title and location, same
        // posting time) and an equal-score peer, inserted before listing 0 so
        // the process catalog meets them against id order. They exercise
        // canonical choice and tie order.
        ...[
          { suffix: "0-dup", companyName: `Company 0 ${RUN}` },
          { suffix: "0-peer", companyName: `Company 0 ${RUN} Peer` },
        ].map(({ suffix, companyName }) => ({
          id: `${LISTING_PREFIX}${suffix}`,
          externalId: `${LISTING_PREFIX}${suffix}`,
          sourceName: "Integration Test",
          sourceUrl: `https://example.test/jobs/${suffix}`,
          fingerprint: `${LISTING_PREFIX}${suffix}`,
          title: "Rust Engineer 0",
          companyName,
          workMode: "remote" as const,
          description: "Integration test listing.",
          requiredSkills: ["Rust"],
          postedAt: new Date(postedAt),
        })),
        ...Array.from({ length: LISTING_COUNT }, (_, index) => {
          const isRust = index % RUST_EVERY === 0;
          return {
            id: `${LISTING_PREFIX}${index}`,
            externalId: `${LISTING_PREFIX}${index}`,
            sourceName: "Integration Test",
            sourceUrl: `https://example.test/jobs/${index}`,
            fingerprint: `${LISTING_PREFIX}${index}`,
            title: isRust ? `Rust Engineer ${index}` : `Engineer ${index}`,
            companyName: `Company ${index} ${RUN}`,
            workMode:
              index % 2 === 0 ? ("remote" as const) : ("hybrid" as const),
            description: "Integration test listing.",
            requiredSkills: isRust ? ["Rust"] : ["TypeScript"],
            postedAt: new Date(postedAt - index * 60_000),
          };
        }),
      ]);

      // A persisted workspace with an application and its receipt, and a
      // push device, so the receipts and devices slices carry data.
      await loaded().runWithWorkspace(USER_ID, async () => {
        const { application } = loaded().createOrPrepareApplication(USER_ID, {
          jobId: `${LISTING_PREFIX}0`,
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
      (route) =>
        withFrozenClock(async () => {
          const path = route === "/jobs" ? `${route}${JOBS_QUERY}` : route;
          expect(await read(path, { full: false })).toEqual(
            await read(path, { full: true }),
          );
        }),
    );

    it("answers the same with a warm process catalog", () =>
      withFrozenClock(async () => {
        // A full read fills the process catalog and starts its refresh window;
        // later reads in the window skip the catalog query in both modes.
        await read("/today", { full: true });
        for (const route of Object.keys(loaded().READ_ROUTE_SLICES)) {
          const path = route === "/jobs" ? `${route}${JOBS_QUERY}` : route;
          expect(await read(path, { full: false, cold: false })).toEqual(
            await read(path, { full: true, cold: false }),
          );
        }
      }));

    it("lists the same jobs after a sliced read loaded a reference first", () =>
      withFrozenClock(async () => {
        // A sliced route loads only referenced listings into a cold process
        // catalog; a later full catalog read must not rank or group
        // differently because of that.
        await read("/applications", { full: false });
        const afterSliced = await read(`/jobs${JOBS_QUERY}`, {
          full: false,
          cold: false,
        });
        await read("/applications", { full: true });
        const afterFull = await read(`/jobs${JOBS_QUERY}`, {
          full: true,
          cold: false,
        });
        expect(afterSliced).toEqual(afterFull);
        const ids = (afterSliced as { jobs: { id: string }[] }).jobs.map(
          (job) => job.id,
        );
        // Same posting time: the canonical listing is the lower id, and the
        // equal-score peer follows it.
        expect(ids).toContain(`${LISTING_PREFIX}0`);
        expect(ids).not.toContain(`${LISTING_PREFIX}0-dup`);
        expect(ids.indexOf(`${LISTING_PREFIX}0`)).toBeLessThan(
          ids.indexOf(`${LISTING_PREFIX}0-peer`),
        );
      }));

    it("returns the persisted receipt on Today and Applications", async () => {
      const applications = (await read("/applications", { full: false })) as {
        applications: { receipt: { confirmationCode: string | null } | null }[];
      };
      const today = (await read("/today", { full: false })) as {
        applications: { receipt: { confirmationCode: string | null } | null }[];
      };
      for (const body of [applications, today]) {
        expect(body.applications).toHaveLength(1);
        expect(body.applications[0]?.receipt?.confirmationCode).toBe(
          "CONF-SLICES-1",
        );
      }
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
