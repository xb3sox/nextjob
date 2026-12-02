import { beforeEach, describe, expect, it } from "vitest";

import { saveApplicationReply } from "../application-replies";
import { createOrPrepareApplication } from "../applications-service";
import { resetStoreForTesting } from "../store";
import {
  processAtsWebhookEvent,
  resetWebhookDedupForTesting,
} from "../webhook-service";

const seedApplication = () => {
  const app = createOrPrepareApplication("identity-user", {
    jobId: "job-remotive-101",
    language: "en",
  }).application;
  saveApplicationReply(app.userId, {
    action: "associate",
    applicationId: app.id,
    association: { provider: "lever", externalId: "synthetic-opportunity" },
  });
  return app;
};

describe("webhook delivery identity", () => {
  beforeEach(() => {
    resetStoreForTesting();
    resetWebhookDedupForTesting();
  });

  it("treats a re-serialized retry of the same event as a duplicate", () => {
    const app = seedApplication();
    const first = processAtsWebhookEvent(
      "lever",
      {
        event: "candidateStageChange",
        signature: "first-attempt-signature",
        applicationId: app.id,
        data: {
          opportunityId: "synthetic-opportunity",
          company: "Acme Cloud Systems",
          position: "Senior Full-Stack Engineer",
        },
      },
      true,
    );
    expect(first.handled).toBe(true);

    // Same event: keys in another order and a fresh signature.
    const retry = processAtsWebhookEvent(
      "lever",
      {
        applicationId: app.id,
        data: {
          opportunityId: "synthetic-opportunity",
          position: "Senior Full-Stack Engineer",
          company: "Acme Cloud Systems",
        },
        signature: "retry-signature",
        event: "candidateStageChange",
      },
      true,
    );
    expect(retry.handled).toBe(false);
    expect(retry.details?.resolution).toBe("duplicate_suppressed");
  });

  it("uses the provider event id when the payload carries one", () => {
    const app = seedApplication();
    const delivery = {
      id: "event-123",
      applicationId: app.id,
      event: "candidateStageChange",
      data: { opportunityId: "synthetic-opportunity" },
    };
    expect(processAtsWebhookEvent("lever", delivery, true).handled).toBe(true);
    expect(
      processAtsWebhookEvent("lever", { ...delivery, note: "redelivery" }, true)
        .details?.resolution,
    ).toBe("duplicate_suppressed");
  });

  it("never honours the same Lever token twice, even with a fresh event id and a rewritten body", () => {
    // Lever signs only token + triggeredAt, so the body is not authenticated.
    // A token is random per delivery and Lever recommends refusing a reused
    // one: a captured delivery replayed with a rewritten body must not run.
    const app = seedApplication();
    const token = "lever-token-".padEnd(48, "x");
    const original = processAtsWebhookEvent("lever", {
      id: "evt-original",
      token,
      event: "candidateStageChange",
      applicationId: app.id,
      data: {
        opportunityId: "synthetic-opportunity",
        company: "Acme Cloud Systems",
        position: "Senior Full-Stack Engineer",
      },
    });
    expect(original.handled).toBe(false);

    const forged = processAtsWebhookEvent("lever", {
      id: "evt-forged",
      token,
      event: "candidateHired",
      applicationId: app.id,
      data: {
        opportunityId: "synthetic-opportunity",
        company: "Acme Cloud Systems",
        position: "Senior Full-Stack Engineer",
      },
    });
    expect(forged.handled).toBe(false);
    expect(forged.details?.resolution).toBe("duplicate_suppressed");
  });

  it("treats two Lever deliveries with different tokens as different events", () => {
    const app = seedApplication();
    const first = processAtsWebhookEvent(
      "lever",
      {
        token: "A".repeat(48),
        event: "candidateStageChange",
        applicationId: app.id,
        data: {
          opportunityId: "synthetic-opportunity",
          company: "Acme Cloud Systems",
          position: "Senior Full-Stack Engineer",
        },
      },
      true,
    );
    expect(first.handled).toBe(true);
    const second = processAtsWebhookEvent(
      "lever",
      {
        token: "B".repeat(48),
        event: "candidateStageChange",
        applicationId: app.id,
        data: {
          opportunityId: "synthetic-opportunity",
          company: "Acme Cloud Systems",
          position: "Senior Full-Stack Engineer",
        },
      },
      true,
    );
    expect(second.handled).toBe(true);
    expect(second.details?.resolution).not.toBe("duplicate_suppressed");
  });
});
