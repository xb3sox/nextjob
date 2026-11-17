import { beforeEach, describe, expect, it } from "vitest";

import {
  buildFollowUpDraft,
  FOLLOW_UP_INTERVIEW_DAYS,
  FOLLOW_UP_REARM_DAYS,
  FOLLOW_UP_UNCERTAIN_DAYS,
} from "../applications-service";
import {
  approveApplicationForSubmission,
  createOrPrepareApplication,
  recordApplicationSubmission,
  transitionApplicationStatus,
} from "../applications-service";
import { listFollowUpsAndInterviews } from "../digest-service";
import { getUserStore, resetStoreForTesting } from "../store";

const DAY_MS = 24 * 60 * 60 * 1000;

const prepareConfirmed = (userId: string, jobId = "job-remotive-101") => {
  const { application } = createOrPrepareApplication(userId, {
    jobId,
    language: "en",
  });
  approveApplicationForSubmission(userId, { applicationId: application.id });
  recordApplicationSubmission(userId, {
    applicationId: application.id,
    hasConfirmationSignal: true,
    confirmationCode: "FU-001",
  });
  return application.id;
};

describe("Follow-up automation (§3 P2-8)", () => {
  const userA = "user-followup-001";
  const userB = "user-followup-002";

  beforeEach(() => {
    resetStoreForTesting();
  });

  it("schedules stage-aware follow-ups: +7d confirmed, +2d uncertain, terminal clears", () => {
    const confirmedId = prepareConfirmed(userA);
    const now = Date.now();
    const store = getUserStore(userA);
    const confirmed = store.applications.find((a) => a.id === confirmedId)!;
    const confirmedDue = new Date(confirmed.followUpDueAt!).getTime();
    expect(confirmedDue).toBeGreaterThanOrEqual(now + 6.9 * DAY_MS);
    expect(confirmedDue).toBeLessThanOrEqual(now + 7.1 * DAY_MS);

    // Uncertain submissions should be verified sooner.
    const uncertainId = prepareConfirmed(userA, "job-greenhouse-102");
    transitionApplicationStatus(userA, {
      applicationId: uncertainId,
      targetUiStatus: "Submission Uncertain",
      reason: "No confirmation page appeared.",
    });
    const uncertain = store.applications.find((a) => a.id === uncertainId)!;
    const uncertainDue = new Date(uncertain.followUpDueAt!).getTime();
    expect(uncertainDue).toBeGreaterThanOrEqual(
      now + (FOLLOW_UP_UNCERTAIN_DAYS - 0.1) * DAY_MS,
    );
    expect(uncertainDue).toBeLessThanOrEqual(
      now + (FOLLOW_UP_UNCERTAIN_DAYS + 0.1) * DAY_MS,
    );

    // Terminal stages clear the reminder.
    transitionApplicationStatus(userA, {
      applicationId: uncertainId,
      targetUiStatus: "Rejected",
      reason: "Position filled.",
    });
    const rejected = store.applications.find((a) => a.id === uncertainId)!;
    expect(rejected.followUpDueAt).toBeNull();
  });

  it("interview follow-up lands +5d without a scheduled date and +2d after one", () => {
    const appId = prepareConfirmed(userA);
    const store = getUserStore(userA);

    transitionApplicationStatus(userA, {
      applicationId: appId,
      targetUiStatus: "Interview",
      reason: "Recruiter call scheduled informally.",
    });
    let app = store.applications.find((a) => a.id === appId)!;
    const now = Date.now();
    const unscheduledDue = new Date(app.followUpDueAt!).getTime();
    expect(unscheduledDue).toBeGreaterThanOrEqual(
      now + (FOLLOW_UP_INTERVIEW_DAYS - 0.1) * DAY_MS,
    );
    expect(unscheduledDue).toBeLessThanOrEqual(
      now + (FOLLOW_UP_INTERVIEW_DAYS + 0.1) * DAY_MS,
    );

    // With an official interview date, the nudge is 2 days after it.
    const interviewDate = new Date(now + 3 * DAY_MS).toISOString();
    transitionApplicationStatus(userA, {
      applicationId: appId,
      targetUiStatus: "Interview",
      reason: "Formal panel scheduled.",
      interviewScheduledAt: interviewDate,
    });
    app = store.applications.find((a) => a.id === appId)!;
    const scheduledDue = new Date(app.followUpDueAt!).getTime();
    expect(scheduledDue).toBeGreaterThanOrEqual(now + 4.9 * DAY_MS);
    expect(scheduledDue).toBeLessThanOrEqual(now + 5.1 * DAY_MS);
  });

  it("reminder payload carries the stage for localized copy", () => {
    const appId = prepareConfirmed(userA);
    const reminders = listFollowUpsAndInterviews(userA);
    // Not due yet (7 days out).
    expect(reminders.followUpsDue).toHaveLength(0);

    const store = getUserStore(userA);
    const app = store.applications.find((a) => a.id === appId)!;
    app.followUpDueAt = new Date(Date.now() - DAY_MS).toISOString();

    const due = listFollowUpsAndInterviews(userA).followUpsDue;
    expect(due).toHaveLength(1);
    expect(due[0]!.stage).toBe("confirmed");
    expect(due[0]!.applicationId).toBe(appId);
  });

  it("builds localized interpolated drafts and isolates per user", () => {
    const appId = prepareConfirmed(userA);
    const store = getUserStore(userA);
    const app = store.applications.find((a) => a.id === appId)!;

    const en = buildFollowUpDraft(userA, appId, "en");
    expect(en.stage).toBe("confirmed");
    expect(en.subject).toContain(app.roleTitle);
    expect(en.body).toContain(app.company);
    expect(en.body).toContain("[Your name]");
    expect(en.body).not.toContain("{role}");

    const ar = buildFollowUpDraft(userA, appId, "ar");
    expect(ar.subject).toContain(app.roleTitle);
    expect(ar.body).toContain("مرحباً فريق");

    const es = buildFollowUpDraft(userA, appId, "es");
    expect(es.body).toContain("Hola equipo de");

    // Cross-user isolation mirrors house precedent (404 on foreign store).
    expect(() => buildFollowUpDraft(userB, appId, "en")).toThrow(
      /not found|Forbidden/i,
    );
  });

  it("exposes the re-arm constant for reminder dismissal flows", () => {
    // Re-arm semantics documented: dismissing a due reminder schedules the
    // next nudge FOLLOW_UP_REARM_DAYS days out.
    expect(FOLLOW_UP_REARM_DAYS).toBe(7);
  });
});
