import { Platform } from "@workspace/shared/constants";

import { getApiBaseUrl } from "~/config/app";

const PLATFORM_HEADER = "x-client-platform";

/**
 * Fetch helper for trusted extension contexts (popup, sidepanel, options,
 * background). Content scripts must not call it directly — page-origin CORS
 * and SameSite=Lax cookies break those fetches in production, so they go
 * through the background relay (Message.API_FETCH) instead.
 */
export const extensionFetch = async (
  path: string,
  init: RequestInit = {},
): Promise<Response> => {
  const headers = new Headers(init.headers);
  headers.set(PLATFORM_HEADER, Platform.EXTENSION);
  return fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    credentials: "include",
    headers,
  });
};
