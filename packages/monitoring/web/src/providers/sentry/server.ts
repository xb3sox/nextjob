import * as Sentry from "@sentry/nextjs";

import { env } from "./env";

import type { MonitoringProviderServerStrategy } from "../types";

export const strategy = {
  captureException: (exception) => {
    Sentry.captureException(exception);
  },
  initialize: () => {
    const environment = env.NEXT_PUBLIC_SENTRY_ENVIRONMENT;

    Sentry.init({
      dsn: env.NEXT_PUBLIC_SENTRY_DSN,
      environment,

      // No IP address, cookies or headers: a server error would otherwise
      // carry the request's session cookie and the visitor's address.
      sendDefaultPii: false,

      // A tenth of transactions in production, all of them elsewhere.
      tracesSampleRate: environment === "production" ? 0.1 : 1.0,

      // Note: if you want to override the automatic release value, do not set a
      // `release` value here - use the environment variable `SENTRY_RELEASE`, so
      // that it will also get attached to your source maps,
    });
  },
  onRequestError: Sentry.captureRequestError,
} satisfies MonitoringProviderServerStrategy;
