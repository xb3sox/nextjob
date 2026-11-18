import { beforeEach, describe, expect, it } from "vitest";

import { submitApplicationPayloadSchema } from "../../../schema/nextjob";
import {
  approveApplicationForSubmission,
  createOrPrepareApplication,
  recordApplicationSubmission,
} from "../applications-service";
import { resetStoreForTesting } from "../store";

const USER = "submission-evidence-user";

/** Whether a submit payload with these extra fields is accepted. */
const parse = (fields: Record<string, string>) =>
  submitApplicationPayloadSchema.safeParse({
    applicationId: "app-1",
    hasConfirmationSignal: true,
    ...fields,
  }).success;

const approvedApplicationId = () => {
  const { application } = createOrPrepareApplication(USER, {
    jobId: "job-remotive-101",
    language: "en",
  });
  approveApplicationForSubmission(USER, { applicationId: application.id });
  return application.id;
};

describe("submission evidence", () => {
  beforeEach(() => {
    resetStoreForTesting();
  });

  it("records a submission without employer confirmation as unverified", () => {
    const applicationId = approvedApplicationId();
    // What the web app now sends when the candidate leaves the field empty.
    const application = recordApplicationSubmission(USER, {
      applicationId,
      hasConfirmationSignal: false,
    });

    expect(application.internalState).toBe("SUBMITTED_UNVERIFIED");
    expect(application.receipt?.verificationStatus).toBe(
      "SUBMITTED_UNVERIFIED",
    );
  });

  it("records the employer's confirmation verbatim as verified", () => {
    const applicationId = approvedApplicationId();
    const application = recordApplicationSubmission(USER, {
      applicationId,
      hasConfirmationSignal: true,
      confirmationText: "Your application REF-4471 was received.",
    });

    expect(application.receipt?.verificationStatus).toBe("SUBMITTED_VERIFIED");
    expect(application.receipt?.confirmationText).toBe(
      "Your application REF-4471 was received.",
    );
  });

  it("bounds the free-text evidence fields", () => {
    expect(parse({ confirmationText: "x".repeat(2000) })).toBe(true);
    expect(parse({ confirmationText: "x".repeat(2001) })).toBe(false);
    expect(parse({ confirmationCode: "x".repeat(201) })).toBe(false);
    expect(parse({ submittedUrl: "x".repeat(2049) })).toBe(false);
  });
});
