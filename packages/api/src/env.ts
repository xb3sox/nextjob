import { defineEnv } from "envin";
import * as z from "zod";

import { preset as auth } from "@workspace/auth/env";
import { preset as billingMobile } from "@workspace/billing-mobile/server/env";
import { preset as billingWeb } from "@workspace/billing-web/env";
import { preset as db } from "@workspace/db/env";
import { preset as email } from "@workspace/email/env";
import { preset as monitoring } from "@workspace/monitoring-web/env";
import { envConfig, NodeEnv } from "@workspace/shared/constants";
import { preset as storage } from "@workspace/storage/env";

import type { Preset } from "envin/types";

export const preset = {
  id: "api",
  server: {
    NEXTJOB_PUBLIC_JOB_BOARDS: z.string().optional(),
    OPENAI_API_KEY: z.string().optional(), // change it to your provider API key (e.g. ANTHROPIC_API_KEY if you use Anthropic)
    // Inbound ATS webhook HMAC secrets (packages/api/src/modules/nextjob/webhook-router.ts).
    // Optional: the webhook routes fail closed (401) when a secret is missing.
    GREENHOUSE_WEBHOOK_SECRET: z.string().optional(),
    LEVER_WEBHOOK_SECRET: z.string().optional(),
    ATS_WEBHOOK_SECRET: z.string().optional(),
    // Submission receipt signing (applications-service.ts). The active key;
    // retired keys go in RECEIPT_HMAC_PREVIOUS_SECRETS (comma-separated) and
    // only verify. Without it receipts are unkeyed SHA-256, labelled legacy.
    RECEIPT_HMAC_SECRET: z.string().min(32).optional(),
    RECEIPT_HMAC_PREVIOUS_SECRETS: z.string().optional(),
  },
  extends: [auth, billingWeb, billingMobile, db, email, storage, monitoring],
} as const satisfies Preset;

export const env = defineEnv({
  ...envConfig,
  ...preset,
  shared: {
    NODE_ENV: z.enum(NodeEnv).default(NodeEnv.DEVELOPMENT),
  },
  env: {
    ...process.env,
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,

    NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY,
    NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
  },
});
