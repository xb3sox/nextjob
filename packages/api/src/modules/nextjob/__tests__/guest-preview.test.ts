import { describe, expect, it } from "vitest";

import { buildGuestPreview, guestPreviewPayloadSchema } from "../guest-service";

const JOB_DESCRIPTION = `
Senior Frontend Engineer — Remote

We are looking for a frontend engineer to build dashboard interfaces in
React and TypeScript. You will own the design system, work with GraphQL
APIs, and ship accessible (WCAG AA) components.

Requirements:
- 5+ years of React and TypeScript in production
- Experience with GraphQL and testing (Playwright)
- Kubernetes exposure is a plus
- Strong written communication
`;

const RESUME_MATCHING = `
Senior Frontend Engineer
- Built dashboard surfaces in React and TypeScript serving 40k users
- Cut interface defect rate 30% by introducing Playwright suites
- Designed an accessibility-first component library (WCAG AA)
Skills: React, TypeScript, Playwright, GraphQL, Tailwind CSS
`;

describe("Guest preview (pre-signup, deterministic)", () => {
  it("matches overlapping keywords and returns verbatim proven bullets", () => {
    const preview = buildGuestPreview({
      jobDescription: JOB_DESCRIPTION,
      resumeText: RESUME_MATCHING,
    });

    const lowerMatched = preview.matchedKeywords.map((k) => k.toLowerCase());
    expect(lowerMatched).toContain("react");
    expect(lowerMatched).toContain("typescript");
    expect(lowerMatched).toContain("playwright");

    // Only lines from the visitor's own resume, strongest first: all four
    // are metric- or keyword-bearing verbatim lines.
    expect(preview.provenBullets.length).toBeGreaterThan(0);
    expect(preview.provenBullets.length).toBeLessThanOrEqual(4);
    for (const bullet of preview.provenBullets) {
      expect(RESUME_MATCHING).toContain(
        bullet.split(" ").slice(0, 6).join(" "),
      );
    }

    expect(preview.matchPct).toBeGreaterThan(50);
  });

  it("surfaces emphasized-but-missing requirements honestly", () => {
    const preview = buildGuestPreview({
      jobDescription: JOB_DESCRIPTION,
      resumeText:
        "Backend engineer. Wrote Python services and PostgreSQL schemas.\n" +
        "- Reduced batch job runtime 80% with query tuning\n" +
        "- Owned Kafka pipelines for 2M events per day\n" +
        "- Automated deployments with Docker and GitHub Actions\n" +
        "- Mentored three engineers through on-call rotations",
    });

    const lowerMissing = preview.missingKeywords.map((k) => k.toLowerCase());
    expect(lowerMissing).toContain("react");
    expect(lowerMissing).toContain("typescript");
    expect(lowerMissing).toContain("graphql");
    expect(preview.matchPct).toBeLessThan(50);
    expect(preview.provenBullets.length).toBeLessThanOrEqual(4);
    // No fabrication: bullets come from the pasted resume only.
    for (const bullet of preview.provenBullets) {
      expect(bullet).toMatch(
        /python|postgres|kafka|docker|batch|mentored|engineers|deployments|query|runtime|events|on-call|actions/i,
      );
    }
  });

  it("counts requirements the posting names only once", () => {
    const preview = buildGuestPreview({
      jobDescription:
        "Requirements: React, TypeScript, GraphQL and Kubernetes experience.",
      resumeText: "I build interfaces with React every day at my company.",
    });

    expect(preview.matchedKeywords.map((k) => k.toLowerCase())).toContain(
      "react",
    );
    const lowerMissing = preview.missingKeywords.map((k) => k.toLowerCase());
    expect(lowerMissing).toEqual(
      expect.arrayContaining(["typescript", "graphql", "kubernetes"]),
    );
    expect(preview.matchPct).toBe(25);
  });

  it("keeps short skills such as C# and Go", () => {
    const preview = buildGuestPreview({
      jobDescription: "We need C# and React. Go is a plus.",
      resumeText: "Five years of React on large dashboards.",
    });

    expect(preview.missingKeywords).toEqual(
      expect.arrayContaining(["C#", "Go"]),
    );
    expect(preview.matchPct).toBeLessThan(100);
  });

  it("matches Arabic postings and resumes", () => {
    const jobDescription =
      "مطلوب مهندس برمجيات خبرة في تطوير الواجهات باستخدام React وتصميم قواعد البيانات وإدارة الفريق";
    const exact = buildGuestPreview({
      jobDescription,
      resumeText: jobDescription,
    });
    expect(exact.matchPct).toBe(100);
    expect(exact.missingKeywords).toEqual([]);

    // The definite article and alef forms do not block a match.
    const variant = buildGuestPreview({
      jobDescription,
      resumeText: "مهندس البرمجيات، الخبرة في التطوير والواجهات وتصميم القواعد",
    });
    expect(variant.matchPct).toBeGreaterThan(0);
    expect(variant.matchPct).toBeLessThan(100);
    expect(variant.matchedKeywords).toEqual(
      expect.arrayContaining(["مهندس", "برمجيات", "خبرة", "الواجهات"]),
    );
    expect(variant.missingKeywords).toEqual(
      expect.arrayContaining(["React", "الفريق"]),
    );
  });

  it("rejects payloads below the minimum length", () => {
    // Length limits live in the route-level payload schema.
    const parsed = guestPreviewPayloadSchema.safeParse({
      jobDescription: "too short",
      resumeText: RESUME_MATCHING,
    });
    expect(parsed.success).toBe(false);
  });
});
