import * as Sentry from "@sentry/browser";

import { env } from "./env";

import type { MonitoringProviderStrategy } from "@workspace/monitoring";

export const strategy = {
  captureException: (exception) => {
    Sentry.captureException(exception);
  },
  identify: (user: Sentry.User | null) => {
    // Only the id reaches Sentry, whatever the caller passes.
    Sentry.setUser(user?.id ? { id: String(user.id) } : null);
  },
  initialize: () => {
    const environment = env.VITE_SENTRY_ENVIRONMENT;

    Sentry.init({
      dsn: env.VITE_SENTRY_DSN,
      environment,
      // Replay may only be enabled for the client-side
      integrations: [
        // add your desired integrations here
        // https://docs.sentry.io/platforms/javascript/configuration/integrations/
      ],

      // A tenth of transactions in production, all of them elsewhere.
      tracesSampleRate: environment === "production" ? 0.1 : 1.0,

      // No session replay: none is registered, and a replay of a career
      // workspace would record personal data.

      // No IP address, cookies or request bodies: error reports carry the
      // user id only (see identify).
      sendDefaultPii: false,

      // Note: if you want to override the automatic release value, do not set a
      // `release` value here - use the environment variable `SENTRY_RELEASE`, so
      // that it will also get attached to your source maps,
    });
  },
} satisfies MonitoringProviderStrategy;
