import { APICallError, RetryError } from "ai";
import { describe, expect, it } from "vitest";

import {
  AI_CALL_MAX_RETRIES,
  AI_CALL_TIMEOUT_MS,
  boundedAiCall,
  describeAiFailure,
} from "../ai-call";

describe("boundedAiCall", () => {
  it("caps output tokens, retries and total time", () => {
    expect(boundedAiCall(800)).toEqual({
      maxOutputTokens: 800,
      maxRetries: AI_CALL_MAX_RETRIES,
      timeout: AI_CALL_TIMEOUT_MS,
    });
    expect(boundedAiCall(400, 20_000).timeout).toBe(20_000);
  });
});

describe("describeAiFailure", () => {
  it("keeps the class name and drops the message", () => {
    expect(describeAiFailure(new Error("quotes SECRET CV text"))).toEqual({
      errorName: "Error",
    });
  });

  it("describes a non-Error throw by its type only", () => {
    expect(describeAiFailure("SECRET CV text")).toEqual({
      errorName: "string",
    });
  });

  it("reads the HTTP status from the last attempt of a RetryError", () => {
    const lastAttempt = new APICallError({
      message: "Rate limited while reading SECRET CV text",
      url: "https://api.example.test/v1/responses",
      requestBodyValues: { prompt: "SECRET CV text" },
      statusCode: 429,
      isRetryable: true,
    });
    const error = new RetryError({
      message: "Failed after 2 attempts. Last error: SECRET CV text",
      reason: "maxRetriesExceeded",
      errors: [lastAttempt, lastAttempt],
    });

    const described = describeAiFailure(error);

    expect(described).toEqual({
      errorName: "AI_RetryError",
      causeName: "AI_APICallError",
      statusCode: 429,
    });
    expect(JSON.stringify(described)).not.toContain("SECRET");
  });
});
