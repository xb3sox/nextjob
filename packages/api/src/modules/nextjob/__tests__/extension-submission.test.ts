import { beforeEach, describe, expect, it } from "vitest";

import {
  approveApplicationForSubmission,
  createOrPrepareApplication,
  isApplicationPageFor,
  recordExtensionSubmission,
} from "../applications-service";
import { getUserStore, resetStoreForTesting } from "../store";

const USER = "extension-submission-user";
const JOB_URL = "https://jobs.lever.co/acme/1234-abcd";

const approvedApplication = (jobId = "job-remotive-101") => {
  const { application } = createOrPrepareApplication(USER, {
    jobId,
    language: "en",
  });
  approveApplicationForSubmission(USER, { applicationId: application.id });
  application.sourceUrl = JOB_URL;
  return application;
};

describe("matching an application page to a job", () => {
  it.each([
    [JOB_URL, true],
    [`${JOB_URL}/`, true],
    [`${JOB_URL}/apply`, true],
    [`${JOB_URL}/apply?lever-source=linkedin#form`, true],
    ["https://JOBS.LEVER.CO/acme/1234-abcd/apply", true],
    // Job ids can differ only by case.
    ["https://jobs.lever.co/acme/1234-ABCD/apply", false],
    ["https://jobs.lever.co/acme/1234-abcdef", false],
    ["https://jobs.lever.co/acme", false],
    ["https://evil.example/acme/1234-abcd", false],
    ["not a url", false],
  ])("%s → %s", (pageUrl, expected) => {
    expect(isApplicationPageFor(pageUrl, JOB_URL)).toBe(expected);
  });

  it("requires the job's own query parameters, which can carry its id", () => {
    const job = "https://careers.example.com/jobs/view?id=42&lang=en";
    expect(
      isApplicationPageFor(
        "https://careers.example.com/jobs/view?lang=en&id=42&step=2",
        job,
      ),
    ).toBe(true);
    expect(
      isApplicationPageFor("https://careers.example.com/jobs/view?id=43", job),
    ).toBe(false);
    expect(
      isApplicationPageFor("https://careers.example.com/jobs/view", job),
    ).toBe(false);
  });

  it("never matches a job posted at a site root", () => {
    expect(
      isApplicationPageFor(
        "https://acme.example/careers",
        "https://acme.example/",
      ),
    ).toBe(false);
  });
});

describe("recording a submission the extension observed", () => {
  beforeEach(() => {
    resetStoreForTesting();
  });

  it("records the approved application as submitted but unverified, once", () => {
    const app = approvedApplication();

    expect(
      recordExtensionSubmission(USER, { pageUrl: `${JOB_URL}/apply` }),
    ).toEqual({ outcome: "recorded", applicationId: app.id });
    expect(app.internalState).toBe("SUBMITTED_UNVERIFIED");
    expect(app.receipt?.verificationStatus).toBe("SUBMITTED_UNVERIFIED");
    expect(app.receipt?.submittedUrl).toBe(`${JOB_URL}/apply`);
    expect(app.uncertaintyReason).toMatch(/browser extension/i);

    // A second submit event (double click, retry) changes nothing.
    expect(
      recordExtensionSubmission(USER, { pageUrl: `${JOB_URL}/apply` }),
    ).toEqual({ outcome: "already_recorded", applicationId: app.id });
    expect(getUserStore(USER).receipts).toHaveLength(1);
  });

  it("records nothing for a page no approved application belongs to", () => {
    const { application } = createOrPrepareApplication(USER, {
      jobId: "job-remotive-101",
      language: "en",
    });
    application.sourceUrl = JOB_URL;

    expect(
      recordExtensionSubmission(USER, { pageUrl: `${JOB_URL}/apply` }),
    ).toEqual({ outcome: "no_match" });
    expect(
      recordExtensionSubmission(USER, {
        pageUrl: "https://jobs.lever.co/other/9999",
      }),
    ).toEqual({ outcome: "no_match" });
    expect(application.receipt).toBeFalsy();
  });

  it("refuses to guess when two approved applications share the page", () => {
    const first = approvedApplication("job-remotive-101");
    const second = approvedApplication("job-greenhouse-102");
    expect(first.id).not.toBe(second.id);

    expect(
      recordExtensionSubmission(USER, { pageUrl: `${JOB_URL}/apply` }),
    ).toEqual({ outcome: "ambiguous" });
    expect(first.receipt).toBeFalsy();
    expect(second.receipt).toBeFalsy();
  });
});
