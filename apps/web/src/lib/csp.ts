/**
 * Content-Security-Policy for the web app (#327, debt D-04).
 *
 * Two policies, both enforced:
 * - **Nonce** for the dynamic areas (dashboard, admin, auth). A fresh nonce
 *   per request; with `'strict-dynamic'`, scripts run only if they carry it
 *   or were loaded by a script that did. Next.js applies the nonce to its
 *   own scripts during server rendering (see the bundled Next.js CSP guide).
 * - **Static** for everything else (marketing, legal, blog). These pages are
 *   prerendered, so no per-request nonce can be injected; Next.js's inline
 *   bootstrap scripts then need `'unsafe-inline'`. Subresource integrity
 *   would avoid that but is experimental in Next.js 16.4.
 *
 * Styles allow `'unsafe-inline'` in both: components set inline `style`
 * attributes, which nonces cannot cover.
 */

/** Third-party origins the configured providers load from or call. */
const ANALYTICS_ORIGINS = [
  "https://*.google-analytics.com",
  "https://*.googletagmanager.com",
  "https://*.posthog.com",
  "https://*.mixpanel.com",
  "https://*.openpanel.dev",
  // Vemetric: script from cdn., events to hub.
  "https://*.vemetric.com",
] as const;

/** GrowthBook's API host when NEXT_PUBLIC_GROWTHBOOK_API_HOST is unset. */
const DEFAULT_GROWTHBOOK_API_HOST = "https://cdn.growthbook.io";

/**
 * The public environment values that point browser-side providers at a
 * host this deployment chooses. Every provider in packages/analytics/web,
 * packages/monitoring/web and packages/flags/web that takes a host is
 * listed; providers with fixed hosts are in ANALYTICS_ORIGINS.
 */
export interface ServiceHostEnvironment {
  NEXT_PUBLIC_POSTHOG_HOST?: string;
  NEXT_PUBLIC_PLAUSIBLE_HOST?: string;
  NEXT_PUBLIC_UMAMI_HOST?: string;
  NEXT_PUBLIC_GROWTHBOOK_API_HOST?: string;
  NEXT_PUBLIC_C15T_BACKEND_URL?: string;
  NEXT_PUBLIC_SENTRY_DSN?: string;
}

/**
 * Origins to allow for the configured services. Analytics hosts that serve
 * a script (PostHog, Plausible, Umami) go in both lists; API-only services
 * (GrowthBook, c15t, Sentry) only in connect.
 */
export const configuredServiceOrigins = (
  environment: ServiceHostEnvironment,
): { connect: string[]; script: string[] } => {
  const script = originsFromUrls([
    environment.NEXT_PUBLIC_POSTHOG_HOST,
    environment.NEXT_PUBLIC_PLAUSIBLE_HOST,
    environment.NEXT_PUBLIC_UMAMI_HOST,
  ]);
  const apiOnly = originsFromUrls([
    environment.NEXT_PUBLIC_GROWTHBOOK_API_HOST || DEFAULT_GROWTHBOOK_API_HOST,
    environment.NEXT_PUBLIC_C15T_BACKEND_URL,
    environment.NEXT_PUBLIC_SENTRY_DSN,
  ]);
  return { connect: [...new Set([...script, ...apiOnly])], script };
};

/** Google One Tap sign-in: its script, iframe, styles and token calls. */
const GOOGLE_SIGN_IN_ORIGIN = "https://accounts.google.com";

/** Route groups rendered per request, which can carry a nonce. */
const DYNAMIC_ROUTE_GROUPS = ["dashboard", "admin", "auth"] as const;

export interface ContentSecurityPolicyOptions {
  /** Present for the dynamic areas; absent for prerendered pages. */
  nonce?: string;
  isDevelopment: boolean;
  /**
   * A local production build served over plain http (the e2e suite), opted
   * in with `CSP_LOCAL_HTTP=true` and reached on a loopback host. Browsers
   * would otherwise upgrade redirects and requests to an https port that
   * does not exist. Off by default: a deployment behind a proxy that
   * forwards to a loopback listener keeps the directive.
   */
  isLocalHttp?: boolean;
  /**
   * Origins of services this deployment configured (a self-hosted PostHog,
   * a hosted c15t backend, Sentry). The browser calls them; PostHog also
   * serves scripts. See `originsFromUrls`.
   */
  configuredOrigins?: {
    connect?: readonly string[];
    script?: readonly string[];
  };
}

/**
 * The origins of the given URLs: http(s) only, malformed or empty values
 * dropped, duplicates removed. Sentry DSNs carry credentials before the
 * host; only the origin is kept.
 */
export const originsFromUrls = (
  values: readonly (string | undefined)[],
): string[] => {
  const origins = new Set<string>();
  for (const value of values) {
    if (!value) continue;
    try {
      const url = new URL(value);
      if (url.protocol === "https:" || url.protocol === "http:") {
        origins.add(url.origin);
      }
    } catch {
      // Not a URL: contributes nothing.
    }
  }
  return [...origins];
};

export const buildContentSecurityPolicy = ({
  nonce,
  isDevelopment,
  isLocalHttp = false,
  configuredOrigins = {},
}: ContentSecurityPolicyOptions): string => {
  const configuredConnect = configuredOrigins.connect ?? [];
  const configuredScript = configuredOrigins.script ?? [];
  const scriptSources = nonce
    ? // Host sources are ignored where 'strict-dynamic' is understood and
      // only serve as a fallback for older browsers.
      ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'"]
    : ["'self'", "'unsafe-inline'"];
  if (isDevelopment) {
    // React uses eval for debugging information in development only.
    scriptSources.push("'unsafe-eval'");
  }

  const connectSources = [
    "'self'",
    ...ANALYTICS_ORIGINS,
    GOOGLE_SIGN_IN_ORIGIN,
    ...configuredConnect,
  ];
  if (isDevelopment) {
    // Hot reloading.
    connectSources.push("ws://localhost:*");
  }

  const directives = [
    "default-src 'self'",
    `script-src ${[...scriptSources, ...ANALYTICS_ORIGINS, GOOGLE_SIGN_IN_ORIGIN, ...configuredScript].join(" ")}`,
    `style-src 'self' 'unsafe-inline' ${GOOGLE_SIGN_IN_ORIGIN}`,
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src ${connectSources.join(" ")}`,
    `frame-src ${GOOGLE_SIGN_IN_ORIGIN}`,
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ];
  if (!isDevelopment && !isLocalHttp) {
    directives.push("upgrade-insecure-requests");
  }
  return directives.join("; ");
};

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Whether a request to `url` comes to an opted-in local http build:
 * `CSP_LOCAL_HTTP` is `"true"` and the URL is plain http on a loopback host
 * (Next.js reports `localhost`).
 */
export const isLocalHttpRequest = (
  url: URL,
  optIn: string | undefined,
): boolean =>
  optIn === "true" &&
  url.protocol === "http:" &&
  LOOPBACK_HOSTS.has(url.hostname);

/**
 * Whether `pathname` belongs to a dynamic area, with or without a leading
 * locale segment (`/dashboard`, `/ar/dashboard/jobs`).
 */
export const isDynamicRoute = (
  pathname: string,
  locales: readonly string[],
): boolean => {
  const segments = pathname.split("/").filter((segment) => segment.length > 0);
  const first = locales.includes(segments[0] ?? "") ? segments[1] : segments[0];
  return DYNAMIC_ROUTE_GROUPS.some((group) => group === first);
};

/** A nonce from a cryptographically secure source, base64-encoded. */
export const createNonce = (): string => {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
};

/**
 * The header carrying the policy. `CSP_REPORT_ONLY=true` switches to
 * report-only: the fallback for one release if enforcement breaks a page.
 */
export const contentSecurityPolicyHeaderName = (reportOnly: boolean): string =>
  reportOnly
    ? "Content-Security-Policy-Report-Only"
    : "Content-Security-Policy";
