import { beforeEach, describe, expect, it } from "vitest";

import { MAX_CAREER_IMPORT_CHARS } from "../../../schema/nextjob";
import { importCareerDocument, MAX_IMPORTED_FACTS } from "../career-service";
import { getUserStore, resetStoreForTesting } from "../store";

const userId = "import-bounds-user";

/** A JSON Resume whose `work` array has `count` empty entries. */
const resumeWithEmptyJobs = (count: number) =>
  JSON.stringify({ work: Array.from({ length: count }, () => ({})) });

describe("career import bounds", () => {
  beforeEach(() => {
    resetStoreForTesting();
  });

  it("fits the worst case inside the character limit the schema already enforces", () => {
    // Each `{},` is three characters, so a content string at the schema limit
    // holds far more entries than any real CV: that is the case to refuse.
    expect(Math.floor(MAX_CAREER_IMPORT_CHARS / 3)).toBeGreaterThan(
      MAX_IMPORTED_FACTS,
    );
  });

  it("refuses a JSON Resume with more facts than the import limit", () => {
    const content = resumeWithEmptyJobs(MAX_IMPORTED_FACTS + 1);
    expect(content.length).toBeLessThanOrEqual(MAX_CAREER_IMPORT_CHARS);

    expect(() =>
      importCareerDocument(userId, { format: "json_resume", content }),
    ).toThrowError(expect.objectContaining({ status: 400 }));
  });

  it("refuses without creating any claim, revision or evidence", () => {
    const store = getUserStore(userId);
    const before = {
      claims: store.claims.length,
      revisions: store.revisions.length,
      evidence: store.evidence.length,
    };

    expect(() =>
      importCareerDocument(userId, {
        format: "json_resume",
        content: resumeWithEmptyJobs(MAX_IMPORTED_FACTS + 1),
      }),
    ).toThrow(/too many entries/);

    const after = getUserStore(userId);
    expect(after.claims).toHaveLength(before.claims);
    expect(after.revisions).toHaveLength(before.revisions);
    expect(after.evidence).toHaveLength(before.evidence);
  });

  it("still imports a document exactly at the limit", () => {
    const content = resumeWithEmptyJobs(MAX_IMPORTED_FACTS);
    const result = importCareerDocument(userId, {
      format: "json_resume",
      content,
    });
    expect(result.importedClaims).toHaveLength(MAX_IMPORTED_FACTS);
  });

  it("still imports a realistic, populated JSON Resume", () => {
    const resume = {
      basics: { name: "Sam Example", summary: "Backend engineer." },
      work: [
        {
          name: "Acme",
          position: "Senior Engineer",
          startDate: "2021-01",
          summary: "Built the billing service in TypeScript.",
          highlights: ["Cut p95 latency by 40%", "Led a team of five"],
        },
        {
          name: "Globex",
          position: "Engineer",
          startDate: "2018-03",
          endDate: "2020-12",
          summary: "Maintained a Postgres-backed API.",
          highlights: ["Migrated 2 TB of data"],
        },
      ],
      education: [
        {
          institution: "State University",
          area: "Computer Science",
          studyType: "BSc",
        },
      ],
      projects: [
        { name: "Open source CLI", description: "A small developer tool." },
      ],
      skills: [{ name: "TypeScript" }, { name: "PostgreSQL" }],
    };

    const result = importCareerDocument(userId, {
      format: "json_resume",
      content: JSON.stringify(resume),
    });

    expect(result.importedClaims.length).toBeGreaterThanOrEqual(4);
    expect(result.importedClaims.length).toBeLessThanOrEqual(
      MAX_IMPORTED_FACTS,
    );
  });
});
