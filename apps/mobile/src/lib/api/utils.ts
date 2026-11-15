import Constants from "expo-constants";

import env from "../../../env.config";

/**
 * Resolves the API base URL.
 *
 * - In development builds with a Metro host (device/simulator connected to the
 *   dev server), requests go to the local dev machine on port 3000.
 * - In every other case, `EXPO_PUBLIC_SITE_URL` is required. Failing fast
 *   prevents a misconfigured release from silently targeting an unrelated
 *   production server.
 */
export const getBaseUrl = () => {
  const debuggerHost = Constants.expoConfig?.hostUri;
  const localhost = debuggerHost?.split(":")[0];

  if (__DEV__ && localhost) {
    return `http://${localhost}:3000`;
  }

  const siteUrl = env.EXPO_PUBLIC_SITE_URL;
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- env validation runs at import; guard keeps the failure explicit
  if (!siteUrl) {
    throw new Error(
      "EXPO_PUBLIC_SITE_URL is required when running outside local development.",
    );
  }
  return siteUrl;
};
