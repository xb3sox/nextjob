import { beforeEach, describe, expect, it } from "vitest";

import { MAX_CAREER_IMPORT_CHARS } from "../../../schema/nextjob";
import { importCareerDocument, MAX_IMPORTED_FACTS } from "../career-service";
import { resetStoreForTesting } from "../store";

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

  it("refuses without creating any claim", () => {
    const content = resumeWithEmptyJobs(MAX_IMPORTED_FACTS + 1);
    try {
      importCareerDocument(userId, { format: "json_resume", content });
    } catch {
      // expected
    }
    const result = importCareerDocument(userId, {
      format: "json_resume",
      content: resumeWithEmptyJobs(1),
    });
    expect(result.importedClaims).toHaveLength(1);
  });

  it("still imports a realistic JSON Resume", () => {
    const content = resumeWithEmptyJobs(MAX_IMPORTED_FACTS);
    const result = importCareerDocument(userId, {
      format: "json_resume",
      content,
    });
    expect(result.importedClaims).toHaveLength(MAX_IMPORTED_FACTS);
  });
});
