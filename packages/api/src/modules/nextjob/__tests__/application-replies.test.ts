import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { applicationReplyPayloadSchema } from "../../../schema/nextjob";
import { getPilotReply, saveApplicationReply } from "../application-replies";
import {
  approveApplicationForSubmission,
  createOrPrepareApplication,
  getApplicationAnalytics,
  recordApplicationSubmission,
} from "../applications-service";
import { exportCandidateData } from "../privacy-service";
import { resetStoreForTesting } from "../store";
import { getTodayActionQueue } from "../today-service";
import {
  processAtsWebhookEvent,
  resetWebhookDedupForTesting,
} from "../webhook-service";

const owner = "fictional-candidate";
const due = { at: "2026-11-10T10:00:00+03:00", timeZone: "Asia/Riyadh" };
const received = "2026-11-09T08:00:00Z";

describe("application reply history", () => {
  beforeEach(() => {
    resetStoreForTesting();
    resetWebhookDedupForTesting();
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each(["en", "ar"] as const)(
    "corrects one round and preserves the role, submission and source in %s",
    (language) => {
      const one = createOrPrepareApplication(owner, {
        jobId: "job-remotive-101",
        language,
      }).application;
      const two = createOrPrepareApplication(owner, {
        jobId: "job-greenhouse-102",
        language,
      }).application;
      two.company = one.company;
      approveApplicationForSubmission(owner, { applicationId: one.id });
      recordApplicationSubmission(owner, {
        applicationId: one.id,
        hasConfirmationSignal: true,
        confirmationCode: "TEST-101",
      });
      const originalReceipt = structuredClone(one.receipt);
      const add = (kind: "receipt" | "invitation", id = randomUUID()) =>
        saveApplicationReply(owner, {
          action: "add",
          applicationId: one.id,
          id,
          kind,
          source: language === "ar" ? "بريد مسؤول التوظيف" : "Recruiter email",
          occurredAt: received,
          deadline: due,
        });
      add("receipt");
      expect(getApplicationAnalytics(owner).responseCount).toBe(0);
      const id = randomUUID();
      add("invitation", id);
      add("invitation", id);
      add("invitation");
      expect(one.replyTracking?.entries).toHaveLength(3);
      expect(
        getTodayActionQueue(owner).find(
          (action) => action.kind === "replyInvitation",
        )?.items,
      ).toEqual([
        { id: one.id, title: one.roleTitle, subtitle: one.company, at: due.at },
      ]);
      const correct = {
        action: "correct" as const,
        id,
        revision: 1,
        kind: "reply" as const,
        source: "Phone",
        occurredAt: received,
        deadline: null,
        applicationId: one.id,
      };
      saveApplicationReply(owner, correct);
      saveApplicationReply(owner, correct);
      add("invitation", id);
      expect(
        one.replyTracking?.entries.find((entry) => entry.id === id),
      ).toMatchObject({ kind: "reply", revision: 2, deadline: null });
      expect(() =>
        saveApplicationReply(owner, { ...correct, source: "stale" }),
      ).toThrow("This entry changed");
      expect(() =>
        saveApplicationReply(owner, { ...correct, applicationId: two.id }),
      ).toThrow("Candidate entry not found");
      expect(() => saveApplicationReply("another-candidate", correct)).toThrow(
        "Application not found",
      );
      expect(two.replyTracking?.entries ?? []).toEqual([]);
      expect(one.receipt).toEqual(originalReceipt);
      expect(
        exportCandidateData(owner).applications.find((app) => app.id === one.id)
          ?.replyTracking,
      ).toEqual(one.replyTracking);
    },
  );

  it("requires candidate opt-in and an employer commitment, and an overdue promise leaves the response unknown", () => {
    const app = createOrPrepareApplication(owner, {
      jobId: "job-remotive-101",
      language: "ar",
    }).application;
    const consent = {
      action: "pilotConsent" as const,
      applicationId: app.id,
      optedIn: true,
    };
    expect(getPilotReply(app)).toBeUndefined();
    expect(() => saveApplicationReply(owner, consent)).toThrow(
      "This role has no pilot commitment",
    );
    const reminder = {
      action: "remind" as const,
      applicationId: app.id,
      reminder: due,
    };
    saveApplicationReply(owner, reminder);
    expect(
      getTodayActionQueue(owner).find((item) => item.kind === "replyReminder")
        ?.items[0]?.id,
    ).toBe(app.id);
    saveApplicationReply(owner, { ...reminder, reminder: null });
    const commitment = { ...due, source: "Fictional employer agreement" };
    vi.stubEnv(
      "NEXTJOB_PILOT_REPLY_COMMITMENTS",
      JSON.stringify({ [app.jobId]: commitment }),
    );
    expect(getPilotReply(app)).toEqual({ commitment: null });
    expect(saveApplicationReply(owner, consent).pilotReply?.commitment).toEqual(
      commitment,
    );
    expect(
      getTodayActionQueue(owner).some((item) => item.kind === "replyReminder"),
    ).toBe(true);
    expect(app.replyTracking?.entries).toEqual([]);
    saveApplicationReply(owner, {
      action: "add",
      applicationId: app.id,
      id: randomUUID(),
      kind: "reply",
      source: "Fictional email",
      occurredAt: "2026-11-12T10:00:00Z",
      deadline: null,
    });
    expect(
      getTodayActionQueue(owner).some((item) => item.kind === "replyReminder"),
    ).toBe(false);
    expect(
      saveApplicationReply(owner, { ...consent, optedIn: false }).pilotReply
        ?.commitment,
    ).toBeNull();
  });

  it("never infers a candidate from company/title or a bare internal ID and rejects unsupported time zones", () => {
    const app = createOrPrepareApplication(owner, {
      jobId: "job-remotive-101",
      language: "en",
    }).application;
    const before = structuredClone(app);
    for (const data of [
      { company: app.company, title: app.roleTitle },
      { applicationId: app.id, payload: { application: { id: 1122 } } },
    ]) {
      expect(
        processAtsWebhookEvent("greenhouse", {
          action: "reject_candidate",
          ...data,
        }).handled,
      ).toBe(false);
    }
    expect(app).toEqual(before);
    expect(
      applicationReplyPayloadSchema.safeParse({
        action: "remind",
        applicationId: app.id,
        reminder: { ...due, timeZone: "fictional/zone" },
      }).success,
    ).toBe(false);
  });
});
