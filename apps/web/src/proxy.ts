import { i18nRouter } from "next-i18n-router";
import { NextRequest } from "next/server";

import { config as i18nConfig } from "@workspace/i18n";
import { getLocaleFromRequest } from "@workspace/i18n/server";

import { appConfig } from "~/config/app";
import {
  buildContentSecurityPolicy,
  contentSecurityPolicyHeaderName,
  createNonce,
  configuredServiceOrigins,
  isDynamicRoute,
  isLocalHttpRequest,
} from "~/lib/csp";

import env from "../env.config";

export const proxy = (request: NextRequest) => {
  const isDevelopment = process.env.NODE_ENV === "development";
  const headerName = contentSecurityPolicyHeaderName(
    process.env.CSP_REPORT_ONLY === "true",
  );

  // Dynamic areas get a per-request nonce. Next.js reads it from the
  // request's CSP header while rendering and applies it to its scripts, so
  // the policy goes on the request as well as on the response. Prerendered
  // pages get no nonce and stay static.
  const nonce = isDynamicRoute(request.nextUrl.pathname, i18nConfig.locales)
    ? createNonce()
    : undefined;
  const policy = buildContentSecurityPolicy({
    nonce,
    isDevelopment,
    isLocalHttp: isLocalHttpRequest(
      request.nextUrl,
      process.env.CSP_LOCAL_HTTP,
    ),
    // Hosts this deployment configured for browser-side services.
    configuredOrigins: configuredServiceOrigins({
      NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
      NEXT_PUBLIC_PLAUSIBLE_HOST: process.env.NEXT_PUBLIC_PLAUSIBLE_HOST,
      NEXT_PUBLIC_UMAMI_HOST: process.env.NEXT_PUBLIC_UMAMI_HOST,
      NEXT_PUBLIC_GROWTHBOOK_API_HOST:
        process.env.NEXT_PUBLIC_GROWTHBOOK_API_HOST,
      NEXT_PUBLIC_C15T_BACKEND_URL: process.env.NEXT_PUBLIC_C15T_BACKEND_URL,
      NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
    }),
  });

  const requestHeaders = new Headers(request.headers);
  if (nonce) {
    requestHeaders.set("x-nonce", nonce);
    requestHeaders.set("Content-Security-Policy", policy);
  }

  // i18nRouter forwards the request headers it is given.
  const response = i18nRouter(
    new NextRequest(request, { headers: requestHeaders }),
    {
      locales: i18nConfig.locales,
      defaultLocale:
        appConfig.locale || env.DEFAULT_LOCALE || i18nConfig.defaultLocale,
      localeCookie: i18nConfig.cookie,
      localeDetector: getLocaleFromRequest,
    },
  );
  response.headers.set(headerName, policy);
  return response;
};

export const config = {
  matcher: "/((?!api|static|.*\\..*|_next).*)",
  unstable_allowDynamic: ["**/node_modules/lodash*/**/*.js"],
};
