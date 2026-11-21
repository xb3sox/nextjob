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

  it("never honours the same Lever token twice, even with a fresh event id and a rewritten body", () => {
    // Lever signs only token + triggeredAt, so the body is not authenticated.
    // A token is random per delivery and Lever recommends refusing a reused
    // one: a captured delivery replayed with a rewritten body must not run.
    seedApplication();
    const token = "lever-token-".padEnd(48, "x");
    const original = processAtsWebhookEvent("lever", {
      id: "evt-original",
      token,
      event: "candidateStageChange",
      data: {
        company: "Acme Cloud Systems",
        position: "Senior Full-Stack Engineer",
      },
    });
    expect(original.handled).toBe(true);

    const forged = processAtsWebhookEvent("lever", {
      id: "evt-forged",
      token,
      event: "candidateHired",
      data: {
        company: "Acme Cloud Systems",
        position: "Senior Full-Stack Engineer",
      },
    });
    expect(forged.handled).toBe(false);
    expect(forged.details?.resolution).toBe("duplicate_suppressed");
  });

  it("treats two Lever deliveries with different tokens as different events", () => {
    seedApplication();
    const first = processAtsWebhookEvent("lever", {
      token: "A".repeat(48),
      event: "candidateStageChange",
      data: {
        company: "Acme Cloud Systems",
        position: "Senior Full-Stack Engineer",
      },
    });
    expect(first.handled).toBe(true);
    const second = processAtsWebhookEvent("lever", {
      token: "B".repeat(48),
      event: "candidateStageChange",
      data: {
        company: "Acme Cloud Systems",
        position: "Senior Full-Stack Engineer",
      },
    });
    expect(second.details?.resolution).not.toBe("duplicate_suppressed");
  });
});
