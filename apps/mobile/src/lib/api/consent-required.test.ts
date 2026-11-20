import { describe, expect, it, vi } from "vitest";

import {
  fetchNoticingConsent,
  isConsentFresh,
  isConsentRequiredBody,
  useConsentRequiredStore,
} from "./consent-required";

const respond = (status: number, body: string) =>
  vi.fn<typeof fetch>(async () => new Response(body, { status }));

describe("noticing a consent-required refusal", () => {
  it("recognises only the server's consent code", () => {
    expect(isConsentRequiredBody({ code: "error.consentRequired" })).toBe(true);
    expect(isConsentRequiredBody({ code: "error.forbidden" })).toBe(false);
    expect(isConsentRequiredBody(null)).toBe(false);
  });

  it("flags a 403 consent refusal and passes the response on unread", async () => {
    const onConsentRequired = vi.fn<() => void>();
    const wrapped = fetchNoticingConsent(
      respond(403, JSON.stringify({ code: "error.consentRequired" })),
      onConsentRequired,
    );
    const response = await wrapped("https://api.example/x");
    expect(onConsentRequired).toHaveBeenCalledOnce();
    // The caller can still read the body.
    await expect(response.json()).resolves.toEqual({
      code: "error.consentRequired",
    });
  });

  it("ignores other refusals, other statuses and non-JSON bodies", async () => {
    const onConsentRequired = vi.fn<() => void>();
    for (const [status, body] of [
      [403, JSON.stringify({ code: "error.forbidden" })],
      [400, JSON.stringify({ code: "error.consentRequired" })],
      [403, "<html>Forbidden</html>"],
    ] as const) {
      await fetchNoticingConsent(
        respond(status, body),
        onConsentRequired,
      )("https://api.example/x");
    }
    expect(onConsentRequired).not.toHaveBeenCalled();
  });

  it("keeps the flag until the notice clears it", () => {
    const store = useConsentRequiredStore;
    store.getState().report();
    expect(store.getState().refusedAt).not.toBeNull();
    store.getState().clear();
    expect(store.getState().refusedAt).toBeNull();
  });

  it("decides only on a consent read after the refusal", () => {
    expect(isConsentFresh(1000, 999)).toBe(false);
    expect(isConsentFresh(1000, 1000)).toBe(true);
    expect(isConsentFresh(null, 5000)).toBe(false);
  });
});
