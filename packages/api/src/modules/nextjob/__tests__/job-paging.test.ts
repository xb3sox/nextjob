import { describe, expect, it } from "vitest";

import { toJobListingRow } from "../job-listing-row";
import {
  compareRankedJobs,
  decodeJobCursor,
  encodeJobCursor,
  pageRankedJobs,
} from "../jobs-service";
import { computeJobSearchKey } from "../store";

import type { JobPage } from "../jobs-service";
import type { RawJobListing } from "../store";

interface RankedStub {
  overallScore: number;
  id: string;
}

const ranked = (pairs: [number, string][]): RankedStub[] =>
  pairs
    .map(([overallScore, id]) => ({ overallScore, id }))
    .sort(compareRankedJobs);

describe("job ranking and keyset paging (#510)", () => {
  it("breaks equal scores by id code point, not locale", () => {
    const jobs = ranked([
      [80, "job-b"],
      [90, "job-z"],
      [80, "job-B"],
      [80, "job-a-1"],
      [80, "job-a"],
    ]);
    expect(jobs.map((job) => job.id)).toEqual([
      "job-z",
      "job-B",
      "job-a",
      "job-a-1",
      "job-b",
    ]);
  });

  it("walks every job exactly once across pages", () => {
    const jobs = ranked(
      Array.from({ length: 23 }, (_, index): [number, string] => [
        index % 4,
        `job-${index}`,
      ]),
    );
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: JobPage<RankedStub> = pageRankedJobs(jobs, {
        cursor: cursor ? decodeJobCursor(cursor) : undefined,
        limit: 5,
      });
      expect(page.jobs.length).toBeLessThanOrEqual(5);
      seen.push(...page.jobs.map((job) => job.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual(jobs.map((job) => job.id));
  });

  it("returns the whole ranked list without paging", () => {
    const jobs = ranked([
      [1, "a"],
      [2, "b"],
    ]);
    expect(pageRankedJobs(jobs, {})).toEqual({ jobs, nextCursor: null });
  });

  it("keeps later pages stable when an earlier job disappears", () => {
    const jobs = ranked([
      [90, "a"],
      [80, "b"],
      [70, "c"],
      [60, "d"],
    ]);
    const first = pageRankedJobs(jobs, { limit: 2 });
    const cursor = decodeJobCursor(first.nextCursor!);
    const second = pageRankedJobs(
      jobs.filter((job) => job.id !== "a"),
      { cursor, limit: 2 },
    );
    expect(second.jobs.map((job) => job.id)).toEqual(["c", "d"]);
  });

  it("rejects a cursor that is not one", () => {
    expect(decodeJobCursor("not-a-cursor")).toBeUndefined();
    expect(
      decodeJobCursor(Buffer.from('{"score":"x"}').toString("base64url")),
    ).toBeUndefined();
    expect(decodeJobCursor(encodeJobCursor({ score: 7, id: "j" }))).toEqual({
      score: 7,
      id: "j",
    });
  });

  it("stores the same search key the in-memory filter reads", () => {
    const job = {
      id: "job-1",
      externalId: "x",
      sourceName: "S",
      sourceUrl: "https://example.test",
      title: "Senior RUST Engineer",
      company: "Acme",
      location: "Berlin",
      workMode: "remote",
      employmentType: "full-time",
      seniorityLevel: null,
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
      description: "",
      requiredSkills: ["Tokio", "SQL"],
      preferredSkills: [],
      requiredExperienceYears: null,
      requiredEducation: null,
      sponsorshipAvailable: null,
      allowedCountries: [],
      status: "active",
      postedAt: null,
    } satisfies RawJobListing;
    expect(computeJobSearchKey(job)).toBe(
      "senior rust engineer acme berlin tokio sql",
    );
    expect(toJobListingRow(job).searchKey).toBe(computeJobSearchKey(job));
  });
});
