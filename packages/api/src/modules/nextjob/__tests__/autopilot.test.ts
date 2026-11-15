import { beforeEach, describe, expect, it, vi } from "vitest";

import { createOrPrepareApplication } from "../applications-service";
import { runAutopilotTick } from "../autopilot-service";
import { updateCandidateConsent } from "../privacy-service";
import {
  getGlobalJobCatalog,
  getUserStore,
  resetStoreForTesting,
} from "../store";

vi.mock("@workspace/billing/server", () => ({
  getCustomersWithPurchasesByReferenceId: vi.fn<() => Promise<never[]>>(
    async () => [],
  ),
}));

const seedDummyApplications = (userId: string, count: number) => {
  const store = getUserStore(userId);
  // Backdate creation so seeded applications do not count toward today's cap.
  const twoDaysAgo = new Date(
    Date.now() - 2 * 24 * 60 * 60 * 1000,
  ).toISOString();
  for (let i = 1; i <= count; i++) {
    store.applications.push({
      id: `app-autopilot-seed-${i}`,
      userId,
      jobId: `autopilot-seed-job-${i}`,
      tailoredDocumentId: null,
      company: `Seed Company ${i}`,
      roleTitle: `Seed Role ${i}`,
      sourceUrl: `https://example.com/seed-jobs/${i}`,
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
      updatedAt: twoDaysAgo,
    });
  }
};

describe("Autopilot Prepare Engine", () => {
  const userId = "user-autopilot-001";

  beforeEach(async () => {
    resetStoreForTesting();
    delete process.env.OPENAI_API_KEY;
    // Bounded autopilot mode requires explicit auto-apply consent.
    await updateCandidateConsent(userId, { autoApplyConsent: true });
  });

  it("no-ops in assist mode (review_first) without preparing anything", async () => {
    const store = getUserStore(userId);
    expect(store.preferences.automationMode).toBe("review_first");

    const result = await runAutopilotTick(userId);

    expect(result.mode).toBe("review_first");
    expect(result.prepared).toBe(0);
    expect(result.preparedJobIds).toEqual([]);
    expect(result.skipped).toBe(0);
    expect(result.skippedReason).toBe("assist_mode");
    expect(getUserStore(userId).applications).toHaveLength(0);
  });

  it("prepares eligible jobs up to the daily cap in bounded autopilot mode", async () => {
    const store = getUserStore(userId);
    store.preferences.automationMode = "auto_apply";
    store.preferences.dailyApplicationCap = 2;

    const result = await runAutopilotTick(userId);

    expect(result.mode).toBe("auto_apply");
    expect(result.prepared).toBe(2);
    expect(result.preparedJobIds).toHaveLength(2);
    // A third eligible candidate was skipped because the cap was reached.
    expect(result.skipped).toBeGreaterThanOrEqual(1);
    expect(result.skippedReason).toBe("daily_cap_reached");

    const applications = getUserStore(userId).applications;
    expect(applications).toHaveLength(2);
    // HARD INVARIANT: prepared applications always wait for human approval.
    for (const application of applications) {
      expect(application.uiStatus).toBe("Needs Approval");
      expect(application.internalState).toBe("READY_FOR_REVIEW");
      expect(application.approvedPayloadHash).toBeNull();
    }
    // Highest-ranked eligible jobs are selected first (101 scores highest,
    // then 304, then 203 with the seed profile).
    expect(result.preparedJobIds).toContain("job-remotive-101");
    expect(result.preparedJobIds).toContain("job-remotive-304");
    expect(result.preparedJobIds).not.toContain("job-lever-203");
  });

  it("respects excluded companies and excluded keywords preferences", async () => {
    const store = getUserStore(userId);
    store.preferences.automationMode = "auto_apply";
    store.preferences.excludedCompanies = ["NovaPay"];
    store.preferences.excludedKeywords = ["WCAG"];

    const result = await runAutopilotTick(userId);

    expect(result.mode).toBe("auto_apply");
    expect(result.preparedJobIds).not.toContain("job-lever-203");
    expect(result.preparedJobIds).not.toContain("job-remotive-304");
    expect(result.preparedJobIds).toContain("job-remotive-101");
  });

  it("stops with quota_exhausted when the billing plan limit is reached", async () => {
    const store = getUserStore(userId);
    store.preferences.automationMode = "auto_apply";
    seedDummyApplications(userId, 25);

    const result = await runAutopilotTick(userId);

    expect(result.prepared).toBe(0);
    expect(result.preparedJobIds).toEqual([]);
    expect(result.skippedReason).toBe("quota_exhausted");
    expect(result.quotaRemaining).toBe(0);
    expect(getUserStore(userId).applications).toHaveLength(25);
  });

  it("does not re-prepare jobs that already have an application", async () => {
    const store = getUserStore(userId);
    store.preferences.automationMode = "auto_apply";
    createOrPrepareApplication(userId, {
      jobId: "job-remotive-101",
      language: "en",
    });
    const applicationsBefore = getUserStore(userId).applications.length;

    const result = await runAutopilotTick(userId);

    expect(result.preparedJobIds).not.toContain("job-remotive-101");
    const applicationsAfter = getUserStore(userId).applications;
    expect(
      applicationsAfter.filter((app) => app.jobId === "job-remotive-101"),
    ).toHaveLength(1);
    expect(applicationsAfter.length).toBeGreaterThan(applicationsBefore);
  });

  it("counts applications created today toward the daily cap", async () => {
    const store = getUserStore(userId);
    store.preferences.automationMode = "auto_apply";
    store.preferences.dailyApplicationCap = 2;
    createOrPrepareApplication(userId, {
      jobId: "job-remotive-101",
      language: "en",
    });

    const result = await runAutopilotTick(userId);

    expect(result.prepared).toBe(1);
    expect(result.skippedReason).toBe("daily_cap_reached");
    expect(getUserStore(userId).applications).toHaveLength(2);
  });

  it("reports quotaRemaining from the billing plan limit", async () => {
    const store = getUserStore(userId);
    store.preferences.automationMode = "auto_apply";
    store.preferences.dailyApplicationCap = 1;

    const result = await runAutopilotTick(userId);

    expect(result.prepared).toBe(1);
    // Free plan allows 25 applications; one is now used.
    expect(result.quotaRemaining).toBe(24);
  });

  it("never prepares applications for ineligible or expired jobs", async () => {
    const store = getUserStore(userId);
    store.preferences.automationMode = "auto_apply";

    const result = await runAutopilotTick(userId);

    const expiredJobIds = new Set(
      getGlobalJobCatalog()
        .filter((job) => job.status === "expired")
        .map((job) => job.id),
    );
    expect(result.preparedJobIds).not.toContain("job-remotive-506");
    expect(result.preparedJobIds.some((id) => expiredJobIds.has(id))).toBe(
      false,
    );
  });

  it("skips bounded autopilot with auto_apply_consent_required when auto-apply consent has not been granted", async () => {
    const store = getUserStore(userId);
    store.preferences.automationMode = "auto_apply";
    await updateCandidateConsent(userId, { autoApplyConsent: false });

    const result = await runAutopilotTick(userId);

    expect(result.mode).toBe("auto_apply");
    expect(result.prepared).toBe(0);
    expect(result.preparedJobIds).toEqual([]);
    expect(result.skippedReason).toBe("auto_apply_consent_required");
    expect(getUserStore(userId).applications).toHaveLength(0);
  });

  it("skips bounded autopilot with automation_paused when the extension pause flag is set", async () => {
    const store = getUserStore(userId);
    store.preferences.automationMode = "auto_apply";
    store.automationPaused = true;

    const result = await runAutopilotTick(userId);

    expect(result.prepared).toBe(0);
    expect(result.preparedJobIds).toEqual([]);
    expect(result.skippedReason).toBe("automation_paused");
    // Pause must not rewrite the configured daily cap.
    expect(getUserStore(userId).preferences.dailyApplicationCap).toBe(15);
  });
});
