import { ThemeFont, ThemeRadius } from "@workspace/ui";

import env from "../../env.config";
import { version } from "../../package.json";

const resolveApiBaseUrl = (): string => {
  const configured =
    import.meta.env.VITE_PUBLIC_API_URL ||
    env.VITE_PUBLIC_API_URL ||
    env.VITE_SITE_URL;
  if (configured) {
    return configured;
  }
  // Production builds must fail fast instead of silently pointing API calls
  // at localhost; development keeps the localhost fallback for convenience.
  // PROD is a Vite built-in flag derived from the build command, not an
  // environment variable, so the turbo env-var rule does not apply.
  // eslint-disable-next-line turbo/no-undeclared-env-vars
  if (import.meta.env.PROD) {
    throw new Error(
      "VITE_PUBLIC_API_URL (or VITE_SITE_URL) must be set for production extension builds",
    );
  }
  return "http://localhost:3000";
};

// Resolved once at module load so a misconfigured production build fails
// immediately on import instead of on the first API call.
const apiBaseUrl = resolveApiBaseUrl();

export const getApiBaseUrl = (): string => {
  return apiBaseUrl;
};

export const appConfig = {
  name: env.VITE_PRODUCT_NAME,
  url: env.VITE_SITE_URL,
  apiUrl: apiBaseUrl,
  locale: env.VITE_DEFAULT_LOCALE,
  version,
  theme: {
    mode: env.VITE_THEME_MODE,
    color: env.VITE_THEME_COLOR,
    radius: ThemeRadius.MEDIUM,
    font: ThemeFont.SANS,
  },
} as const;
