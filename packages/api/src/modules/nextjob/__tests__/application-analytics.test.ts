import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  recordImportedReply,
  saveApplicationReply,
} from "../application-replies";
import {
  NO_REPLY_WINDOW_DAYS,
  approveApplicationForSubmission,
  createOrPrepareApplication,
  getApplicationAnalytics,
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
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-20T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("empty pipeline reports zeros without a fabricated average", () => {
    const analytics = getApplicationAnalytics(userA);

    expect(analytics.funnel.map((s) => s.count)).toEqual([0, 0, 0, 0, 0]);
    expect(analytics.totalSubmitted).toBe(0);
    expect(analytics.avgResponseDays).toBeNull();
    expect(analytics.noReply.count).toBe(0);
    expect(analytics.noReply.ratePct).toBeNull();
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
    expect(analytics.replyCounts.acknowledgement).toBe(1);
    expect(analytics.avgResponseDays).not.toBeNull();
    expect(analytics.avgResponseDays!).toBeGreaterThan(6.9);
    expect(analytics.avgResponseDays!).toBeLessThan(7.1);
    expect(analytics.replyCounts.interview).toBe(1);
    expect(analytics.noReply.count).toBe(0);
    expect(analytics.noReply.ratePct).toBe(0);
  });

  it("uses the inclusive 14-day window and isolates per user", () => {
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

    // Candidate-reported without an employer acknowledgement, still young.
    const second = createOrPrepareApplication(userA, {
      jobId: "job-greenhouse-102",
      language: "en",
    }).application;
    approveApplicationForSubmission(userA, { applicationId: second.id });
    recordApplicationSubmission(userA, {
      applicationId: second.id,
      hasConfirmationSignal: false,
    });
    backdateSubmission(userA, second.id, NO_REPLY_WINDOW_DAYS - 1);

    // Exactly at the boundary, still with no reply recorded.
    const third = createOrPrepareApplication(userA, {
      jobId: "job-remotive-304",
      language: "en",
    }).application;
    approveApplicationForSubmission(userA, { applicationId: third.id });
    recordApplicationSubmission(userA, {
      applicationId: third.id,
      hasConfirmationSignal: false,
    });
    backdateSubmission(userA, third.id, NO_REPLY_WINDOW_DAYS);

    const analytics = getApplicationAnalytics(userA);

    expect(analytics.totalSubmitted).toBe(3);
    expect(analytics.noReply).toEqual({
      count: 1,
      eligibleCount: 2,
      ratePct: 50,
      windowDays: 14,
      pendingCount: 1,
      missingDateCount: 0,
    });
    expect(analytics.responseCount).toBe(1);
    expect(analytics.funnel.find((s) => s.id === "offer")!.count).toBe(0);

    // User B sees none of User A's pipeline.
    const otherUser = getApplicationAnalytics(userB);
    expect(otherUser.totalSubmitted).toBe(0);
    expect(otherUser.funnel.every((stage) => stage.count === 0)).toBe(true);
  });

  it("counts recorded submissions once and ignores status-only guesses", () => {
    const failed = createOrPrepareApplication(userA, {
      jobId: "job-remotive-101",
      language: "en",
    }).application;
    transitionApplicationStatus(userA, {
      applicationId: failed.id,
      targetUiStatus: "Failed",
      reason: "Could not send.",
    });
    const uncertain = createOrPrepareApplication(userA, {
      jobId: "job-greenhouse-102",
      language: "en",
    }).application;
    transitionApplicationStatus(userA, {
      applicationId: uncertain.id,
      targetUiStatus: "Submission Uncertain",
      reason: "Unsure whether it was sent.",
    });
    const withdrawn = createOrPrepareApplication(userA, {
      jobId: "job-remotive-304",
      language: "en",
    }).application;
    approveApplicationForSubmission(userA, { applicationId: withdrawn.id });
    recordApplicationSubmission(userA, {
      applicationId: withdrawn.id,
      hasConfirmationSignal: false,
    });
    backdateSubmission(userA, withdrawn.id, 20);
    transitionApplicationStatus(userA, {
      applicationId: withdrawn.id,
      targetUiStatus: "Withdrawn",
      reason: "Decided to withdraw.",
    });
    const original = withdrawn.events.find(
      (event) => event.toState === "SUBMITTED_UNVERIFIED",
    );
    if (!original) throw new Error("test submission event missing");
    withdrawn.events.push({ ...original });

    const analytics = getApplicationAnalytics(userA);
    expect(
      analytics.funnel.find((stage) => stage.id === "submitted")?.count,
    ).toBe(1);
    expect(analytics.totalSubmitted).toBe(1);
    expect(analytics.noReply).toMatchObject({ count: 1, eligibleCount: 1 });
  });

  it("keeps a legacy submission without a trustworthy date out of the timed rate", () => {
    const app = createOrPrepareApplication(userA, {
      jobId: "job-remotive-101",
      language: "en",
    }).application;
    approveApplicationForSubmission(userA, { applicationId: app.id });
    recordApplicationSubmission(userA, {
      applicationId: app.id,
      hasConfirmationSignal: true,
      confirmationCode: "RC-005",
    });
    app.submittedAt = null;
    app.receipt = null;
    app.events = app.events.map((event) =>
      event.toState === "SUBMITTED_VERIFIED"
        ? { ...event, createdAt: "" }
        : event,
    );

    const analytics = getApplicationAnalytics(userA);
    expect(analytics.totalSubmitted).toBe(1);
    expect(analytics.noReply).toMatchObject({
      count: 0,
      eligibleCount: 0,
      ratePct: null,
      missingDateCount: 1,
    });
  });

  it("preserves historical candidate submission evidence after failure", () => {
    const app = createOrPrepareApplication(userA, {
      jobId: "job-remotive-101",
      language: "en",
    }).application;
    approveApplicationForSubmission(userA, { applicationId: app.id });
    recordApplicationSubmission(userA, {
      applicationId: app.id,
      hasConfirmationSignal: false,
    });
    backdateSubmission(userA, app.id, 20);
    app.submittedAt = null;
    app.receipt = null;
    transitionApplicationStatus(userA, {
      applicationId: app.id,
      targetUiStatus: "Failed",
      reason: "A later attempt failed.",
    });
    const neverSent = createOrPrepareApplication(userA, {
      jobId: "job-greenhouse-102",
      language: "en",
    }).application;
    transitionApplicationStatus(userA, {
      applicationId: neverSent.id,
      targetUiStatus: "Withdrawn",
      reason: "Withdrawn before sending.",
    });

    const analytics = getApplicationAnalytics(userA);
    expect(analytics.totalSubmitted).toBe(1);
    expect(analytics.replyCounts.acknowledgement).toBe(0);
    expect(analytics.noReply).toMatchObject({ count: 1, eligibleCount: 1 });
  });

  it("updates silence after a late recorded reply and ignores pre-submission events", () => {
    const app = createOrPrepareApplication(userA, {
      jobId: "job-remotive-101",
      language: "en",
    }).application;
    approveApplicationForSubmission(userA, { applicationId: app.id });
    recordApplicationSubmission(userA, {
      applicationId: app.id,
      hasConfirmationSignal: false,
    });
    backdateSubmission(userA, app.id, 20);
    const oldEvent = {
      id: "old-interview",
      applicationId: app.id,
      fromState: "APPROVED_TO_SUBMIT",
      toState: "INTERVIEW",
      actor: userA,
      reason: "Recorded before submission.",
      createdAt: daysAgoIso(21),
    };
    app.events.push(oldEvent);
    expect(getApplicationAnalytics(userA).noReply.count).toBe(1);

    transitionApplicationStatus(userA, {
      applicationId: app.id,
      targetUiStatus: "Rejected",
      reason: "Employer replied.",
    });
    const analytics = getApplicationAnalytics(userA);
    expect(analytics.noReply.count).toBe(0);
    expect(analytics.replyCounts.confirmedRejection).toBe(1);
    expect(analytics.replyCounts.interview).toBe(0);
    expect(analytics.avgResponseDays).toBe(20);
  });

  it("updates a linked reply after correction and ignores pending delivery and add retries", () => {
    const app = createOrPrepareApplication(userA, {
      jobId: "job-remotive-101",
      language: "en",
    }).application;
    approveApplicationForSubmission(userA, { applicationId: app.id });
    recordApplicationSubmission(userA, {
      applicationId: app.id,
      hasConfirmationSignal: false,
    });
    backdateSubmission(userA, app.id, 20);

    getUserStore(userA).pendingEmployerReplies.push({
      id: "unmatched-delivery",
      origin: "greenhouse",
      source: "greenhouse",
      kind: "rejection",
      occurredAt: daysAgoIso(8),
      deadline: null,
      revision: 1,
      externalId: "external-id",
      role: null,
    });
    expect(getApplicationAnalytics(userA).noReply.count).toBe(1);

    const acknowledgement = {
      action: "add",
      applicationId: app.id,
      id: "e63d3315-e5e9-4477-b482-cfddc1ff3720",
      source: "Candidate report",
      kind: "receipt",
      occurredAt: daysAgoIso(3),
      deadline: null,
    } as const;
    saveApplicationReply(userA, acknowledgement);
    const acknowledged = getApplicationAnalytics(userA);
    expect(acknowledged.noReply.count).toBe(0);
    expect(acknowledged.replyCounts.acknowledgement).toBe(1);
    expect(acknowledged.avgResponseDays).toBeNull();

    saveApplicationReply(userA, {
      ...acknowledgement,
      action: "correct",
      kind: "invitation",
      occurredAt: daysAgoIso(4),
      revision: 1,
    });
    saveApplicationReply(userA, acknowledgement);
    const corrected = getApplicationAnalytics(userA);
    expect(corrected.noReply.count).toBe(0);
    expect(corrected.replyCounts).toEqual({
      acknowledgement: 0,
      substantive: 1,
      interview: 1,
      confirmedRejection: 0,
    });
    expect(corrected.avgResponseDays).toBe(16);
  });

  it("uses the linked occurrence date when a webhook also wrote a legacy event", () => {
    const app = createOrPrepareApplication(userA, {
      jobId: "job-remotive-101",
      language: "en",
    }).application;
    approveApplicationForSubmission(userA, { applicationId: app.id });
    recordApplicationSubmission(userA, {
      applicationId: app.id,
      hasConfirmationSignal: false,
    });
    backdateSubmission(userA, app.id, 20);
    const entry = {
      id: "linked-delivery",
      origin: "greenhouse",
      source: "greenhouse",
      kind: "rejection",
      occurredAt: daysAgoIso(21),
      deadline: null,
      revision: 1,
    } as const;
    recordImportedReply(app, entry);
    recordImportedReply(app, entry);
    transitionApplicationStatus(userA, {
      applicationId: app.id,
      targetUiStatus: "Rejected",
      reason: "Delivery received today about a previous application.",
    });
    const mirror = app.events[0];
    if (!mirror) throw new Error("test delivery event missing");
    mirror.idempotencyKey = entry.id;

    const analytics = getApplicationAnalytics(userA);
    expect(analytics.noReply.count).toBe(1);
    expect(analytics.replyCounts.confirmedRejection).toBe(0);
    expect(analytics.responseCount).toBe(0);
  });
});
