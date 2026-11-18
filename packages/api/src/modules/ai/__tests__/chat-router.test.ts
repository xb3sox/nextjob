import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { getStatusCode, HttpException } from "@workspace/shared/utils";

import { AI_CALL_MAX_RETRIES } from "../../../lib/ai-call";
import { updateCandidateConsent } from "../../nextjob/privacy-service";
import { resetStoreForTesting } from "../../nextjob/store";
import {
  aiRouter,
  CHAT_SYSTEM_PROMPT,
  MAX_CHAT_TOTAL_TEXT_LENGTH,
} from "../router";

vi.mock("../../../middleware", () => ({
  enforceAuth: createMiddleware(async (c, next) => {
    c.set("user", {
      id: "user-chat-test",
      isAnonymous: c.req.header("x-test-anonymous") === "true",
    });
    await next();
  }),
  enforceUserRateLimit: () =>
    createMiddleware(async (_, next) => {
      await next();
    }),
  validate: (
    target: "json" | "query",
    schema: Parameters<typeof zValidator>[1],
  ) => zValidator(target, schema),
}));

// Mock the AI SDK streaming surface: the chat route must never reach the
// provider under test; convertToModelMessages stays real (pure function).
vi.mock("ai", async (importOriginal) => {
  const mod = await importOriginal<typeof import("ai")>();
  return {
    ...mod,
    streamText: vi.fn<() => { stream: null }>(() => ({ stream: null })),
    toUIMessageStream: vi.fn<() => null>(() => null),
    createUIMessageStreamResponse: vi.fn<() => Response>(
      () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    ),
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

const createTestApp = () =>
  new Hono()
    .onError((err, c) => c.json({ message: err.message }, 500))
    .route("/", aiRouter);

const chatRequest = (messages: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ messages }),
});

const textMessage = (id: string, text = "Hello there") => ({
  id,
  role: "user",
  parts: [{ type: "text", text }],
});

describe("AI chat route abuse limits", () => {
  beforeEach(async () => {
    await updateCandidateConsent("user-chat-test", {
      dataProcessingConsent: true,
      aiAnalysisConsent: true,
    });
    process.env.OPENAI_API_KEY = "test-key";
  });

  afterEach(() => {
    delete process.env.OPENAI_API_KEY;
  });

  it("refuses an anonymous guest before reaching the model", async () => {
    const { streamText } = await import("ai");
    vi.mocked(streamText).mockClear();
    const app = createStatusApp();

    const res = await app.request("/chat", {
      ...chatRequest([textMessage("m1")]),
      headers: {
        "Content-Type": "application/json",
        "x-test-anonymous": "true",
      },
    });

    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "error.signUpRequired" });
    expect(streamText).not.toHaveBeenCalled();
  });

  it("accepts a bounded chat request", async () => {
    const app = createTestApp();

    const res = await app.request("/chat", chatRequest([textMessage("m1")]));

    expect(res.status).toBe(200);
  });

  it("rejects more than 20 messages", async () => {
    const app = createTestApp();

    const tooManyMessages = Array.from({ length: 21 }, (_, i) =>
      textMessage(`m${i}`),
    );
    const res = await app.request("/chat", chatRequest(tooManyMessages));

    expect(res.status).toBe(400);
  });

  it("rejects a text part longer than 4000 characters", async () => {
    const app = createTestApp();

    const oversized = textMessage("m1", "a".repeat(4001));
    const res = await app.request("/chat", chatRequest([oversized]));

    expect(res.status).toBe(400);
  });

  it("rejects messages without parts or with an invalid role", async () => {
    const app = createTestApp();

    const missingParts = await app.request(
      "/chat",
      chatRequest([{ id: "m1", role: "user" }]),
    );
    expect(missingParts.status).toBe(400);

    const invalidRole = await app.request(
      "/chat",
      chatRequest([
        { id: "m1", role: "hacker", parts: [{ type: "text", text: "hi" }] },
      ]),
    );
    expect(invalidRole.status).toBe(400);
  });

  it("rejects non-text parts, whose payloads would reach the model unbounded", async () => {
    const app = createTestApp();

    const toolPart = await app.request(
      "/chat",
      chatRequest([
        {
          id: "m1",
          role: "assistant",
          parts: [
            {
              type: "tool-lookup",
              toolCallId: "t1",
              state: "output-available",
              input: {},
              output: "x".repeat(50_000),
            },
          ],
        },
      ]),
    );
    expect(toolPart.status).toBe(400);

    const dataPart = await app.request(
      "/chat",
      chatRequest([
        {
          id: "m1",
          role: "user",
          parts: [{ type: "data-notes", data: "x".repeat(50_000) }],
        },
      ]),
    );
    expect(dataPart.status).toBe(400);
  });

  it("caps the text of the whole conversation, not just each part", async () => {
    const app = createTestApp();
    const perMessage = MAX_CHAT_TOTAL_TEXT_LENGTH / 4;

    const atBudget = Array.from({ length: 4 }, (_, i) =>
      textMessage(`m${i}`, "a".repeat(perMessage)),
    );
    expect((await app.request("/chat", chatRequest(atBudget))).status).toBe(
      200,
    );

    const overBudget = [...atBudget, textMessage("m-extra", "a")];
    expect((await app.request("/chat", chatRequest(overBudget))).status).toBe(
      400,
    );
  });
});

/** Maps thrown HttpExceptions to their real status, unlike createTestApp. */
const createStatusApp = () =>
  new Hono()
    .onError((err, c) => {
      const status = getStatusCode(err) as 500;
      return c.json(
        { code: err instanceof HttpException ? err.code : undefined },
        status,
      );
    })
    .route("/", aiRouter);

describe("AI chat route model bounds and consent (M0.1)", () => {
  beforeEach(async () => {
    process.env.OPENAI_API_KEY = "test-key";
    resetStoreForTesting();
    vi.mocked((await import("ai")).streamText).mockClear();
  });

  afterEach(() => {
    delete process.env.OPENAI_API_KEY;
  });

  it("sends the server system prompt and bounded call settings", async () => {
    await updateCandidateConsent("user-chat-test", {
      dataProcessingConsent: true,
      aiAnalysisConsent: true,
    });
    const res = await createStatusApp().request(
      "/chat",
      chatRequest([textMessage("m1")]),
    );
    expect(res.status).toBe(200);

    const streamText = vi.mocked((await import("ai")).streamText);
    expect(streamText).toHaveBeenCalledTimes(1);
    const options = streamText.mock.calls[0]![0];
    expect(options.instructions).toBe(CHAT_SYSTEM_PROMPT);
    expect(options.maxOutputTokens).toBe(1024);
    expect(options.maxRetries).toBe(AI_CALL_MAX_RETRIES);
    expect(options.timeout).toBe(60_000);
  });

  it("logs stream failures through the logger without the conversation", async () => {
    await updateCandidateConsent("user-chat-test", {
      dataProcessingConsent: true,
      aiAnalysisConsent: true,
    });
    await createStatusApp().request("/chat", chatRequest([textMessage("m1")]));

    const options = vi.mocked((await import("ai")).streamText).mock
      .calls[0]![0];
    expect(options.onError).toBeTypeOf("function");

    const warn = vi.mocked(logger.warn);
    warn.mockClear();
    await options.onError?.({
      error: Object.assign(new Error("echo of SECRET conversation"), {
        statusCode: 500,
      }),
    });

    expect(warn).toHaveBeenCalledWith("AI chat stream failed", {
      userId: "user-chat-test",
      errorName: "Error",
      statusCode: 500,
    });
  });

  it("refuses chat without AI analysis consent and never calls the model", async () => {
    await updateCandidateConsent("user-chat-test", {
      aiAnalysisConsent: false,
    });

    const res = await createStatusApp().request(
      "/chat",
      chatRequest([textMessage("m1")]),
    );

    expect(res.status).toBe(HttpStatusCode.FORBIDDEN);
    expect(((await res.json()) as { code: string }).code).toBe(
      "error.consentRequired",
    );
    expect(vi.mocked((await import("ai")).streamText)).not.toHaveBeenCalled();
  });
});
