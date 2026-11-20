import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  importCareerDocumentWithAi,
  MAX_AI_IMPORT_CHARS,
} from "../ai-provider";
import { updateCandidateConsent } from "../privacy-service";
import {
  computeSha256,
  createFreshUserStore,
  resetStoreForTesting,
  runInWorkspaceScope,
} from "../store";

vi.mock("ai", async (importOriginal) => {
  const mod = await importOriginal<typeof import("ai")>();
  return {
    ...mod,
    generateText: vi.fn<() => Promise<{ text: string }>>(async () => ({
      text: JSON.stringify({
        claims: [
          {
            category: "experience",
            title: "Senior Backend Engineer",
            organization: "Acme Corp",
            startDate: "2021-03",
            endDate: "Present",
            description: "Built payment APIs.",
            skills: [],
          },
        ],
      }),
    })),
  };
});

const { generateText } = await import("ai");

const USER = "ai-import-user";

const inScope = <T>(fn: () => Promise<T>) =>
  runInWorkspaceScope({ userId: USER, store: createFreshUserStore(USER) }, fn);

describe("AI career import", () => {
  beforeEach(async () => {
    resetStoreForTesting();
    await updateCandidateConsent(USER, {
      dataProcessingConsent: true,
      aiAnalysisConsent: true,
    });
    process.env.OPENAI_API_KEY = "test-key";
    vi.mocked(generateText).mockClear();
  });

  afterEach(() => {
    delete process.env.OPENAI_API_KEY;
  });

  it("records the hash of the CV the candidate supplied, not of the AI output", async () => {
    const cv =
      "Senior Backend Engineer at Acme Corp (2021-03 to Present) - Built payment APIs.";
    const result = await inScope(() =>
      importCareerDocumentWithAi(USER, { format: "text", content: cv }),
    );

    expect(result.aiAssisted).toBe(true);
    expect(vi.mocked(generateText)).toHaveBeenCalledOnce();
    expect(result.evidence.contentHash).toBe(computeSha256(cv));
  });

  it("parses a CV too long for one AI call in full instead of truncating it", async () => {
    const line =
      "Engineer at Example Co (2010-01 to 2011-01) - Maintained the billing service.\n";
    const cv = `${line.repeat(Math.ceil((MAX_AI_IMPORT_CHARS + 1) / line.length))}Staff Engineer at Final Corp (2020-01 to Present) - Leads the platform team.`;
    expect(cv.length).toBeGreaterThan(MAX_AI_IMPORT_CHARS);

    const result = await inScope(() =>
      importCareerDocumentWithAi(USER, { format: "text", content: cv }),
    );

    expect(vi.mocked(generateText)).not.toHaveBeenCalled();
    expect(result.aiAssisted).toBe(false);
    expect(result.aiSkippedReason).toBe("too_long");
    expect(result.evidence.contentHash).toBe(computeSha256(cv));
    // The last role, past the AI window, is still imported.
    expect(
      result.importedClaims.some((claim) =>
        JSON.stringify(claim).includes("Final Corp"),
      ),
    ).toBe(true);
  });
});
