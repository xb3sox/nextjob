import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { updateCandidateConsent } from "../privacy-service";
import { nextjobRouter } from "../router";
import { getUserStore, resetStoreForTesting } from "../store";

vi.mock("../../../middleware", () => ({
  enforceAuth: createMiddleware(async (c, next) => {
    c.set("user", { id: "user-extension-test" });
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
    .onError((err, c) => c.json({ message: err.message }, 500))
    .route("/", nextjobRouter);

describe("Extension autofill bundle & pause semantics", () => {
  const userId = "user-extension-test";

  beforeEach(async () => {
    resetStoreForTesting();
    await updateCandidateConsent("user-extension-test", {
      dataProcessingConsent: true,
    });
    delete process.env.OPENAI_API_KEY;
  });

  it("saves automation without replacing career preferences and keeps a zero cap separate from pause", async () => {
    const app = createTestApp();
    const previous = { ...getUserStore(userId).preferences };
    const changes = { automationMode: "auto_apply", dailyApplicationCap: 0 };
    const save = (dailyApplicationCap: number) =>
      app.request("/career/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...changes, dailyApplicationCap }),
      });
    expect((await save(0)).status).toBe(200);
    expect(getUserStore(userId).preferences).toEqual({
      ...previous,
      ...changes,
    });
    expect((await save(-1)).status).toBe(400);
    const settings = await app.request("/career/preferences");
    expect(await settings.json()).toEqual({
      ...changes,
      automationPaused: false,
    });
    const extension = await app.request("/extension/autofill-bundle");
    expect(await extension.json()).toMatchObject({
      automationMode: "auto_apply",
      automationPaused: true,
    });
  });

  it("pause toggles a real flag without rewriting the daily application cap", async () => {
    const app = createTestApp();
    const configuredCap = getUserStore(userId).preferences.dailyApplicationCap;
    expect(configuredCap).toBe(15);

    const pauseRes = await app.request("/extension/pause", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paused: true }),
    });
    expect(pauseRes.status).toBe(200);
    const pausedBody = (await pauseRes.json()) as {
      automationPaused: boolean;
      dailyApplicationCap: number;
    };
    expect(pausedBody.automationPaused).toBe(true);
    expect(pausedBody.dailyApplicationCap).toBe(15);

    const resumeRes = await app.request("/extension/pause", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paused: false }),
    });
    expect(resumeRes.status).toBe(200);
    const resumedBody = (await resumeRes.json()) as {
      automationPaused: boolean;
      dailyApplicationCap: number;
    };
    expect(resumedBody.automationPaused).toBe(false);
    // Resume restores the flag, never fabricates a new cap value.
    expect(resumedBody.dailyApplicationCap).toBe(15);
  });

  it("reports automationPaused in the autofill bundle from the pause flag", async () => {
    const app = createTestApp();

    const initialBundle = await app.request("/extension/autofill-bundle");
    expect(initialBundle.status).toBe(200);
    const initial = (await initialBundle.json()) as {
      automationPaused: boolean;
    };
    expect(initial.automationPaused).toBe(false);

    await app.request("/extension/pause", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paused: true }),
    });

    const pausedBundle = await app.request("/extension/autofill-bundle");
    const paused = (await pausedBundle.json()) as { automationPaused: boolean };
    expect(paused.automationPaused).toBe(true);
  });

  it("excludes sensitive-category approved answers from customAnswers (server-side policy enforcement)", async () => {
    const app = createTestApp();
    const store = getUserStore(userId);
    const now = new Date().toISOString();
    store.reusableAnswers.push({
      id: "ans-sensitive-disability",
      userId,
      questionCategory: "Disability Status",
      questionPattern: "Do you have a disability?",
      verifiedAnswer: "Prefer not to disclose",
      isApprovedForReuse: true,
      updatedAt: now,
    });
    store.reusableAnswers.push({
      id: "ans-sensitive-gender",
      userId,
      questionCategory: "Gender",
      questionPattern: "What is your gender?",
      verifiedAnswer: "Female",
      isApprovedForReuse: true,
      updatedAt: now,
    });

    const res = await app.request("/extension/autofill-bundle");
    expect(res.status).toBe(200);
    const bundle = (await res.json()) as {
      profile: { customAnswers: Record<string, string> };
      reusableAnswers: Array<{ id: string; isApprovedForReuse: boolean }>;
    };

    // Sensitive demographic categories must never reach customAnswers.
    expect(Object.keys(bundle.profile.customAnswers)).not.toContain(
      "disability status",
    );
    expect(Object.keys(bundle.profile.customAnswers)).not.toContain("gender");

    // Low-risk approved answers still flow through for auto-fill.
    expect(Object.keys(bundle.profile.customAnswers)).toContain(
      "work authorization",
    );
    expect(bundle.profile.customAnswers["work authorization"]).toContain(
      "authorized for remote global employment",
    );

    // Approved answers remain listed in reusableAnswers for review UIs.
    expect(
      bundle.reusableAnswers.some((a) => a.id === "ans-sensitive-disability"),
    ).toBe(true);
  });

  it("omits unapproved reusable answers from the bundle", async () => {
    const app = createTestApp();
    const store = getUserStore(userId);
    const now = new Date().toISOString();
    store.reusableAnswers.push({
      id: "ans-unapproved",
      userId,
      questionCategory: "Notice Period",
      questionPattern: "What is your notice period?",
      verifiedAnswer: "Two weeks",
      isApprovedForReuse: false,
      updatedAt: now,
    });

    const res = await app.request("/extension/autofill-bundle");
    expect(res.status).toBe(200);
    const bundle = (await res.json()) as {
      profile: { customAnswers: Record<string, string> };
      reusableAnswers: Array<{ id: string }>;
    };

    expect(bundle.reusableAnswers.some((a) => a.id === "ans-unapproved")).toBe(
      false,
    );
    expect(Object.keys(bundle.profile.customAnswers)).not.toContain(
      "notice period",
    );
  });
});
