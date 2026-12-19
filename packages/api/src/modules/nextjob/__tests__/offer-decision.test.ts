import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";

import {
  applicationItemSchema,
  applicationOfferPayloadSchema,
} from "../../../schema/nextjob";
import { saveApplicationReply } from "../application-replies";
import {
  createOrPrepareApplication,
  getApplicationAnalytics,
  getTodayDashboardForUser,
  transitionApplicationStatus,
} from "../applications-service";
import { listFollowUpsAndInterviews } from "../digest-service";
import {
  compareOffers,
  listOffers,
  saveOfferChange,
  summarizeOffer,
} from "../offer-service";
import { exportCandidateData } from "../privacy-service";
import { getUserStore, resetStoreForTesting } from "../store";
import { getTodayActionQueue } from "../today-service";

const owner = "fictional-offer-candidate";
const NOW = Date.parse("2027-01-01T12:00:00Z");

const offerFor = (jobId: string, userId = owner) => {
  const { application } = createOrPrepareApplication(userId, {
    jobId,
    language: "en",
  });
  transitionApplicationStatus(userId, {
    applicationId: application.id,
    targetUiStatus: "Offer",
    reason: "Offer received.",
  });
  return application.id;
};

describe("offer terms and decision (#569)", () => {
  beforeEach(() => {
    resetStoreForTesting();
  });

  it("keeps missing terms unknown for a single incomplete offer", () => {
    const id = offerFor("job-remotive-101");
    saveOfferChange(owner, {
      action: "terms",
      applicationId: id,
      terms: { source: "Recruiter call", baseSalary: 9000 },
    });
    const [summary] = listOffers(owner, NOW).offers;
    expect(summary).toMatchObject({
      applicationId: id,
      decision: null,
      deadlineStatus: "unknown",
      annualBase: null,
    });
    expect(summary?.missing).toEqual([
      "currency",
      "payPeriod",
      "benefits",
      "location",
      "workArrangement",
      "deadline",
      "priorities",
    ]);
  });

  it("compares two offers on an annual basis and never converts currencies", () => {
    const monthly = offerFor("job-remotive-101");
    const yearly = offerFor("job-greenhouse-102");
    saveOfferChange(owner, {
      action: "terms",
      applicationId: monthly,
      terms: { currency: "USD", baseSalary: 10000, payPeriod: "month" },
    });
    saveOfferChange(owner, {
      action: "terms",
      applicationId: yearly,
      terms: { currency: "USD", baseSalary: 130000, payPeriod: "year" },
    });
    expect(compareOffers(owner, monthly, yearly, NOW).pay).toEqual({
      status: "comparable",
      currency: "USD",
      difference: 10000,
    });

    saveOfferChange(owner, {
      action: "terms",
      applicationId: yearly,
      terms: { currency: "SAR", baseSalary: 480000, payPeriod: "year" },
    });
    expect(compareOffers(owner, monthly, yearly, NOW).pay).toEqual({
      status: "differentCurrencies",
      currencies: ["USD", "SAR"],
    });
  });

  it("rejects an unnamed currency", () => {
    const parsed = applicationOfferPayloadSchema.safeParse({
      action: "terms",
      applicationId: "app-1",
      terms: { currency: "dollars" },
    });
    expect(parsed.success).toBe(false);
  });

  it("marks an expired deadline until the candidate decides", () => {
    const id = offerFor("job-remotive-101");
    saveOfferChange(owner, {
      action: "terms",
      applicationId: id,
      terms: {
        deadline: { at: "2026-12-31T17:00:00+03:00", timeZone: "Asia/Riyadh" },
      },
    });
    const statusAt = (now: number) =>
      listOffers(owner, now).offers[0]?.deadlineStatus;
    expect(statusAt(NOW)).toBe("expired");
    expect(statusAt(Date.parse("2026-12-30T00:00:00Z"))).toBe("open");
    saveOfferChange(owner, {
      action: "decide",
      applicationId: id,
      outcome: "declined",
    });
    expect(statusAt(NOW)).toBe("decided");
  });

  it("is idempotent on a repeat save", () => {
    const id = offerFor("job-remotive-101");
    const change = {
      action: "terms" as const,
      applicationId: id,
      terms: { currency: "EUR", baseSalary: 70000, payPeriod: "year" as const },
    };
    const first = structuredClone(saveOfferChange(owner, change).application);
    const second = saveOfferChange(owner, change).application;
    expect(second).toEqual(first);

    saveOfferChange(owner, {
      action: "decide",
      applicationId: id,
      outcome: "accepted",
    });
    const events = getUserStore(owner).applications.find((a) => a.id === id)!
      .events.length;
    const repeat = saveOfferChange(owner, {
      action: "decide",
      applicationId: id,
      outcome: "accepted",
    }).application;
    expect(repeat.events).toHaveLength(events);
  });

  it("keeps the offer received when declined, and terms survive a stage change", () => {
    const id = offerFor("job-remotive-101");
    saveOfferChange(owner, {
      action: "terms",
      applicationId: id,
      terms: { currency: "USD", baseSalary: 120000, payPeriod: "year" },
    });
    const { application } = saveOfferChange(owner, {
      action: "decide",
      applicationId: id,
      outcome: "declined",
    });
    expect(application.uiStatus).toBe("Offer");
    expect(application.offerDetails?.decision?.outcome).toBe("declined");
    expect(application.offerDetails?.baseSalary).toBe(120000);
    expect(summarizeOffer(application).decision).toBe("declined");

    transitionApplicationStatus(owner, {
      applicationId: id,
      targetUiStatus: "Offer",
      reason: "Re-recorded.",
      offerDetails: { notes: "Signed copy pending" },
    });
    expect(application.offerDetails).toMatchObject({
      baseSalary: 120000,
      notes: "Signed copy pending",
      decision: { outcome: "declined" },
    });
  });

  it("does not double count the offer in analytics after a decision", () => {
    const id = offerFor("job-remotive-101");
    const before = getApplicationAnalytics(owner).funnel;
    saveOfferChange(owner, {
      action: "decide",
      applicationId: id,
      outcome: "withdrawn",
    });
    expect(getApplicationAnalytics(owner).funnel).toEqual(before);
  });

  it("pauses other reminders after acceptance without deleting them", () => {
    const accepted = offerFor("job-remotive-101");
    const { application: other } = createOrPrepareApplication(owner, {
      jobId: "job-greenhouse-102",
      language: "en",
    });
    other.uiStatus = "Confirmed";
    const followUpDueAt = new Date(Date.now() - 60_000).toISOString();
    const reminder = {
      at: new Date(Date.now() - 120_000).toISOString(),
      timeZone: "UTC",
    };
    other.followUpDueAt = followUpDueAt;
    saveApplicationReply(owner, {
      action: "remind",
      applicationId: other.id,
      reminder,
    });
    const remindedKinds = () =>
      getTodayActionQueue(owner)
        .filter((item) => item.items.some((entry) => entry.id === other.id))
        .map((item) => item.kind)
        .sort();
    expect(remindedKinds()).toEqual(["followUp", "replyReminder"]);
    expect(listFollowUpsAndInterviews(owner).followUpsDue).toHaveLength(1);

    const pause = (paused: boolean) =>
      saveOfferChange(owner, {
        action: "pauseReminders",
        applicationId: accepted,
        paused,
      });
    expect(() => pause(true)).toThrow("Record the acceptance");

    const decided = saveOfferChange(owner, {
      action: "decide",
      applicationId: accepted,
      outcome: "accepted",
    });
    expect(decided.otherActiveReminders).toBe(1);
    expect(listOffers(owner).otherActiveReminders).toBe(1);

    expect(pause(true).application.offerDetails?.remindersPaused).toBe(true);
    expect(remindedKinds()).toEqual([]);
    expect(listFollowUpsAndInterviews(owner).followUpsDue).toHaveLength(0);
    expect(getTodayDashboardForUser(owner).metrics.followUpRemindersCount).toBe(
      0,
    );
    // Nothing deleted: the dates are still recorded.
    expect(other.followUpDueAt).toBe(followUpDueAt);
    expect(other.replyTracking?.personalReminder).toEqual(reminder);

    // Resuming, or clearing the acceptance, brings them back.
    pause(false);
    expect(remindedKinds()).toEqual(["followUp", "replyReminder"]);
    pause(true);
    saveOfferChange(owner, {
      action: "decide",
      applicationId: accepted,
      outcome: null,
    });
    expect(remindedKinds()).toEqual(["followUp", "replyReminder"]);
  });

  it("counts an employer reply deadline as an active reminder", () => {
    offerFor("job-remotive-101");
    const { application: other } = createOrPrepareApplication(owner, {
      jobId: "job-greenhouse-102",
      language: "en",
    });
    expect(listOffers(owner).otherActiveReminders).toBe(0);
    saveApplicationReply(owner, {
      action: "add",
      applicationId: other.id,
      id: randomUUID(),
      kind: "reply",
      source: "Recruiter email",
      occurredAt: "2026-12-01T09:00:00Z",
      deadline: { at: "2027-01-10T09:00:00Z", timeZone: "UTC" },
    });
    expect(listOffers(owner).otherActiveReminders).toBe(1);
  });

  it("keeps an older offer whose amount the new terms would reject", () => {
    const stored = { baseSalary: 0, notes: "verbal", equity: "0.1%" };
    expect(applicationItemSchema.shape.offerDetails.parse(stored)).toEqual(
      stored,
    );
  });

  it("saves the candidate's draft and refuses applications without an offer", () => {
    const id = offerFor("job-remotive-101");
    const { application } = saveOfferChange(owner, {
      action: "draft",
      applicationId: id,
      draft: "هل يمكن مراجعة الراتب الأساسي؟",
    });
    expect(application.offerDetails?.draft).toBe(
      "هل يمكن مراجعة الراتب الأساسي؟",
    );

    const { application: saved } = createOrPrepareApplication(owner, {
      jobId: "job-greenhouse-102",
      language: "en",
    });
    expect(() =>
      saveOfferChange(owner, {
        action: "draft",
        applicationId: saved.id,
        draft: "x",
      }),
    ).toThrow("Move the application to Offer");
    expect(() =>
      saveOfferChange("someone-else", {
        action: "draft",
        applicationId: id,
        draft: "x",
      }),
    ).toThrow("Application not found");
  });

  it("reads existing offer records and includes offers in the export", () => {
    const id = offerFor("job-remotive-101");
    const legacy = { baseSalary: 100000, currency: "usd", notes: "verbal" };
    expect(
      applicationItemSchema.shape.offerDetails.safeParse(legacy).success,
    ).toBe(true);
    const app = getUserStore(owner).applications.find((a) => a.id === id)!;
    app.offerDetails = legacy;
    expect(summarizeOffer(app, NOW).missing).toContain("payPeriod");

    saveOfferChange(owner, {
      action: "draft",
      applicationId: id,
      draft: "Thanks for the offer.",
    });
    const exported = exportCandidateData(owner);
    expect(
      exported.applications.find((a) => a.id === id)?.offerDetails,
    ).toMatchObject({ notes: "verbal", draft: "Thanks for the offer." });
  });
});
