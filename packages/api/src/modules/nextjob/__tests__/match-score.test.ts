import { describe, expect, it } from "vitest";

import {
  compareSalaryToTarget,
  evaluateJobFitForUser,
  normalizeSkill,
} from "../jobs-service";

import type {
  CareerClaimItem,
  CareerPreferences,
  RawJobListing,
} from "../store";

const baseJob: RawJobListing = {
  id: "job-1",
  externalId: "ext-1",
  sourceName: "Greenhouse Public Board",
  sourceUrl: "https://boards.greenhouse.io/acme/jobs/1",
  title: "Senior Frontend Engineer",
  company: "Acme",
  location: "Remote",
  workMode: "remote",
  employmentType: "full-time",
  seniorityLevel: "Senior",
  salaryMin: 140000,
  salaryMax: 170000,
  salaryCurrency: "USD",
  description: "Build product UI in TypeScript and React.",
  requiredSkills: ["TypeScript", "React", "Node.js"],
  preferredSkills: [],
  requiredExperienceYears: null,
  requiredEducation: null,
  sponsorshipAvailable: null,
  allowedCountries: [],
  status: "active",
  postedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
};

const preferences: CareerPreferences = {
  targetRoles: ["Frontend Engineer"],
  locations: ["Remote"],
  workModes: ["remote"],
  minSalary: 120000,
  maxSalary: null,
  currency: "USD",
  seniorityLevels: [],
  employmentTypes: [],
  excludedCompanies: [],
  excludedKeywords: [],
  requireApprovalBeforeSubmit: true,
  requireApprovalForProfileChanges: true,
  workAuthorizationCountries: ["US"],
  requiresSponsorship: false,
  automationMode: "review_first",
  autoApplyMinMatchScore: 85,
  dailyApplicationCap: 15,
  autoApplyKeywords: [],
};

const claim = (skills: string[]): CareerClaimItem => ({
  id: "claim-1",
  userId: "user-1",
  profileId: "profile-1",
  evidenceId: null,
  category: "experience",
  title: "Frontend Engineer",
  organization: "Previous Co",
  location: null,
  startDate: null,
  endDate: null,
  isCurrent: true,
  description: "Shipped product UI.",
  skills,
  metrics: [],
  verificationStatus: "verified",
  confidence: 1,
  conflictWithClaimId: null,
  conflictDetails: null,
  updatedAt: new Date(0).toISOString(),
});

const evaluate = (
  job: Partial<RawJobListing> = {},
  prefs: Partial<CareerPreferences> = {},
  skills = ["typescript", "React.js", "NodeJS"],
) =>
  evaluateJobFitForUser(
    { ...baseJob, ...job },
    [claim(skills)],
    { ...preferences, ...prefs },
    6,
    false,
    null,
    [],
  );

describe("Match score", () => {
  it("is deterministic and rates a strong, explained match 5/5", () => {
    const first = evaluate();
    const second = evaluate();
    expect(second.match).toEqual(first.match);
    expect(first.overallScore).toBe(second.overallScore);
    expect(first.match.rating).toBe(5);
    expect(first.match.vetoed).toBe(false);
    expect(first.match.reasons.every((r) => r.kind === "match")).toBe(true);
    expect(first.match.reasons.length).toBeGreaterThan(0);
  });

  it("matches a qualified candidate whose skill wording differs", () => {
    const fit = evaluate();
    expect(fit.fitAnalysis.missingRequired).toEqual([]);
    expect(fit.fitAnalysis.keywordGap.missing).toEqual([]);
    expect(normalizeSkill("Node.js")).toBe(normalizeSkill("nodejs"));
    expect(normalizeSkill("C++")).not.toBe(normalizeSkill("C#"));
  });

  it("vetoes an excluded company with the reason first", () => {
    const fit = evaluate({}, { excludedCompanies: ["acme"] });
    expect(fit.match.vetoed).toBe(true);
    expect(fit.match.rating).toBe(1);
    expect(fit.overallScore).toBeLessThanOrEqual(35);
    expect(fit.match.reasons[0]).toEqual({
      kind: "deal_breaker",
      text: "You excluded Acme in your preferences.",
    });
  });

  it("vetoes an excluded keyword as a whole word only", () => {
    const vetoed = evaluate(
      { description: "On-call rotation required." },
      { excludedKeywords: ["on-call"] },
    );
    expect(vetoed.match.dealBreakers).toEqual([
      'Posting mentions "on-call", which you excluded.',
    ]);
    const notVetoed = evaluate({}, { excludedKeywords: ["act"] });
    expect(notVetoed.match.vetoed).toBe(false);
  });

  it("puts an explicit hard blocker before any match reason", () => {
    const fit = evaluate(
      { sponsorshipAvailable: false },
      { requiresSponsorship: true },
    );
    expect(fit.recommendation).toBe("ineligible");
    expect(fit.match.rating).toBe(1);
    expect(fit.match.reasons[0]?.kind).toBe("blocker");
  });

  it("separates unresolved evidence from blockers", () => {
    const fit = evaluate({ salaryMin: null, salaryMax: null });
    expect(fit.match.salaryComparison).toBe("unresolved");
    expect(fit.match.reasons.some((r) => r.kind === "blocker")).toBe(false);
    expect(fit.match.reasons[0]?.kind).toBe("unresolved");
  });
});

describe("Pay on compatible terms", () => {
  it("does not compare a monthly SAR salary with a USD target", () => {
    const sar = { salaryMin: 25000, salaryMax: 30000, salaryCurrency: "SAR" };
    expect(compareSalaryToTarget(sar, preferences)).toBe("unresolved");
    const fit = evaluate(sar);
    expect(fit.match.rating).toBe(5);
    expect(fit.fitAnalysis.whyMatches.join(" ")).not.toMatch(/USD|meets/);
    const unresolved = fit.match.reasons.find((r) => r.kind === "unresolved");
    expect(unresolved?.text).toContain("SAR 25,000–30,000");
  });

  it("never invents a USD label for missing currency", () => {
    const fit = evaluate({ salaryCurrency: null });
    expect(fit.match.salaryComparison).toBe("unresolved");
    const text = JSON.stringify([fit.match, fit.fitAnalysis.whyMatches]);
    expect(text).not.toContain("USD 140");
    expect(text).toContain("currency not stated");
  });

  it("scores comparable figures on the same terms", () => {
    expect(evaluate().match.salaryComparison).toBe("meets");
    const below = evaluate({ salaryMin: 80000, salaryMax: 90000 });
    expect(below.match.salaryComparison).toBe("below");
    expect(below.match.reasons.some((r) => r.kind === "gap")).toBe(true);
  });

  it("compares a minimum-only band in the same currency", () => {
    const fit = evaluate({ salaryMin: 140000, salaryMax: null });
    expect(fit.match.salaryComparison).toBe("meets");
  });

  it("unknown pay never scores below pay known to be under the floor", () => {
    const weak = { title: "Data Analyst", workMode: "on-site" as const };
    const unknown = evaluate({ ...weak, salaryCurrency: null }, {}, []);
    const below = evaluate({ ...weak, salaryMax: 90000 }, {}, []);
    expect(unknown.overallScore).toBeGreaterThanOrEqual(below.overallScore);
  });

  it("incomparable units neither earn nor lose the salary points", () => {
    const meets = evaluate();
    const unknown = evaluate({ salaryCurrency: "SAR" });
    const below = evaluate({ salaryMax: 90000 });
    expect(unknown.overallScore).toBe(meets.overallScore);
    expect(unknown.overallScore).toBeGreaterThan(below.overallScore);
  });
});
