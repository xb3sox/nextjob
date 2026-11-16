import { beforeEach, describe, expect, it } from "vitest";

import {
  GHOST_WINDOW_DAYS,
  getApplicationAnalytics,
} from "../applications-service";
import {
  approveApplicationForSubmission,
  createOrPrepareApplication,
  recordApplicationSubmission,
  transitionApplicationStatus,
} from "../applications-service";
import { getUserStore, resetStoreForTesting } from "../store";

const DAY_MS = 86_400_000;

const daysAgoIso = (days: number): string =>
  new Date(Date.now() - days * DAY_MS).toISOString();

/** Backdate every persisted timestamp of an application's submission. */
const backdateSubmission = (
  userId: string,
  applicationId: string,
  submittedDaysAgo: number,
): void => {
  const store = getUserStore(userId);
  const app = store.applications.find((a) => a.id === applicationId);
  if (!app) throw new Error("test application missing");
  const submittedAt = daysAgoIso(submittedDaysAgo);
  app.submittedAt = submittedAt;
  if (app.receipt) {
    // Receipts are frozen and hash-bound; analytics reads app.submittedAt,
    // so replace the receipt copy without touching the hashed original.
    app.receipt = { ...app.receipt, submittedAt };
  }
  app.events = app.events.map((event) =>
    ["SUBMITTED_VERIFIED", "SUBMITTED_UNVERIFIED"].includes(event.toState)
      ? { ...event, createdAt: submittedAt }
      : event,
  );
};

describe("Application pipeline analytics", () => {
  const userA = "user-alice-001";
  const userB = "user-bob-002";

  beforeEach(() => {
    resetStoreForTesting();
  });

  it("empty pipeline reports zeros without a fabricated average", () => {
    const analytics = getApplicationAnalytics(userA);

    expect(analytics.funnel.map((s) => s.count)).toEqual([0, 0, 0, 0, 0]);
    expect(analytics.totalSubmitted).toBe(0);
    expect(analytics.avgResponseDays).toBeNull();
    expect(analytics.ghostCount).toBe(0);
    expect(analytics.ghostRatePct).toBe(0);
  });

  it("counts funnel stages cumulatively and averages response time from submission to first response", () => {
    const first = createOrPrepareApplication(userA, {
      jobId: "job-remotive-101",
      language: "en",
    }).application;
    approveApplicationForSubmission(userA, {
      applicationId: first.id,
    });
    recordApplicationSubmission(userA, {
      applicationId: first.id,
      hasConfirmationSignal: true,
      confirmationCode: "RC-001",
    });
    backdateSubmission(userA, first.id, 20);

    const interviewed = transitionApplicationStatus(userA, {
      applicationId: first.id,
      targetUiStatus: "Interview",
      reason: "Recruiter scheduled a call.",
    });
    expect(interviewed.uiStatus).toBe("Interview");
    // Deterministic 7-day response: backdate the response event.
    const store = getUserStore(userA);
    const firstApp = store.applications.find((a) => a.id === first.id)!;
    firstApp.events = firstApp.events.map((event) =>
      event.toState === "INTERVIEW"
        ? { ...event, createdAt: daysAgoIso(13) }
        : event,
    );

    const analytics = getApplicationAnalytics(userA);

    expect(analytics.funnel).toEqual([
      { id: "captured", count: 1 },
      { id: "prepared", count: 1 },
      { id: "submitted", count: 1 },
      { id: "interview", count: 1 },
      { id: "offer", count: 0 },
    ]);
    expect(analytics.totalSubmitted).toBe(1);
    expect(analytics.responseCount).toBe(1);
    expect(analytics.avgResponseDays).not.toBeNull();
    expect(analytics.avgResponseDays!).toBeGreaterThan(6.9);
    expect(analytics.avgResponseDays!).toBeLessThan(7.1);
    // Responded applications are never ghosted, inside or past the window.
    expect(analytics.ghostCount).toBe(0);
    expect(analytics.ghostRatePct).toBe(0);
  });

  it("marks silent submissions past the window as ghosted and isolates per user", () => {
    // Answered application (see previous scenario's flow).
    const first = createOrPrepareApplication(userA, {
      jobId: "job-remotive-101",
      language: "en",
    }).application;
    approveApplicationForSubmission(userA, { applicationId: first.id });
    recordApplicationSubmission(userA, {
      applicationId: first.id,
      hasConfirmationSignal: true,
      confirmationCode: "RC-002",
    });
    backdateSubmission(userA, first.id, 20);
    transitionApplicationStatus(userA, {
      applicationId: first.id,
      targetUiStatus: "Interview",
      reason: "Recruiter call.",
    });
    const store = getUserStore(userA);
    const firstApp = store.applications.find((a) => a.id === first.id)!;
    firstApp.events = firstApp.events.map((event) =>
      event.toState === "INTERVIEW"
        ? { ...event, createdAt: daysAgoIso(13) }
        : event,
    );

    // Silent application just inside the ghost window: not ghosted yet.
    const second = createOrPrepareApplication(userA, {
      jobId: "job-greenhouse-102",
      language: "en",
    }).application;
    approveApplicationForSubmission(userA, { applicationId: second.id });
    recordApplicationSubmission(userA, {
      applicationId: second.id,
      hasConfirmationSignal: true,
      confirmationCode: "RC-003",
    });
    backdateSubmission(userA, second.id, GHOST_WINDOW_DAYS - 1);

    // Silent application well past the window: ghosted.
    const third = createOrPrepareApplication(userA, {
      jobId: "job-remotive-304",
      language: "en",
    }).application;
    approveApplicationForSubmission(userA, { applicationId: third.id });
    recordApplicationSubmission(userA, {
      applicationId: third.id,
      hasConfirmationSignal: true,
      confirmationCode: "RC-004",
    });
    backdateSubmission(userA, third.id, GHOST_WINDOW_DAYS + 6);

    const analytics = getApplicationAnalytics(userA);

    expect(analytics.totalSubmitted).toBe(3);
    expect(analytics.ghostCount).toBe(1);
    expect(analytics.ghostRatePct).toBe(33);
    expect(analytics.responseCount).toBe(1);
    expect(analytics.funnel.find((s) => s.id === "offer")!.count).toBe(0);

    // User B sees none of User A's pipeline.
    const otherUser = getApplicationAnalytics(userB);
    expect(otherUser.totalSubmitted).toBe(0);
    expect(otherUser.funnel.every((stage) => stage.count === 0)).toBe(true);
  });
});
