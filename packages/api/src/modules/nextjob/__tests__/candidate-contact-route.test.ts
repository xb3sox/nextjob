import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getStatusCode, HttpException } from "@workspace/shared/utils";

import { nextjobRouter } from "../router";
import { resetStoreForTesting } from "../store";

const USER = "user-contact-route";

vi.mock("../../../middleware", () => ({
  enforceAuth: createMiddleware(async (c, next) => {
    c.set("user", { id: USER, name: "Ada Lovelace", email: "ada@example.org" });
    await next();
  }),
  enforceUserRateLimit: () =>
    createMiddleware(async (_, next) => {
      await next();
    }),
  enforceGuestIpRateLimit: () =>
    createMiddleware(async (_, next) => {
      await next();
    }),
  validate: (
    target: "json" | "query",
    schema: Parameters<typeof zValidator>[1],
  ) => zValidator(target, schema),
}));

vi.mock("@workspace/billing/server", () => ({
  getCustomersWithPurchasesByReferenceId: vi.fn<() => Promise<never[]>>(
    async () => [],
  ),
}));

const createTestApp = () =>
  new Hono()
    .onError((err, c) =>
      c.json(
        { code: err instanceof HttpException ? err.code : undefined },
        getStatusCode(err) as 500,
      ),
    )
    .route("/", nextjobRouter);

const putContact = (app: ReturnType<typeof createTestApp>, body: unknown) =>
  app.request("/career/contact", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

interface BundleProfile {
  phone: string;
  linkedinUrl: string;
  githubUrl: string;
  portfolioUrl: string;
}

describe("contact details reach the extension bundle", () => {
  beforeEach(async () => {
    resetStoreForTesting();
    const app = createTestApp();
    await app.request("/privacy/consent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dataProcessingConsent: true }),
    });
  });

  it("fills the bundle with what the candidate saved, and nothing before", async () => {
    const app = createTestApp();
    const before = (await (
      await app.request("/extension/autofill-bundle")
    ).json()) as { profile: BundleProfile };
    expect(before.profile).toMatchObject({
      phone: "",
      linkedinUrl: "",
      githubUrl: "",
      portfolioUrl: "",
    });

    const saved = await putContact(app, {
      phone: "+1 415 555 0100",
      linkedinUrl: "https://www.linkedin.com/in/ada",
      githubUrl: "",
      portfolioUrl: "https://ada.example.org",
    });
    expect(saved.status).toBe(200);

    const after = (await (
      await app.request("/extension/autofill-bundle")
    ).json()) as { profile: BundleProfile };
    expect(after.profile).toMatchObject({
      phone: "+1 415 555 0100",
      linkedinUrl: "https://www.linkedin.com/in/ada",
      githubUrl: "",
      portfolioUrl: "https://ada.example.org/",
    });
  });

  it("rejects a link that is not http(s)", async () => {
    const res = await putContact(createTestApp(), {
      phone: "",
      linkedinUrl: "javascript:alert(1)",
      githubUrl: "",
      portfolioUrl: "",
    });
    expect(res.status).toBe(400);
  });
});
