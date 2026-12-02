import { Hono } from "hono";

import { atsProviderSchema } from "../../schema/nextjob";
import {
  processAtsWebhookEventDurably,
  verifyAtsWebhookSignature,
  verifyHmacSha256,
  type AtsProvider,
} from "./webhook-service";

import type { Context } from "hono";

const resolveWebhookSecret = (provider: AtsProvider): string | undefined => {
  if (provider === "greenhouse") {
    return (
      process.env.GREENHOUSE_WEBHOOK_SECRET || process.env.ATS_WEBHOOK_SECRET
    );
  }
  return process.env.LEVER_WEBHOOK_SECRET || process.env.ATS_WEBHOOK_SECRET;
};

const handleAtsWebhookRequest = async (c: Context, provider: AtsProvider) => {
  const rawBody = await c.req.text();
  if (!rawBody || rawBody.trim().length === 0) {
    return c.json(
      {
        error: "Bad Request",
        message: "Empty or missing request body",
      },
      400,
    );
  }

  let parsedBody: Record<string, unknown> | null = null;
  try {
    parsedBody = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return c.json(
      {
        error: "Bad Request",
        message: "Invalid JSON payload",
      },
      400,
    );
  }

  const signatureHeader =
    c.req.header("signature") ||
    c.req.header("x-greenhouse-signature") ||
    c.req.header("x-lever-signature") ||
    c.req.header("x-signature");

  const secret = resolveWebhookSecret(provider);
  if (!secret) {
    // Generic message: whether a provider secret is configured is internal
    // state and must not be disclosed to anonymous callers.
    return c.json(
      {
        error: "Unauthorized",
        message: "Invalid webhook signature",
      },
      401,
    );
  }

  const verification = verifyAtsWebhookSignature({
    provider,
    rawBody,
    signatureHeader,
    secret,
    parsedBody,
  });

  if (!verification.valid) {
    return c.json(
      {
        error: "Unauthorized",
        message: verification.error || "Invalid webhook signature",
      },
      401,
    );
  }

  // Applies the event to the persisted workspace that owns the matching
  // application (see processAtsWebhookEventDurably).
  const bodyAuthenticated =
    provider === "greenhouse" ||
    Boolean(
      signatureHeader && verifyHmacSha256(rawBody, signatureHeader, secret),
    );
  const result = await processAtsWebhookEventDurably(
    provider,
    parsedBody,
    bodyAuthenticated,
  );
  return c.json(
    {
      success: true,
      provider,
      eventType: result.eventType,
      handled: result.handled,
      timestamp: new Date().toISOString(),
    },
    200,
  );
};

export const atsWebhookRouter = new Hono()
  .post("/greenhouse", async (c) => {
    return handleAtsWebhookRequest(c, "greenhouse");
  })
  .post("/lever", async (c) => {
    return handleAtsWebhookRequest(c, "lever");
  })
  .post("/:provider", async (c) => {
    const rawProvider = c.req.param("provider");
    const parsedProvider = atsProviderSchema.safeParse(
      rawProvider.toLowerCase(),
    );
    if (!parsedProvider.success) {
      return c.json(
        {
          error: "Bad Request",
          message: `Unsupported ATS provider: ${rawProvider}`,
        },
        400,
      );
    }
    return handleAtsWebhookRequest(c, parsedProvider.data);
  });
