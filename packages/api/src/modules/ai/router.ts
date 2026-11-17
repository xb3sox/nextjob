import { openai } from "@ai-sdk/openai";
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
} from "ai";
import { Hono } from "hono";
import * as z from "zod";

import { enforceAuth, enforceUserRateLimit, validate } from "../../middleware";

import type { UIMessage } from "ai";

type UIMessagePartValue = UIMessage["parts"][number];

const MAX_CHAT_MESSAGES = 20;
const MAX_CHAT_PARTS_PER_MESSAGE = 20;
const MAX_CHAT_TEXT_LENGTH = 4000;

/**
 * Bounded chat request envelope. The full UIMessage part union (tool calls,
 * provider metadata, data parts, ...) is validated structurally by the AI SDK
 * at conversion time; this schema enforces the abuse-relevant limits only:
 * array sizes and the length of every client-controlled text payload.
 */
const chatPartSchema = z.custom<UIMessagePartValue>((value) => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const part = value as Record<string, unknown>;
  if (typeof part.type !== "string" || part.type.length === 0) {
    return false;
  }
  return !(
    typeof part.text === "string" && part.text.length > MAX_CHAT_TEXT_LENGTH
  );
});

const chatRequestSchema = z.object({
  messages: z
    .array(
      z.object({
        id: z.string().min(1).max(256),
        // No client-supplied system messages: the server owns the prompt.
        role: z.enum(["user", "assistant"]),
        parts: z.array(chatPartSchema).min(1).max(MAX_CHAT_PARTS_PER_MESSAGE),
      }),
    )
    .max(MAX_CHAT_MESSAGES),
});

export const aiRouter = new Hono().post(
  "/chat",
  enforceAuth,
  enforceUserRateLimit(),
  validate("json", chatRequestSchema),
  async (c) => {
    const { messages } = c.req.valid("json");

    const result = streamText({
      model: openai.responses("gpt-4.1-nano"),
      messages: await convertToModelMessages(messages),
    });

    const stream = toUIMessageStream({
      stream: result.stream,
      originalMessages: messages,
    });

    return createUIMessageStreamResponse({ stream });
  },
);
