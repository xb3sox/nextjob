import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { captureJobFromPage } from "../jobs-service";
import { canUseAiAnalysis, updateCandidateConsent } from "../privacy-service";
import {
  createFreshUserStore,
  resetStoreForTesting,
  runInWorkspaceScope,
} from "../store";

vi.mock("ai", async (importOriginal) => {
  const mod = await importOriginal<typeof import("ai")>();
  return {
    ...mod,
    generateText: vi.fn<() => Promise<never>>(async () => {
      throw new Error("model unavailable in tests");
    }),
  };
});

const { generateText } = await import("ai");

const page = (userId: string) => ({
  url: `https://jobs.lever.co/anon-test/${userId}`,
  title: "Backend Engineer | Lever",
  text: `Backend Engineer
Anonymous Test Labs is hiring a Backend Engineer for its platform team.
Location: Remote
Required skills: Go, PostgreSQL, Redis`,
});

const inScope = <T>(
  userId: string,
  isAnonymous: boolean,
  fn: () => Promise<T>,
) =>
  runInWorkspaceScope(
    { userId, store: createFreshUserStore(userId), isAnonymous },
    fn,
  );

describe("anonymous guests and AI", () => {
  beforeEach(async () => {
    resetStoreForTesting();
    await updateCandidateConsent("anon-user", {
      dataProcessingConsent: true,
      aiAnalysisConsent: true,
    });
    await updateCandidateConsent("member-user", {
      dataProcessingConsent: true,
      aiAnalysisConsent: true,
    });
    process.env.OPENAI_API_KEY = "test-key";
    vi.mocked(generateText).mockClear();
  });

  afterEach(() => {
    delete process.env.OPENAI_API_KEY;
  });

  it("never allows AI for an anonymous session, whatever the consent", async () => {
    expect(
      await inScope("anon-user", true, () => canUseAiAnalysis("anon-user")),
    ).toBe(false);
    expect(
      await inScope("member-user", false, () =>
        canUseAiAnalysis("member-user"),
      ),
    ).toBe(true);
  });

  it("captures for an anonymous guest without calling the model", async () => {
    const result = await inScope("anon-user", true, () =>
      captureJobFromPage("anon-user", page("anon-user")),
    );

    expect(result.id).toBeTruthy();
    expect(generateText).not.toHaveBeenCalled();
  });

  it("does call the model for a registered user (control)", async () => {
    await inScope("member-user", false, () =>
      captureJobFromPage("member-user", page("member-user")).catch(
        () => undefined,
      ),
    );

    expect(generateText).toHaveBeenCalled();
  });
});
