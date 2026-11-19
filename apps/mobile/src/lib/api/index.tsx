import { hc } from "hono/client";

import { config } from "@workspace/i18n";
import { Platform } from "@workspace/shared/constants";

import { authClient } from "~/lib/auth";
import { useI18nConfig } from "~/lib/providers/i18n";

import {
  fetchNoticingConsent,
  useConsentRequiredStore,
} from "./consent-required";
import { getBaseUrl } from "./utils";

import type { AppRouter } from "@workspace/api";

export const { api } = hc<AppRouter>(getBaseUrl(), {
  headers: async () => ({
    cookie: `${config.cookie}=${useI18nConfig.getState().config.locale};${(await authClient.getCookie()) ?? ""}`,
    "x-client-platform": Platform.MOBILE,
  }),
  // A consent-required refusal from any screen leads to the privacy choice.
  fetch: fetchNoticingConsent(
    (input, init) => globalThis.fetch(input, init),
    () => useConsentRequiredStore.getState().report(),
  ),
  init: {
    /* https://github.com/better-auth/better-auth/issues/2970 */
    credentials: "omit",
  },
});
