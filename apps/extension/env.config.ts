import { defineEnv } from "envin";
import * as z from "zod";

import { preset as analytics } from "@workspace/analytics-extension/env";
import { envConfig } from "@workspace/shared/constants";
import { ThemeColor, ThemeMode } from "@workspace/ui";

const isWxtPrepare =
  typeof process !== "undefined" &&
  process.argv.includes("prepare") &&
  process.argv.some((arg) => /(?:^|[\\/])wxt(?:\.[cm]?js)?$/i.test(arg));

export default defineEnv({
  ...envConfig,
  extends: [analytics],
  clientPrefix: "VITE_",
  client: {
    // dev defaults so postinstall/wxt prepare works without env files; production builds
    // enforce real values at runtime in src/config/app.ts (PROD throw)
    VITE_PRODUCT_NAME: z.string().default("NextJob"),
    VITE_SITE_URL: z.url().default("http://localhost:3000"),
    VITE_PUBLIC_API_URL: z.url().optional(),
    VITE_DEFAULT_LOCALE: z.string().optional().default("en"),
    VITE_THEME_MODE: z.enum(ThemeMode).optional().default(ThemeMode.SYSTEM),
    VITE_THEME_COLOR: z.enum(ThemeColor).optional().default(ThemeColor.EMERALD),
  },
  env: {
    ...import.meta.env,
    VITE_PRODUCT_NAME: import.meta.env.VITE_PRODUCT_NAME,
    VITE_SITE_URL: import.meta.env.VITE_SITE_URL,
    VITE_PUBLIC_API_URL: import.meta.env.VITE_PUBLIC_API_URL || undefined,
    VITE_DEFAULT_LOCALE: import.meta.env.VITE_DEFAULT_LOCALE,
    VITE_THEME_MODE: import.meta.env.VITE_THEME_MODE,
    VITE_THEME_COLOR: import.meta.env.VITE_THEME_COLOR,

    VITE_POSTHOG_KEY: import.meta.env.VITE_POSTHOG_KEY,
    VITE_POSTHOG_HOST: import.meta.env.VITE_POSTHOG_HOST,
    VITE_GOOGLE_ANALYTICS_MEASUREMENT_ID: import.meta.env
      .VITE_GOOGLE_ANALYTICS_MEASUREMENT_ID,
    VITE_GOOGLE_ANALYTICS_SECRET: import.meta.env.VITE_GOOGLE_ANALYTICS_SECRET,

    VITE_SENTRY_DSN: import.meta.env.VITE_SENTRY_DSN,
    VITE_SENTRY_ENVIRONMENT: import.meta.env.VITE_SENTRY_ENVIRONMENT,
  },
  skip:
    isWxtPrepare ||
    (!!(
      import.meta.env.SKIP_ENV_VALIDATION || process.env.SKIP_ENV_VALIDATION
    ) &&
      ["1", "true"].includes(
        import.meta.env.SKIP_ENV_VALIDATION ||
          process.env.SKIP_ENV_VALIDATION ||
          "",
      )) ||
    ["postinstall", "lint"].includes(
      // jiti/vite's import.meta.env mock may be empty string; fall back with ||
      import.meta.env.npm_lifecycle_event ||
        process.env.npm_lifecycle_event ||
        "",
    ),
});
