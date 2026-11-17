import { beforeEach, describe, expect, it } from "vitest";

import {
  approveApplicationForSubmission,
  createOrPrepareApplication,
  recordApplicationSubmission,
} from "../applications-service";
import { getUserStore, resetStoreForTesting } from "../store";

const USER = "missing-document-user";

describe("submitting an application whose document is gone", () => {
  beforeEach(() => {
    resetStoreForTesting();
  });

  it("refuses instead of trusting the stored approval", () => {
    const { application } = createOrPrepareApplication(USER, {
      jobId: "job-remotive-101",
      language: "en",
    });
    approveApplicationForSubmission(USER, { applicationId: application.id });
    expect(application.tailoredDocumentId).toBeTruthy();

    // The approved document is no longer served (erased, or a sample-data
    // document hidden in production).
    const store = getUserStore(USER);
    store.tailoredDocuments = store.tailoredDocuments.filter(
      (doc) => doc.id !== application.tailoredDocumentId,
    );

    expect(() =>
      recordApplicationSubmission(USER, {
        applicationId: application.id,
        hasConfirmationSignal: true,
        confirmationCode: "CONF-123",
      }),
    ).toThrow(/no longer available/i);
  });

  it("refuses when the document link was cleared", () => {
    const { application } = createOrPrepareApplication(USER, {
      jobId: "job-remotive-101",
      language: "en",
    });
    approveApplicationForSubmission(USER, { applicationId: application.id });

    // job_application.document_id is ON DELETE SET NULL: the approval hash
    // and state survive a deleted document, the link does not.
    application.tailoredDocumentId = null;

    expect(() =>
      recordApplicationSubmission(USER, {
        applicationId: application.id,
        hasConfirmationSignal: true,
        confirmationCode: "CONF-456",
      }),
    ).toThrow(/no longer available/i);
  });
});
