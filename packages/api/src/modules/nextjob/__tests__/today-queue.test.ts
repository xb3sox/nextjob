import { beforeEach, describe, expect, it } from "vitest";

import {
  getGlobalJobCatalog,
  getUserStore,
  resetStoreForTesting,
} from "../store";
import {
  TODAY_ACTION_KINDS,
  TODAY_ITEMS_PER_ACTION,
  getTodayActionQueue,
} from "../today-service";

import type { ApplicationItem, CareerClaimItem } from "../store";

const USER = "today-user";
const HOUR = 60 * 60 * 1000;

const application = (
  id: string,
  overrides: Partial<ApplicationItem>,
): ApplicationItem => {
  const job = getGlobalJobCatalog()[0]!;
  return {
    id,
    userId: USER,
    jobId: `${job.id}-${id}`,
    tailoredDocumentId: null,
    company: `Company ${id}`,
    roleTitle: `Role ${id}`,
    sourceUrl: job.sourceUrl,
    uiStatus: "Confirmed",
    internalState: "SUBMITTED_VERIFIED",
    approvedPayloadHash: null,
    approvedAt: null,
    approvedByUserId: null,
    submittedAt: new Date(Date.now() - 6 * 24 * HOUR).toISOString(),
    uncertaintyReason: null,
    followUpDueAt: null,
    interviewScheduledAt: null,
    offerDetails: null,
    notes: null,
    receipt: null,
    events: [],
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
};

const claim = (
  id: string,
  verificationStatus: CareerClaimItem["verificationStatus"],
): CareerClaimItem => {
  const store = getUserStore(USER);
  return {
    id,
    userId: USER,
    profileId: store.profile.id,
    evidenceId: null,
    category: "experience",
    title: `Claim ${id}`,
    organization: "Acme",
    location: null,
    startDate: null,
    endDate: null,
    isCurrent: false,
    description: "",
    skills: [],
    metrics: [],
    verificationStatus,
    confidence: 0.5,
    conflictWithClaimId: null,
    conflictDetails: null,
    updatedAt: new Date().toISOString(),
  };
};

const kinds = () => getTodayActionQueue(USER).map((entry) => entry.kind);

beforeEach(() => {
  resetStoreForTesting();
  const store = getUserStore(USER);
  store.applications.length = 0;
  store.claims.length = 0;
});

describe("Today queue", () => {
  it("lists only what needs the candidate, most urgent first", () => {
    const store = getUserStore(USER);
    store.applications.push(
      application("follow", {
        followUpDueAt: new Date(Date.now() - HOUR).toISOString(),
      }),
      application("interview", {
        uiStatus: "Interview",
        internalState: "INTERVIEW",
        interviewScheduledAt: new Date(Date.now() + 24 * HOUR).toISOString(),
      }),
      application("ready", {
        uiStatus: "Ready",
        internalState: "APPROVED_TO_SUBMIT",
        submittedAt: null,
      }),
      application("approve", {
        uiStatus: "Needs Approval",
        internalState: "READY_FOR_REVIEW",
        submittedAt: null,
      }),
      application("uncertain", {
        uiStatus: "Submission Uncertain",
        internalState: "SUBMITTED_UNVERIFIED",
      }),
      // Nothing to do: rejected, and confirmed with no follow-up due yet.
      application("rejected", {
        uiStatus: "Rejected",
        internalState: "REJECTED",
      }),
      application("waiting", {
        followUpDueAt: new Date(Date.now() + 2 * 24 * HOUR).toISOString(),
      }),
    );
    store.claims.push(
      claim("pending", "pending_review"),
      claim("ok", "verified"),
    );

    const queue = getTodayActionQueue(USER);
    const order = queue.map((entry) => entry.kind);
    expect(order.filter((kind) => kind !== "newMatches")).toEqual([
      "verifySubmission",
      "approveApplication",
      "submitApplication",
      "prepareInterview",
      "followUp",
      "reviewClaim",
    ]);
    // Always in the declared order.
    expect(order).toEqual(
      TODAY_ACTION_KINDS.filter((kind) => order.includes(kind)),
    );
    expect(queue.find((entry) => entry.kind === "verifySubmission")).toEqual({
      kind: "verifySubmission",
      count: 1,
      items: [
        expect.objectContaining({
          id: "uncertain",
          title: "Role uncertain",
          subtitle: "Company uncertain",
        }),
      ],
    });
    expect(queue.find((entry) => entry.kind === "reviewClaim")?.items).toEqual([
      { id: "pending", title: "Claim pending", subtitle: "Acme", at: null },
    ]);
  });

  it("is empty when nothing needs the candidate", () => {
    expect(kinds().filter((kind) => kind !== "newMatches")).toEqual([]);
  });

  it("lists an uncertain submission once, under verifying it", () => {
    getUserStore(USER).applications.push(
      application("uncertain", {
        uiStatus: "Submission Uncertain",
        internalState: "SUBMITTED_UNVERIFIED",
        followUpDueAt: new Date(Date.now() - HOUR).toISOString(),
      }),
    );
    expect(kinds()).toContain("verifySubmission");
    expect(kinds()).not.toContain("followUp");
  });

  it("counts every item but shows the first few, earliest first", () => {
    const store = getUserStore(USER);
    for (const hoursAgo of [1, 5, 3, 9, 2]) {
      store.applications.push(
        application(`f${hoursAgo}`, {
          followUpDueAt: new Date(Date.now() - hoursAgo * HOUR).toISOString(),
        }),
      );
    }
    const followUp = getTodayActionQueue(USER).find(
      (entry) => entry.kind === "followUp",
    );
    expect(followUp?.count).toBe(5);
    expect(followUp?.items.map((item) => item.id)).toEqual(["f9", "f5", "f3"]);
    expect(followUp?.items).toHaveLength(TODAY_ITEMS_PER_ACTION);
  });

  it.each(["Offer", "Rejected", "Withdrawn", "Failed"] as const)(
    "drops an interview once the application moved on to %s",
    (uiStatus) => {
      getUserStore(USER).applications.push(
        application("moved-on", {
          uiStatus,
          interviewScheduledAt: new Date(Date.now() + 24 * HOUR).toISOString(),
        }),
      );
      expect(kinds()).not.toContain("prepareInterview");
    },
  );

  it("shows the oldest submissions to verify and approvals to submit first", () => {
    const store = getUserStore(USER);
    for (const daysAgo of [1, 6, 3, 9, 2]) {
      const at = new Date(Date.now() - daysAgo * 24 * HOUR).toISOString();
      store.applications.push(
        application(`u${daysAgo}`, {
          uiStatus: "Submission Uncertain",
          internalState: "SUBMITTED_UNVERIFIED",
          submittedAt: at,
        }),
        application(`r${daysAgo}`, {
          uiStatus: "Ready",
          internalState: "APPROVED_TO_SUBMIT",
          submittedAt: null,
          approvedAt: at,
        }),
      );
    }
    // A missing or unreadable date goes last.
    store.applications.push(
      application("r-undated", {
        uiStatus: "Ready",
        internalState: "APPROVED_TO_SUBMIT",
        submittedAt: null,
        approvedAt: "not a date",
      }),
    );
    const queue = getTodayActionQueue(USER);
    const ids = (kind: string) =>
      queue.find((entry) => entry.kind === kind)?.items.map((item) => item.id);
    expect(ids("verifySubmission")).toEqual(["u9", "u6", "u3"]);
    expect(ids("submitApplication")).toEqual(["r9", "r6", "r3"]);
  });

  it("never suggests a job the candidate already applied to", () => {
    const store = getUserStore(USER);
    const before = getTodayActionQueue(USER).find(
      (entry) => entry.kind === "newMatches",
    );
    for (const item of before?.items ?? []) {
      store.applications.push(
        application(`applied-${item.id}`, {
          jobId: item.id,
          uiStatus: "Rejected",
          internalState: "REJECTED",
        }),
      );
    }
    const after = getTodayActionQueue(USER).find(
      (entry) => entry.kind === "newMatches",
    );
    const appliedIds = new Set(
      store.applications.map((application) => application.jobId),
    );
    expect(after?.items.some((item) => appliedIds.has(item.id)) ?? false).toBe(
      false,
    );
  });
});
