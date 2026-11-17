import { beforeEach, describe, expect, it } from "vitest";

import { createOrPrepareApplication } from "../applications-service";
import { resetStoreForTesting } from "../store";
import {
  processAtsWebhookEvent,
  resetWebhookDedupForTesting,
} from "../webhook-service";

const seedApplication = () =>
  createOrPrepareApplication("webhook-identity-user", {
    jobId: "job-remotive-101",
    language: "en",
  }).application;

/** A Lever delivery that carries the provider's own event id. */
const payload = (company: string) => ({
  id: "lever-event-123",
  event: "candidateStageChange",
  data: { company, position: "Senior Full-Stack Engineer" },
});

describe("webhook delivery identity", () => {
  beforeEach(() => {
    resetStoreForTesting();
    resetWebhookDedupForTesting();
  });

  it("treats a re-serialized retry of the same event as a duplicate", () => {
    seedApplication();
    const first = processAtsWebhookEvent("lever", {
      event: "candidateStageChange",
      signature: "first-attempt-signature",
      data: {
        company: "Acme Cloud Systems",
        position: "Senior Full-Stack Engineer",
      },
    });
    expect(first.handled).toBe(true);

    // Same event: keys in another order and a fresh signature.
    const retry = processAtsWebhookEvent("lever", {
      data: {
        position: "Senior Full-Stack Engineer",
        company: "Acme Cloud Systems",
      },
      signature: "retry-signature",
      event: "candidateStageChange",
    });
    expect(retry.handled).toBe(false);
    expect(retry.details?.resolution).toBe("duplicate_suppressed");
  });

  it("uses the provider event id when the payload carries one", () => {
    seedApplication();
    expect(
      processAtsWebhookEvent("lever", payload("Acme Cloud Systems")).handled,
    ).toBe(true);
    // Same provider event id: the same event, even if a field differs.
    expect(
      processAtsWebhookEvent("lever", payload("Acme Cloud Systems Inc")).details
        ?.resolution,
    ).toBe("duplicate_suppressed");
  });
});
