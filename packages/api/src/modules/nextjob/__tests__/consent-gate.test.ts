import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getStatusCode, HttpException } from "@workspace/shared/utils";

import { nextjobRouter } from "../router";
import { resetStoreForTesting } from "../store";
import { loadConsentedWorkspaceStore } from "../workspace-context";

const USER = "user-consent-gate";

vi.mock("../../../middleware", () => ({
  enforceAuth: createMiddleware(async (c, next) => {
    c.set("user", { id: USER });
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

const chooseConsent = (app: ReturnType<typeof createTestApp>, allow: boolean) =>
  app.request("/privacy/consent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dataProcessingConsent: allow }),
  });

describe("data-processing consent gate", () => {
  beforeEach(() => {
    resetStoreForTesting();
  });

  it("refuses every workspace route until the user chooses", async () => {
    const app = createTestApp();

    // Existing routes across the workspace, including the extension's.
    for (const path of [
      "/today",
      "/career",
      "/applications",
      "/network/contacts",
      "/extension/autofill-bundle",
    ]) {
      const res = await app.request(path);
      expect({ path, status: res.status }).toEqual({ path, status: 403 });
      expect(await res.json()).toMatchObject({ code: "error.consentRequired" });
    }
  });

  it("keeps the consent choice and data rights reachable", async () => {
    const app = createTestApp();

    const consent = await app.request("/privacy/consent");
    expect(consent.status).toBe(200);
    expect(await consent.json()).toMatchObject({ hasChosen: false });
    expect((await app.request("/privacy/export")).status).toBe(200);
  });

  it("opens the workspace once processing is allowed, and closes it if declined", async () => {
    const app = createTestApp();

    expect((await chooseConsent(app, true)).status).toBe(200);
    expect((await app.request("/today")).status).toBe(200);

    expect((await chooseConsent(app, false)).status).toBe(200);
    expect((await app.request("/today")).status).toBe(403);
  });

  it("renders an empty workspace on the server until processing is allowed", async () => {
    // Outside production a fresh workspace holds sample data; without
    // consent not even that, and nothing stored is loaded.
    expect((await loadConsentedWorkspaceStore(USER)).claims).toEqual([]);

    await chooseConsent(createTestApp(), true);
    expect(
      (await loadConsentedWorkspaceStore(USER)).claims.length,
    ).toBeGreaterThan(0);
  });
});
