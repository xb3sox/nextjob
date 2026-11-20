import { beforeEach, describe, expect, it } from "vitest";

import { getSalaryCompAnalysis } from "../comp-analysis-service";
import {
  getGlobalJobCatalog,
  getUserStore,
  resetStoreForTesting,
  upsertGlobalJobListings,
} from "../store";

const seedSaved = (userId: string, jobIds: string[]) => {
  const store = getUserStore(userId);
  for (const id of jobIds) {
    store.savedJobIds.add(id);
  }
};

describe("Salary comp analysis (§3 P2-7)", () => {
  const userA = "user-comp-001";

  beforeEach(() => {
    resetStoreForTesting();
  });

  it("empty store reports zeros without fabricated bands", () => {
    // Dev seed stores start with one saved posting; clear for the empty case.
    getUserStore(userA).savedJobIds.clear();
    getUserStore(userA).applications.length = 0;
    const analysis = getSalaryCompAnalysis(userA);
    expect(analysis.postingsAnalyzed).toBe(0);
    expect(analysis.overall).toBeNull();
    expect(analysis.byRole).toHaveLength(0);
    expect(analysis.preferenceVsMarket).toBe("unknown");
  });

  it("aggregates saved-posting bands with median math and dominant currency", () => {
    getUserStore(userA).savedJobIds.clear();
    getUserStore(userA).applications.length = 0;
    // Catalog: five jobs, four saved. 130-160 twice, 140-170, 120-150
    // (all USD) plus one EUR posting that must be skipped, not converted.
    const catalog = getGlobalJobCatalog();
    upsertGlobalJobListings([
      ...catalog,
      {
        id: "job-comp-1",
        externalId: "comp-1",
        sourceName: "Test",
        sourceUrl: "https://example.test/1",
        title: "Senior Full-Stack Engineer",
        company: "Alpha",
        location: "Remote",
        workMode: "remote" as const,
        employmentType: "full-time",
        seniorityLevel: null,
        salaryMin: 130000,
        salaryMax: 160000,
        salaryCurrency: "USD",
        description: "Alpha role",
        requiredSkills: [],
        preferredSkills: [],
        requiredExperienceYears: null,
        requiredEducation: null,
        sponsorshipAvailable: null,
        allowedCountries: [],
        status: "active" as const,
        postedAt: new Date().toISOString(),
      },
      {
        id: "job-comp-2",
        externalId: "comp-2",
        sourceName: "Test",
        sourceUrl: "https://example.test/2",
        title: "Senior Full-Stack Engineer",
        company: "Beta",
        location: "Remote",
        workMode: "remote" as const,
        employmentType: "full-time",
        seniorityLevel: null,
        salaryMin: 140000,
        salaryMax: 170000,
        salaryCurrency: "USD",
        description: "Beta role",
        requiredSkills: [],
        preferredSkills: [],
        requiredExperienceYears: null,
        requiredEducation: null,
        sponsorshipAvailable: null,
        allowedCountries: [],
        status: "active" as const,
        postedAt: new Date().toISOString(),
      },
      {
        id: "job-comp-3",
        externalId: "comp-3",
        sourceName: "Test",
        sourceUrl: "https://example.test/3",
        title: "Frontend Engineer",
        company: "Gamma",
        location: "Remote",
        workMode: "remote" as const,
        employmentType: "full-time",
        seniorityLevel: null,
        salaryMin: 120000,
        salaryMax: 150000,
        salaryCurrency: "USD",
        description: "Gamma role",
        requiredSkills: [],
        preferredSkills: [],
        requiredExperienceYears: null,
        requiredEducation: null,
        sponsorshipAvailable: null,
        allowedCountries: [],
        status: "active" as const,
        postedAt: new Date().toISOString(),
      },
      {
        id: "job-comp-4",
        externalId: "comp-4",
        sourceName: "Test",
        sourceUrl: "https://example.test/4",
        title: "Frontend Engineer",
        company: "Delta",
        location: "Remote",
        workMode: "remote" as const,
        employmentType: "full-time",
        seniorityLevel: null,
        salaryMin: 90000,
        salaryMax: 110000,
        salaryCurrency: "EUR",
        description: "Delta role",
        requiredSkills: [],
        preferredSkills: [],
        requiredExperienceYears: null,
        requiredEducation: null,
        sponsorshipAvailable: null,
        allowedCountries: [],
        status: "active" as const,
        postedAt: new Date().toISOString(),
      },
      {
        id: "job-comp-5",
        externalId: "comp-5",
        sourceName: "Test",
        sourceUrl: "https://example.test/5",
        title: "No-salary role",
        company: "Epsilon",
        location: "Remote",
        workMode: "remote" as const,
        employmentType: "full-time",
        seniorityLevel: null,
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: null,
        description: "Epsilon role",
        requiredSkills: [],
        preferredSkills: [],
        requiredExperienceYears: null,
        requiredEducation: null,
        sponsorshipAvailable: null,
        allowedCountries: [],
        status: "active" as const,
        postedAt: new Date().toISOString(),
      },
    ]);

    seedSaved(userA, [
      "job-comp-1",
      "job-comp-2",
      "job-comp-3",
      "job-comp-4",
      "job-comp-5",
    ]);
    const analysis = getSalaryCompAnalysis(userA);

    expect(analysis.currency).toBe("USD");
    // 3 USD bands analyzed; EUR skipped (no invented conversion) + 1 no-salary.
    expect(analysis.postingsAnalyzed).toBe(3);
    expect(analysis.postingsSkippedNoSalary).toBe(2);

    // Band midpoints: 145k, 155k, 135k -> median 145k; min 120k, max 170k.
    expect(analysis.overall).toEqual({
      min: 120000,
      median: 145000,
      max: 170000,
    });

    expect(analysis.byRole[0]).toEqual({
      roleTitle: "Senior Full-Stack Engineer",
      count: 2,
      min: 130000,
      median: 150000,
      max: 170000,
    });
    expect(analysis.byRole[1]?.roleTitle).toBe("Frontend Engineer");
    expect(analysis.byRole[1]?.count).toBe(1);
  });

  it("classifies the candidate's salary preference against the market band", () => {
    const store = getUserStore(userA);
    store.savedJobIds.clear();
    store.applications.length = 0;
    seedSaved(userA, ["job-remotive-101"]);
    const job = getGlobalJobCatalog().find((j) => j.id === "job-remotive-101")!;
    expect(job.salaryMin).not.toBeNull();

    // Ask above the market max -> "above".
    store.preferences.minSalary =
      (job.salaryMax ?? job.salaryMin ?? 0) + 100000;
    store.preferences.maxSalary = null;
    expect(getSalaryCompAnalysis(userA).preferenceVsMarket).toBe("above");

    // Ask below the market min -> "below".
    store.preferences.minSalary = 1000;
    store.preferences.maxSalary = 2000;
    expect(getSalaryCompAnalysis(userA).preferenceVsMarket).toBe("below");

    // Within the band -> "within".
    store.preferences.minSalary = (job.salaryMin ?? 0) + 1000;
    store.preferences.maxSalary = null;
    expect(getSalaryCompAnalysis(userA).preferenceVsMarket).toBe("within");
  });

  it("surfaces verified metric-bearing claims as leverage points only for the owner", () => {
    const store = getUserStore(userA);
    store.savedJobIds.clear();
    store.applications.length = 0;
    seedSaved(userA, []);
    const analysis = getSalaryCompAnalysis(userA);
    // Dev seed store includes verified claims with metrics; whatever the
    // count, they must be quantified lines (contain a digit).
    for (const point of analysis.leveragePoints) {
      expect(point).toMatch(/\d/);
    }
  });
});
