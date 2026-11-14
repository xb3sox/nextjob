import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { aiRouter } from "../router";

vi.mock("../../../middleware", () => ({
  enforceAuth: createMiddleware(async (c, next) => {
    c.set("user", { id: "user-chat-test" });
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
  beforeEach(() => {
    process.env.OPENAI_API_KEY = "test-key";
  });

  afterEach(() => {
    delete process.env.OPENAI_API_KEY;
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
});
