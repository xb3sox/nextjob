import { extensionFetch } from "~/lib/api/fetch";
import { Message, onMessage } from "~/lib/messaging";

import { isRelayablePath } from "./relay-path";

import type { ApiFetchRequest, ApiFetchResponse } from "~/lib/messaging";

// Relay handler for content-script API calls. The background service worker
// fetches with host_permissions, so requests are CORS-exempt and receive
// first-party cookie treatment — unlike direct fetches from the page origin.
// Only NextJob endpoints are relayed (see isRelayablePath).

const relayApiFetch = async (
  request: ApiFetchRequest,
): Promise<ApiFetchResponse> => {
  if (!isRelayablePath(request.path)) {
    return { ok: false, status: 0, data: null };
  }
  try {
    const response = await extensionFetch(request.path, {
      method: request.method ?? "GET",
      ...(request.body === undefined
        ? {}
        : {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(request.body),
          }),
    });
    let data: unknown = null;
    try {
      data = await response.json();
    } catch {
      // Non-JSON body (e.g. empty response) — surface status only
    }
    return { ok: response.ok, status: response.status, data };
  } catch {
    // Network failure inside the worker — normalized as status 0
    return { ok: false, status: 0, data: null };
  }
};

onMessage(Message.API_FETCH, ({ data }) => relayApiFetch(data));
