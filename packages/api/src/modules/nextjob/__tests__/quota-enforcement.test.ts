import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BillingPlan, checkPlanLimit } from "@workspace/billing";
import { HttpStatusCode } from "@workspace/shared/constants";
import { getStatusCode, HttpException } from "@workspace/shared/utils";

import { updateCandidateConsent } from "../privacy-service";
import { nextjobRouter } from "../router";
import { getUserStore, resetStoreForTesting } from "../store";

vi.mock("../../../middleware", () => ({
  enforceAuth: createMiddleware(async (c, next) => {
    c.set("user", { id: "user-quota-test" });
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
    .onError((err, c) => {
      const status = getStatusCode(err) as 422 | 500;
      if (err instanceof HttpException) {
        return c.json({ code: err.code, message: err.message }, status);
      }
      return c.json({ message: err.message }, status);
    })
    .route("/", nextjobRouter);

const seedDummyApplications = (userId: string, count: number) => {
  const store = getUserStore(userId);
  const now = new Date().toISOString();
  for (let i = 1; i <= count; i++) {
    store.applications.push({
      id: `app-quota-${i}`,
      userId,
      jobId: `quota-job-${i}`,
      tailoredDocumentId: null,
      company: `Company ${i}`,
      roleTitle: `Role ${i}`,
      sourceUrl: `https://example.com/jobs/${i}`,
      uiStatus: "Needs Approval",
      internalState: "READY_FOR_REVIEW",
      approvedPayloadHash: null,
      approvedAt: null,
      approvedByUserId: null,
      submittedAt: null,
      uncertaintyReason: null,
      followUpDueAt: null,
      interviewScheduledAt: null,
      offerDetails: null,
      notes: null,
      receipt: null,
      events: [],
      updatedAt: now,
    });
  }
};

describe("NextJob Quota Enforcement Unit Tests", () => {
  beforeEach(async () => {
    resetStoreForTesting();
    await updateCandidateConsent("user-quota-test", {
      dataProcessingConsent: true,
      aiAnalysisConsent: true,
    });
  });

  it("enforces Free plan application quota in checkPlanLimit", () => {
    const allowed = checkPlanLimit({
      id: BillingPlan.FREE,
      key: "applications",
      currentUsage: 24,
      increment: 1,
    });
    expect(allowed).toEqual({
      allowed: true,
      limit: 25,
      current: 24,
      remaining: 1,
    });

    const blocked = checkPlanLimit({
      id: BillingPlan.FREE,
      key: "applications",
      currentUsage: 25,
      increment: 1,
    });
    expect(blocked).toEqual({
      allowed: false,
      limit: 25,
      current: 25,
      remaining: 0,
    });
  });

  it("returns a specific refusal when the user has no verified facts usable for tailoring", async () => {
    const userId = "user-quota-test";
    getUserStore(userId).claims.splice(0);
    const res = await createTestApp().request("/applications/prepare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId: "job-remotive-101", language: "en" }),
    });

    expect(res.status).toBe(HttpStatusCode.UNPROCESSABLE_ENTITY);
    await expect(res.json()).resolves.toMatchObject({
      code: "error.verifiedFactsRequired",
    });
  });

  it("allows up to 25 applications, duplicates, tailoring, and submission, then blocks the 26th distinct prepare with 402", async () => {
    const userId = "user-quota-test";
    seedDummyApplications(userId, 24);
    const app = createTestApp();

    // 25th distinct application succeeds
    const prepare25Res = await app.request("/applications/prepare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId: "job-remotive-101", language: "en" }),
    });
    expect(prepare25Res.status).toBe(200);
    const prepared25 = (await prepare25Res.json()) as {
      application: { id: string };
    };
    expect(getUserStore(userId).applications).toHaveLength(25);

    // Re-preparing an already-tracked job does not trip quota at 25/25
    const duplicatePrepareRes = await app.request("/applications/prepare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId: "job-remotive-101", language: "en" }),
    });
    expect(duplicatePrepareRes.status).toBe(200);
    expect(getUserStore(userId).applications).toHaveLength(25);

    // Approving & submitting an existing prepared application is not blocked by quota
    const approveRes = await app.request("/applications/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ applicationId: prepared25.application.id }),
    });
    expect(approveRes.status).toBe(200);

    const submitRes = await app.request("/applications/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        applicationId: prepared25.application.id,
        hasConfirmationSignal: true,
        confirmationCode: "CONF-25",
      }),
    });
    expect(submitRes.status).toBe(200);

    // Tailoring previews remain unblocked at 25/25
    const tailorRes = await app.request("/tailoring/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId: "job-remotive-304", language: "en" }),
    });
    expect(tailorRes.status).toBe(200);

    // 26th distinct application prepare is blocked with 402 Payment Required
    const prepare26Res = await app.request("/applications/prepare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId: "job-remotive-304", language: "en" }),
    });
    expect(prepare26Res.status).toBe(HttpStatusCode.PAYMENT_REQUIRED);
    await expect(prepare26Res.json()).resolves.toMatchObject({
      code: "error.paymentRequired",
      remaining: 0,
    });
  });
});
