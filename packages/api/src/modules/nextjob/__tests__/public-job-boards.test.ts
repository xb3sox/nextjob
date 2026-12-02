import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildDigestForUser } from "../digest-service";
import { configuredJobBoards } from "../job-board-permissions";
import { runJobBoardRefresh } from "../job-board-refresh";
import { toJobListingRow, toRawJobListing } from "../job-listing-row";
import { listJobsWithFitForUser } from "../jobs-service";
import { parseBoard, visitBoard } from "../public-job-boards";
import {
  findVisibleJob,
  getUserStore,
  resetStoreForTesting,
  upsertGlobalJobListings,
} from "../store";

import type { PublicJobBoard } from "../job-board-permissions";
import type { jobListing } from "@workspace/db/schema";

const owner = "fixture-candidate";
const greenhouse: PublicJobBoard = {
  provider: "greenhouse",
  board: "fixture",
  company: "Fixture Employer",
  permission: "fixture-grant",
};
const lever: PublicJobBoard = { ...greenhouse, provider: "lever" };
const ashby: PublicJobBoard = { ...greenhouse, provider: "ashby" };
// Field shapes recorded from the public Greenhouse, Lever demo and Ashby
// board responses. Synthetic identifiers and descriptions replace employer content.
const gcc = {
  id: 241,
  title: "Patient Coordinator",
  location: { name: "Riyadh, Saudi Arabia" },
  absolute_url: "https://job-boards.greenhouse.io/fixture/jobs/241",
  content: "&lt;p&gt;Coordinate patient visits.&lt;/p&gt;",
};
const sparse = {
  id: "312",
  text: "Warehouse Associate",
  hostedUrl: "https://jobs.lever.co/fixture/312",
};
const restricted = {
  title: "Patient Coordinator",
  location: "Worldwide",
  workplaceType: "Remote",
  employmentType: "PartTime",
  jobUrl: "https://jobs.ashbyhq.com/fixture/abc",
  isListed: true,
  descriptionPlain:
    "Coordinate referrals. Applicants must be based in the United States.",
};

beforeEach(() => {
  resetStoreForTesting();
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv(
    "NEXTJOB_PUBLIC_JOB_BOARDS",
    JSON.stringify([greenhouse, lever, ashby]),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("permitted board ingestion and discovery", () => {
  it("requires an explicit board grant and never contacts Remotive", async () => {
    vi.stubEnv("NEXTJOB_PUBLIC_JOB_BOARDS", "");
    const fetch = vi.fn<typeof globalThis.fetch>();
    vi.stubGlobal("fetch", fetch);
    expect(await runJobBoardRefresh()).toEqual({ addedCount: 0, sources: [] });
    expect(fetch).not.toHaveBeenCalled();
    vi.stubEnv(
      "NEXTJOB_PUBLIC_JOB_BOARDS",
      JSON.stringify([{ ...greenhouse, permission: "" }]),
    );
    expect(configuredJobBoards()).toEqual([]);
  });

  it("keeps missing facts unknown from all adapters through filters, fit and the digest", async () => {
    const fetch = vi.fn<(url: string) => Promise<Response>>((url) =>
      Promise.resolve(
        Response.json(
          url.includes("greenhouse")
            ? { jobs: [gcc, { ...gcc, id: 242 }] }
            : url.includes("lever")
              ? [sparse]
              : { jobs: [restricted] },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetch);
    const store = getUserStore(owner);
    store.preferences.targetRoles = ["Patient Coordinator"];
    store.preferences.workModes = ["remote"];
    store.profile.location = "Riyadh, Saudi Arabia";
    store.preferences.requiresSponsorship = false;
    await runJobBoardRefresh();
    expect(fetch).toHaveBeenCalledTimes(3);
    const imported = listJobsWithFitForUser(owner).filter(
      (job) => job.lastVerifiedAt,
    );
    expect(imported).toHaveLength(3);
    const gccRole = imported.find((job) =>
      job.sourceName.includes("Greenhouse"),
    );
    const sparseRole = imported.find((job) => job.sourceName.includes("Lever"));
    const restrictedRole = imported.find((job) =>
      job.sourceName.includes("Ashby"),
    );
    for (const role of imported) {
      expect(role).toMatchObject({
        requiredSkills: [],
        preferredSkills: [],
        seniorityLevel: null,
        requiredExperienceYears: null,
        sponsorshipAvailable: null,
        allowedCountries: [],
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: null,
        postedAt: null,
      });
      expect(role.fitAnalysis.requirementsMet).toEqual([]);
    }
    expect(gccRole).toMatchObject({
      title: "Patient Coordinator",
      description: "Coordinate patient visits.",
      workMode: "any",
      employmentType: "unknown",
      eligibilityStatus: "unknown",
    });
    expect(sparseRole).toMatchObject({
      workMode: "any",
      employmentType: "unknown",
      overallScore: 0,
    });
    expect(restrictedRole).toMatchObject({
      workMode: "remote",
      employmentType: "part-time",
      eligibilityStatus: "ineligible",
    });
    expect(
      listJobsWithFitForUser(owner, { sponsorshipOnly: true }).some(
        (job) => job.lastVerifiedAt,
      ),
    ).toBe(false);
    expect(
      listJobsWithFitForUser(owner, { employmentType: "full-time" }).some(
        (job) => job.lastVerifiedAt,
      ),
    ).toBe(false);
    const matches = () =>
      buildDigestForUser(owner, null).newMatches.filter(
        (match) => match.sourceName,
      );
    expect(matches().map((match) => match.jobId)).not.toContain(
      restrictedRole?.id,
    );
    expect(matches().map((match) => match.jobId)).not.toContain(sparseRole?.id);
    store.profile.location = "Chicago, United States";
    expect(matches()).toEqual([
      expect.objectContaining({
        jobId: restrictedRole?.id,
        sourceUrl: restricted.jobUrl,
        sourceName: "Fixture Employer via Ashby",
        eligibilityUnverified: true,
      }),
    ]);
    store.preferences.requiresSponsorship = true;
    expect(matches()).toHaveLength(0);
    vi.stubEnv("NEXTJOB_PUBLIC_JOB_BOARDS", "[]");
    expect(
      listJobsWithFitForUser(owner).some((job) => job.lastVerifiedAt),
    ).toBe(false);
  });

  it("checks individual jobs before confirming closure and preserves saved references", async () => {
    vi.stubEnv("NEXTJOB_PUBLIC_JOB_BOARDS", JSON.stringify([greenhouse]));
    let feed = Response.json({ jobs: [gcc] });
    let detail = new Response(null, { status: 503 });
    vi.stubGlobal("fetch", (url: string) =>
      Promise.resolve((url.includes("/jobs/") ? detail : feed).clone()),
    );
    await runJobBoardRefresh();
    const id = "job-greenhouse-live-241";
    const original = findVisibleJob(owner, id);
    getUserStore(owner).savedJobIds.add(id);
    feed = new Response(null, { status: 503 });
    await runJobBoardRefresh();
    expect(findVisibleJob(owner, id)).toEqual(original);
    feed = Response.json({ jobs: [] });
    await runJobBoardRefresh();
    expect(findVisibleJob(owner, id)).toEqual(original);
    detail = new Response(null, { status: 404 });
    await runJobBoardRefresh();
    expect(listJobsWithFitForUser(owner).some((job) => job.id === id)).toBe(
      false,
    );
    expect(
      listJobsWithFitForUser(owner, { savedOnly: true }).find(
        (job) => job.id === id,
      ),
    ).toMatchObject({ id, status: "expired", isSaved: true });
    feed = Response.json({ jobs: [gcc] });
    await runJobBoardRefresh();
    expect(findVisibleJob(owner, id)).toMatchObject({
      id,
      status: "active",
      firstSeenAt: original?.firstSeenAt,
    });
  });

  it("removes direct-link-only Ashby postings from discovery without claiming closure", async () => {
    vi.stubEnv("NEXTJOB_PUBLIC_JOB_BOARDS", JSON.stringify([ashby]));
    let listed = true;
    vi.stubGlobal("fetch", () =>
      Promise.resolve(
        Response.json({ jobs: [{ ...restricted, isListed: listed }] }),
      ),
    );
    await runJobBoardRefresh();
    const job = listJobsWithFitForUser(owner).find((job) => job.lastVerifiedAt);
    if (!job) throw new Error("Missing fixture");
    getUserStore(owner).savedJobIds.add(job.id);
    listed = false;
    await runJobBoardRefresh();
    expect(
      listJobsWithFitForUser(owner, { includeExpired: true }).some(
        (item) => item.id === job.id,
      ),
    ).toBe(false);
    expect(
      listJobsWithFitForUser(owner, { savedOnly: true }).find(
        (item) => item.id === job.id,
      )?.status,
    ).toBe("unlisted");
    expect(
      buildDigestForUser(owner, null).newMatches.some(
        (match) => match.jobId === job.id,
      ),
    ).toBe(false);
  });

  it("preserves annual pay from Lever and does not convert hourly pay to an annual claim", () => {
    const salaryRange = {
      min: 55000,
      max: 65000,
      currency: "SAR",
      interval: "per-year-salary",
    };
    const [annual, hourly] = parseBoard(
      lever,
      [
        { ...sparse, salaryRange },
        {
          ...sparse,
          id: "313",
          salaryRange: { ...salaryRange, interval: "per-hour-wage" },
        },
      ],
      new Date().toISOString(),
    ).listings;
    expect(annual).toMatchObject({
      salaryMin: 55000,
      salaryMax: 65000,
      salaryCurrency: "SAR",
    });
    expect(hourly).toMatchObject({
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
    });
  });

  it("does not treat malformed feeds as empty valid pages or follow unsafe listing URLs", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(Response.json({ message: "temporarily unavailable" })),
    );
    await expect(
      visitBoard(greenhouse, [], new Date().toISOString()),
    ).rejects.toThrow(/array/);
    const result = parseBoard(
      greenhouse,
      {
        jobs: [
          { ...gcc, absolute_url: "javascript:alert(1)" },
          { ...gcc, id: undefined },
        ],
      },
      new Date().toISOString(),
    );
    expect(result.listings).toHaveLength(0);
  });

  it("repairs the exact legacy import signature while preserving private and custom evidence", () => {
    const sample = parseBoard(
      greenhouse,
      { jobs: [gcc] },
      new Date().toISOString(),
    ).listings[0];
    if (!sample) throw new Error("Missing fixture");
    const row: typeof jobListing.$inferSelect = {
      ...toJobListingRow(sample),
      sourceName: "Greenhouse Public Board (fixture)",
      status: "active",
      feedBoard: null,
      lastVerifiedAt: null,
      sourceId: null,
      canonicalJobId: null,
      locationCity: null,
      locationState: null,
      roleFamily: "Engineering",
      freshnessScore: 1,
      createdAt: new Date(),
      expiresAt: null,
      salaryCurrency: "USD",
      seniorityLevel: "senior",
      employmentType: "full-time",
      minimumYearsExperience: 4,
      workMode: "hybrid",
      visaSponsorship: true,
      requiredSkills: ["TypeScript", "Next.js", "React"],
      preferredSkills: ["Distributed Systems", "PostgreSQL"],
      allowedCountries: ["Global"],
    };
    expect(toRawJobListing(row)).toMatchObject({
      requiredSkills: [],
      preferredSkills: [],
      sponsorshipAvailable: null,
      requiredExperienceYears: null,
      seniorityLevel: null,
      employmentType: "unknown",
      workMode: "any",
      allowedCountries: [],
    });
    expect(toRawJobListing({ ...row, capturedByUserId: owner })).toMatchObject({
      requiredSkills: row.requiredSkills,
      sponsorshipAvailable: true,
    });
    expect(
      toRawJobListing({ ...row, requiredSkills: ["Patient intake"] })
        .requiredSkills,
    ).toEqual(["Patient intake"]);
    const historical = toRawJobListing(row);
    upsertGlobalJobListings([historical]);
    expect(
      listJobsWithFitForUser(owner).some((job) => job.id === historical.id),
    ).toBe(false);
    expect(findVisibleJob(owner, historical.id)).toBeUndefined();
    getUserStore(owner).savedJobIds.add(historical.id);
    expect(findVisibleJob(owner, historical.id)?.id).toBe(historical.id);
  });
});
