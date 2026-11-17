import { RetryError } from "ai";

/**
 * Bounds applied to every LLM call the API makes. The output-token ceiling
 * caps the cost of a single call, one retry keeps a failing provider from
 * tripling the bill, and a hard total timeout stops a hung provider from
 * holding the request (or a serverless instance) open.
 */
export interface BoundedAiCallSettings {
  maxOutputTokens: number;
  maxRetries: number;
  /** Total wall-clock budget for the call in milliseconds, retries included. */
  timeout: number;
}

/** Default total budget for one non-streaming LLM call. */
export const AI_CALL_TIMEOUT_MS = 30_000;

/** Retries after the first attempt. The AI SDK default is 2. */
export const AI_CALL_MAX_RETRIES = 1;

export const boundedAiCall = (
  maxOutputTokens: number,
  timeoutMs: number = AI_CALL_TIMEOUT_MS,
): BoundedAiCallSettings => ({
  maxOutputTokens,
  maxRetries: AI_CALL_MAX_RETRIES,
  timeout: timeoutMs,
});

export interface AiFailureDescription {
  errorName: string;
  /** Class of the last attempt's error when the SDK wrapped retries. */
  causeName?: string;
  statusCode?: number;
}

const readStatusCode = (error: unknown): number | undefined =>
  error instanceof Error &&
  "statusCode" in error &&
  typeof error.statusCode === "number"
    ? error.statusCode
    : undefined;

/**
 * Log-safe description of an AI failure: the error class name and, for
 * provider errors, the HTTP status. Messages are dropped on purpose. SDK and
 * JSON parse messages can quote model output, and model output is derived
 * from CV or job text that must never reach the logs.
 *
 * Retryable failures (429, 5xx) reach callers as a `RetryError` once the
 * retries are spent; the status lives on its last attempt, so it is read
 * from there.
 */
export const describeAiFailure = (error: unknown): AiFailureDescription => {
  if (!(error instanceof Error)) {
    return { errorName: typeof error };
  }
  const cause = RetryError.isInstance(error) ? error.lastError : undefined;
  const statusCode = readStatusCode(cause ?? error);
  return {
    errorName: error.name,
    ...(cause instanceof Error && { causeName: cause.name }),
    ...(statusCode !== undefined && { statusCode }),
  };
};
