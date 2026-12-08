import { describe, expect, it } from "vitest";

import { pathsConfig } from "~/config/paths";

import { DEEP_LINK_PARAM, todayAreaHref, todayItemHref } from "../today-links";

const { applications, career, interview, jobs } = pathsConfig.dashboard.user;

describe("todayItemHref", () => {
  it("opens the named job, not the general Jobs page", () => {
    expect(todayItemHref("newMatches", "job-1")).toBe(`${jobs}?id=job-1`);
    expect(todayItemHref("newMatches", "job-2")).not.toBe(
      todayItemHref("newMatches", "job-1"),
    );
  });

  it("opens the named claim", () => {
    expect(todayItemHref("reviewClaim", "claim-1")).toBe(
      `${career}?id=claim-1`,
    );
  });

  it("opens the named application for every application action", () => {
    for (const kind of [
      "verifySubmission",
      "approveApplication",
      "submitApplication",
      "replyInvitation",
      "replyReminder",
      "prepareInterview",
      "followUp",
    ] as const) {
      expect(todayItemHref(kind, "app-1")).toBe(`${applications}?id=app-1`);
    }
  });

  it("encodes ids", () => {
    expect(todayItemHref("reviewClaim", "a b/c")).toBe(
      `${career}?id=a%20b%2Fc`,
    );
  });

  it("uses one query key that the target pages read", () => {
    expect(DEEP_LINK_PARAM).toBe("id");
  });
});

describe("todayAreaHref", () => {
  it("keeps the section CTA on the page where the work is done", () => {
    expect(todayAreaHref("prepareInterview")).toBe(interview);
    expect(todayAreaHref("newMatches")).toBe(jobs);
    expect(todayAreaHref("reviewClaim")).toBe(career);
  });
});
