import { describe, expect, it } from "vitest";

import {
  ConsentRequiredError,
  throwIfConsentRequired,
} from "../api/consent-required";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("throwIfConsentRequired", () => {
  it("throws ConsentRequiredError for the server's consent refusal", async () => {
    await expect(
      throwIfConsentRequired(json(403, { code: "error.consentRequired" })),
    ).rejects.toBeInstanceOf(ConsentRequiredError);
  });

  it("leaves the body readable for the caller", async () => {
    const response = json(200, { ok: true });
    await throwIfConsentRequired(response);
    await expect(response.json()).resolves.toEqual({ ok: true });
  });

  it("leaves the body of a non-consent 403 readable", async () => {
    const response = json(403, { code: "error.forbidden" });
    await throwIfConsentRequired(response);
    await expect(response.json()).resolves.toEqual({
      code: "error.forbidden",
    });
  });

  it("ignores other 403s", async () => {
    await expect(
      throwIfConsentRequired(json(403, { code: "error.forbidden" })),
    ).resolves.toBeUndefined();
  });

  it("ignores a 403 whose body is not JSON", async () => {
    await expect(
      throwIfConsentRequired(new Response("nope", { status: 403 })),
    ).resolves.toBeUndefined();
  });

  it("ignores other statuses even with the same code", async () => {
    await expect(
      throwIfConsentRequired(json(500, { code: "error.consentRequired" })),
    ).resolves.toBeUndefined();
  });
});
