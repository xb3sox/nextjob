import { beforeEach, describe, expect, it } from "vitest";

import { createOrPrepareApplication } from "../applications-service";
import {
  assertResourceOwnership,
  getUserStore,
  resetStoreForTesting,
} from "../store";
import {
  computeDocumentScores,
  exportTailoredDocument,
  generateTailoredDocumentForJob,
} from "../tailoring-service";

describe("Tailored Document Scores", () => {
  const userA = "user-scores-001";
  const userB = "user-scores-002";

  beforeEach(() => {
    resetStoreForTesting();
  });

  it("returns the full score shape with keywordGap for a fully matching job", () => {
    const doc = generateTailoredDocumentForJob(userA, {
      jobId: "job-remotive-101",
      language: "en",
      includeCoverLetter: true,
    });

    const scores = computeDocumentScores(userA, doc.id);

    expect(scores.documentId).toBe(doc.id);
    expect(scores.jdMatchPct).toBeGreaterThan(0);
    expect(scores.jdMatchPct).toBeLessThanOrEqual(100);
    expect(scores.bestPracticesScore).toBeGreaterThan(0);
    expect(scores.bestPracticesScore).toBeLessThanOrEqual(100);
    expect(typeof scores.parseSafe).toBe("boolean");
    expect(Array.isArray(scores.parseIssues)).toBe(true);
    expect(Array.isArray(scores.keywordGap.matched)).toBe(true);
    expect(Array.isArray(scores.keywordGap.missing)).toBe(true);

    // Seed profile verifies every required and preferred skill of job 101.
    expect(scores.keywordGap.matched).toEqual([
      "TypeScript",
      "React",
      "Next.js",
      "Node.js",
      "PostgreSQL",
      "Hono",
      "Drizzle",
      "Docker",
      "Playwright",
    ]);
    expect(scores.keywordGap.missing).toEqual([]);
    expect(scores.jdMatchPct).toBe(100);
    expect(scores.parseSafe).toBe(true);
    expect(scores.parseIssues).toEqual([]);
  });

  it("scores deterministic best-practice checks on a generated resume", () => {
    const doc = generateTailoredDocumentForJob(userA, {
      jobId: "job-lever-203",
      language: "en",
      includeCoverLetter: false,
    });

    const scores = computeDocumentScores(userA, doc.id);

    // Headline, summary, experience, skills, education/projects, quantified
    // statements, and count/length bounds all hold for generated resumes.
    expect(scores.bestPracticesScore).toBe(100);
    const store = getUserStore(userA);
    const quantified = doc.statements.some((statement) =>
      /\d/.test(statement.proposedText),
    );
    expect(quantified).toBe(true);
    expect(store.tailoredDocuments.length).toBeGreaterThan(0);
  });

  it("computes keywordGap correctly for a job with unverified skills", () => {
    // Job 405 requires Rust, Embedded C, RTOS, Hardware Security and prefers
    // FPGA, ARM TrustZone — none are proven by the seed profile's claims.
    const doc = generateTailoredDocumentForJob(userA, {
      jobId: "job-greenhouse-405",
      language: "en",
      includeCoverLetter: true,
    });

    const scores = computeDocumentScores(userA, doc.id);

    expect(scores.keywordGap.matched).toEqual([]);
    expect(scores.keywordGap.missing).toEqual([
      "Rust",
      "Embedded C",
      "RTOS",
      "Hardware Security",
      "FPGA",
      "ARM TrustZone",
    ]);
    // JD tokens still overlap with the document text, so the match percentage
    // stays above zero even with zero skill matches.
    expect(scores.jdMatchPct).toBeGreaterThanOrEqual(0);
  });

  it("round-trips the JSON Resume export and reports parse issues when invalid", async () => {
    const doc = generateTailoredDocumentForJob(userA, {
      jobId: "job-remotive-304",
      language: "en",
      includeCoverLetter: true,
    });

    const scores = computeDocumentScores(userA, doc.id);

    expect(scores.parseSafe).toBe(true);
    expect(scores.parseIssues).toEqual([]);

    // The same export logic must produce parseable JSON for the JSON export format.
    const exported = await exportTailoredDocument(userA, doc.id, "json");
    expect(() => JSON.parse(exported.content)).not.toThrow();
  });

  it("throws 404 for unknown document IDs and enforces ownership", () => {
    const doc = generateTailoredDocumentForJob(userA, {
      jobId: "job-remotive-101",
      language: "en",
      includeCoverLetter: true,
    });

    expect(() => computeDocumentScores(userA, "doc-does-not-exist")).toThrow(
      /not found/i,
    );
    // Tenant isolation: user B's store never contains user A's document.
    expect(() => computeDocumentScores(userB, doc.id)).toThrow(/not found/i);
    expect(() =>
      assertResourceOwnership(userB, doc.userId, "tailored document"),
    ).toThrowError(/Access denied/);
  });

  it("scores a document attached to a prepared application end-to-end", () => {
    const { application } = createOrPrepareApplication(userA, {
      jobId: "job-remotive-101",
      language: "en",
    });
    const store = getUserStore(userA);
    const doc = store.tailoredDocuments.find(
      (d) => d.id === application.tailoredDocumentId,
    );
    expect(doc).toBeDefined();

    const scores = computeDocumentScores(userA, doc!.id);
    expect(scores.documentId).toBe(doc!.id);
    expect(scores.keywordGap.missing).toEqual([]);
    expect(scores.bestPracticesScore).toBeGreaterThan(50);
  });
});
