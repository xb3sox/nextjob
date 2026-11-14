import { beforeEach, describe, expect, it } from "vitest";

import { computeTrustScore } from "../jobs-service";
import { resetStoreForTesting } from "../store";

import type { RawJobListing } from "../store";

const baseJob: RawJobListing = {
  id: "job-1",
  externalId: "ext-1",
  sourceName: "Remotive Public Feed",
  sourceUrl: "https://remotive.com/remote-jobs/example",
  title: "Senior Full-Stack Engineer",
  company: "Acme Cloud Systems",
  location: "Remote (Global)",
  workMode: "remote",
  employmentType: "full-time",
  seniorityLevel: "Senior",
  salaryMin: 145000,
  salaryMax: 175000,
  salaryCurrency: "USD",
  description: "Build distributed TypeScript services.",
  requiredSkills: ["TypeScript"],
  preferredSkills: ["Docker"],
  requiredExperienceYears: 5,
  requiredEducation: null,
  sponsorshipAvailable: true,
  allowedCountries: ["Global"],
  status: "active",
  postedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
};

beforeEach(() => {
  resetStoreForTesting();
});

describe("Trust score", () => {
  it("labels a clean, fresh, transparent listing as trusted", () => {
    const score = computeTrustScore(baseJob);
    expect(score.label).toBe("trusted");
    expect(score.score).toBeGreaterThanOrEqual(80);
    expect(score.reasons).toHaveLength(0);
  });

  it("flags tampered, stale, opaque postings with reasons", () => {
    const score = computeTrustScore({
      ...baseJob,
      postingFlags: [
        {
          kind: "hidden_text_html",
          excerpt: '<span style="position:absolute;left:-9999px">',
          severity: "warning",
        },
        {
          kind: "bidi_controls",
          excerpt: "\u202E",
          severity: "warning",
        },
      ],
      status: "expired",
      postedAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString(),
      salaryMin: null,
      salaryMax: null,
    });

    expect(score.label).toBe("flagged");
    expect(score.score).toBeLessThan(60);
    expect(score.reasons.length).toBeGreaterThanOrEqual(3);
    expect(score.reasons.some((reason) => reason.includes("flag"))).toBe(true);
    expect(score.reasons.some((reason) => reason.includes("old"))).toBe(true);
    expect(score.reasons.some((reason) => reason.includes("salary"))).toBe(
      true,
    );
  });

  it("deducts for unknown sources", () => {
    const known = computeTrustScore(baseJob);
    const unknown = computeTrustScore({
      ...baseJob,
      sourceName: "Mystery Board",
      sourceUrl: "https://mystery-jobs.example.com/listing/1",
    });

    expect(unknown.score).toBeLessThan(known.score);
    expect(unknown.reasons.some((reason) => reason.includes("source"))).toBe(
      true,
    );
  });

  it("respects the trusted/review/flagged boundaries", () => {
    // Fresh active listing with minor deduction lands in review when only
    // salary transparency is missing (100 - 10 = 90 would be trusted; force
    // mid-band with an old posting: 100 - 25 - 10 = 65 -> review).
    const review = computeTrustScore({
      ...baseJob,
      postedAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString(),
      salaryMin: null,
      salaryMax: null,
    });
    expect(review.label).toBe("review");
    expect(review.score).toBeGreaterThanOrEqual(60);
    expect(review.score).toBeLessThan(80);
  });
});
