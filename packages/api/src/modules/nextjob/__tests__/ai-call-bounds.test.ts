import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { logger } from "@workspace/shared/logger";

import { AI_CALL_MAX_RETRIES } from "../../../lib/ai-call";
import {
  generateInterviewFeedback,
  generateInterviewQuestionSuggestions,
  generateOutreachDraftText,
  generateTailoredDocumentWithAi,
  importCareerDocumentWithAi,
} from "../ai-provider";
import { captureJobFromPage } from "../jobs-service";
import { updateCandidateConsent } from "../privacy-service";
import { MAX_CAPTURED_JOBS_PER_USER, resetStoreForTesting } from "../store";

import type * as Ai from "ai";

vi.mock("ai", async (importOriginal) => {
  const mod = await importOriginal<typeof import("ai")>();
  return {
    ...mod,
    generateText: vi.fn<
      (args: Record<string, unknown>) => Promise<{ text: string }>
    >(async () => ({ text: "no json in this reply" })),
  };
});

vi.mock("@workspace/shared/logger", () => ({
  logger: {
    debug: vi.fn<(...args: unknown[]) => void>(),
    info: vi.fn<(...args: unknown[]) => void>(),
    warn: vi.fn<(...args: unknown[]) => void>(),
    error: vi.fn<(...args: unknown[]) => void>(),
  },
}));

type GenerateTextOptions = Parameters<typeof Ai.generateText>[0];

const generateTextMock = async () =>
  vi.mocked((await import("ai")).generateText);

/** The options object passed to the most recent generateText call. */
const lastCallOptions = async (): Promise<GenerateTextOptions> => {
  const call = (await generateTextMock()).mock.calls.at(-1);
  expect(call).toBeDefined();
  return call![0];
};

/** Shape every bounded call must have; the ranges are checked separately. */
const BOUNDED_CALL = {
  maxOutputTokens: expect.any(Number),
  maxRetries: AI_CALL_MAX_RETRIES,
  timeout: expect.any(Number),
};

/** The ceilings any call site may use. */
const isWithinLimits = (options: GenerateTextOptions): boolean =>
  typeof options.maxOutputTokens === "number" &&
  options.maxOutputTokens > 0 &&
  options.maxOutputTokens <= 4000 &&
  typeof options.timeout === "number" &&
  options.timeout > 0 &&
  options.timeout <= 60_000;

const capturePayload = (suffix: string) => ({
  url: `https://jobs.lever.co/acmerobotics/backend-engineer-${suffix}`,
  title: `Backend Engineer ${suffix} | Lever`,
  text: `Backend Engineer ${suffix}
Acme Robotics ${suffix} is hiring a Backend Engineer to design distributed services.
Location: Berlin, Germany (Remote)
Required skills: TypeScript, Node.js, PostgreSQL`,
});

describe("LLM call bounds (M0.1)", () => {
  beforeEach(async () => {
    resetStoreForTesting();
    process.env.OPENAI_API_KEY = "mock-key";
    (await generateTextMock()).mockClear();
    vi.mocked(logger.warn).mockClear();
  });

  afterEach(() => {
    delete process.env.OPENAI_API_KEY;
  });

  it("bounds the career import extraction call", async () => {
    await updateCandidateConsent("bounds-import", {
      dataProcessingConsent: true,
      aiAnalysisConsent: true,
    });
    await importCareerDocumentWithAi("bounds-import", {
      format: "text",
      content:
        "Senior Engineer at Example Co (2020-01 to Present) - Built APIs",
    });
    const options1 = await lastCallOptions();
    expect(options1).toMatchObject(BOUNDED_CALL);
    expect(isWithinLimits(options1)).toBe(true);
  });

  it("bounds the tailored document refinement call", async () => {
    await updateCandidateConsent("bounds-tailoring", {
      dataProcessingConsent: true,
      aiAnalysisConsent: true,
    });
    await generateTailoredDocumentWithAi(
      "bounds-tailoring",
      { jobId: "job-remotive-101", language: "en", includeCoverLetter: false },
      [],
    );
    const options2 = await lastCallOptions();
    expect(options2).toMatchObject(BOUNDED_CALL);
    expect(isWithinLimits(options2)).toBe(true);
  });

  it("bounds the interview question, feedback and outreach calls", async () => {
    await generateInterviewQuestionSuggestions({
      locale: "en",
      jobTitle: "Backend Engineer",
      jobSkills: ["TypeScript"],
      claimContext: "Built APIs",
    });
    const options3 = await lastCallOptions();
    expect(options3).toMatchObject(BOUNDED_CALL);
    expect(isWithinLimits(options3)).toBe(true);

    await generateInterviewFeedback({
      locale: "en",
      question: "Tell me about a project.",
      answer: "I built an API.",
      claimContext: "Built APIs",
    });
    const options4 = await lastCallOptions();
    expect(options4).toMatchObject(BOUNDED_CALL);
    expect(isWithinLimits(options4)).toBe(true);

    await generateOutreachDraftText({
      locale: "en",
      tone: "warm",
      contactName: "Sam",
      claimHighlights: "Built APIs",
    });
    const options5 = await lastCallOptions();
    expect(options5).toMatchObject(BOUNDED_CALL);
    expect(isWithinLimits(options5)).toBe(true);
  });

  it("bounds the job capture refinement call", async () => {
    await updateCandidateConsent("bounds-capture", {
      dataProcessingConsent: true,
      aiAnalysisConsent: true,
    });
    await captureJobFromPage("bounds-capture", capturePayload("bounded"));
    const options6 = await lastCallOptions();
    expect(options6).toMatchObject(BOUNDED_CALL);
    expect(isWithinLimits(options6)).toBe(true);
  });

  it("logs AI failures without the error message, which can quote CV text", async () => {
    await updateCandidateConsent("bounds-failure", {
      dataProcessingConsent: true,
      aiAnalysisConsent: true,
    });
    const mock = await generateTextMock();
    mock.mockRejectedValueOnce(
      Object.assign(new Error("model echoed SECRET-CV-LINE"), {
        statusCode: 429,
      }),
    );

    const result = await importCareerDocumentWithAi("bounds-failure", {
      format: "text",
      content: "SECRET-CV-LINE Engineer at Example Co",
    });

    expect(result.aiAssisted).toBe(false);
    const warn = vi.mocked(logger.warn);
    expect(warn).toHaveBeenCalledTimes(1);
    // Exact payload: logging the raw error object (whose message quotes the
    // CV line) would add a key and fail this match. JSON.stringify-based
    // checks cannot catch that, since Error messages are non-enumerable.
    expect(warn).toHaveBeenCalledWith(expect.any(String), {
      userId: "bounds-failure",
      errorName: "Error",
      statusCode: 429,
    });
  });
});

describe("job capture spends no AI call it is not allowed to (M0.1)", () => {
  beforeEach(async () => {
    resetStoreForTesting();
    process.env.OPENAI_API_KEY = "mock-key";
    (await generateTextMock()).mockClear();
  });

  afterEach(() => {
    delete process.env.OPENAI_API_KEY;
  });

  it("skips the model when AI analysis consent is revoked", async () => {
    const userId = "capture-consent-revoked";
    await updateCandidateConsent(userId, { aiAnalysisConsent: false });

    const result = await captureJobFromPage(userId, capturePayload("consent"));

    expect(await generateTextMock()).not.toHaveBeenCalled();
    expect(result.isDuplicate).toBe(false);
  });

  it("refuses before the model call once the capture budget is used up", async () => {
    const userId = "capture-budget-exhausted";
    delete process.env.OPENAI_API_KEY;
    for (let i = 0; i < MAX_CAPTURED_JOBS_PER_USER; i++) {
      await captureJobFromPage(userId, capturePayload(`fill-${i}`));
    }
    process.env.OPENAI_API_KEY = "mock-key";
    const mock = await generateTextMock();
    mock.mockClear();

    await expect(
      captureJobFromPage(userId, capturePayload("over-budget")),
    ).rejects.toMatchObject({ code: "error.rateLimited" });
    expect(mock).not.toHaveBeenCalled();
  });
});
