import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { saveApplicationReply } from "../application-replies";
import { createOrPrepareApplication } from "../applications-service";
import { getUserStore, resetStoreForTesting } from "../store";
import {
  processAtsWebhookEventDurably,
  resetWebhookDedupForTesting,
} from "../webhook-service";

const persistence = vi.hoisted(() => ({
  owners: [] as string[],
  syncedOwners: [] as string[],
  failSync: false,
  /** Owners who have not consented to data processing. */
  withoutConsent: new Set<string>(),
}));

// Consent is stored in PostgreSQL too: owners consent unless listed.
vi.mock("../privacy-service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../privacy-service")>();
  return {
    ...actual,
    getCandidateConsent: vi.fn<
      (userId: string) => ReturnType<typeof actual.getCandidateConsent>
    >(async (userId) => ({
      userId,
      dataProcessingConsent: !persistence.withoutConsent.has(userId),
      aiAnalysisConsent: false,
      autoApplyConsent: false,
      hasChosen: true,
      updatedAt: new Date().toISOString(),
    })),
  };
});

// Owner lookup and the durable write are the PostgreSQL boundary; replace
// only those and keep the real resolution and scoping logic.
vi.mock("../db-persistence", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../db-persistence")>();
  return {
    ...actual,
    findWebhookCandidateOwnersInPostgres: vi.fn<() => Promise<string[]>>(
      async () => persistence.owners,
    ),
    requireDurableSync: vi.fn<(userId: string) => Promise<void>>(
      async (userId) => {
        if (persistence.failSync) {
          throw new Error("database unavailable");
        }
        persistence.syncedOwners.push(userId);
      },
    ),
  };
});

// Workspaces come from the process stores instead of a PostgreSQL hydration;
// the scope semantics (one user's store per scope) stay real.
vi.mock("../workspace-context", async () => {
  const store = await import("../store");
  return {
    loadWorkspaceStore: async (userId: string) =>
      store.getProcessUserStore(userId),
    runWithWorkspace: async <T>(userId: string, fn: () => Promise<T>) =>
      store.runInWorkspaceScope(
        { userId, store: store.getProcessUserStore(userId) },
        fn,
      ),
  };
});

const rejectionWebhook = {
  event: "candidateRejected",
  data: {
    company: "Acme Cloud Systems",
    position: "Senior Full-Stack Engineer",
  },
};

const seedApplication = (userId: string) => {
  const application = createOrPrepareApplication(userId, {
    jobId: "job-remotive-101",
    language: "en",
  }).application;
  saveApplicationReply(userId, {
    action: "associate",
    applicationId: application.id,
    association: { provider: "greenhouse", externalId: "8274" },
  });
  return application;
};
const mappedRejection = (id: string) => ({
  action: "reject_candidate",
  applicationId: id,
  payload: { application: { id: 8274 } },
});

const statusOf = (userId: string, applicationId: string) =>
  getUserStore(userId).applications.find((app) => app.id === applicationId)
    ?.uiStatus;

describe("durable ATS webhook processing (M1a)", () => {
  const savedDatabaseUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    resetStoreForTesting();
    resetWebhookDedupForTesting();
    persistence.owners = [];
    persistence.syncedOwners = [];
    persistence.failSync = false;
    persistence.withoutConsent.clear();
    process.env.DATABASE_URL = "postgres://mocked-for-webhook-tests";
  });

  afterEach(() => {
    if (savedDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = savedDatabaseUrl;
  });

  it("applies and persists the event when exactly one application matches", async () => {
    const application = seedApplication("webhook-owner-a");
    persistence.owners = ["webhook-owner-a"];

    const result = await processAtsWebhookEventDurably(
      "greenhouse",
      mappedRejection(application.id),
    );

    expect(result.handled).toBe(true);
    expect(persistence.syncedOwners).toEqual(["webhook-owner-a"]);
    expect(statusOf("webhook-owner-a", application.id)).toBe("Rejected");
  });

  it("leaves an owner who has not consented untouched", async () => {
    const application = seedApplication("webhook-owner-a");
    persistence.owners = ["webhook-owner-a"];
    persistence.withoutConsent.add("webhook-owner-a");

    const result = await processAtsWebhookEventDurably(
      "greenhouse",
      mappedRejection(application.id),
    );

    expect(result.handled).toBe(false);
    expect(persistence.syncedOwners).toEqual([]);
    expect(statusOf("webhook-owner-a", application.id)).not.toBe("Rejected");
  });

  it("does not attribute to a consenting owner while a non-consenting one also matches", async () => {
    const appA = seedApplication("webhook-owner-a");
    seedApplication("webhook-owner-b");
    persistence.owners = ["webhook-owner-a", "webhook-owner-b"];
    persistence.withoutConsent.add("webhook-owner-b");

    const result = await processAtsWebhookEventDurably(
      "greenhouse",
      mappedRejection(appA.id),
    );

    expect(result.handled).toBe(false);
    expect(statusOf("webhook-owner-a", appA.id)).not.toBe("Rejected");
  });

  it("does nothing when two owners each have a matching application", async () => {
    const appA = seedApplication("webhook-owner-a");
    const appB = seedApplication("webhook-owner-b");
    persistence.owners = ["webhook-owner-a", "webhook-owner-b"];

    const result = await processAtsWebhookEventDurably(
      "lever",
      rejectionWebhook,
    );

    expect(result.handled).toBe(false);
    expect(persistence.syncedOwners).toEqual([]);
    expect(statusOf("webhook-owner-a", appA.id)).not.toBe("Rejected");
    expect(statusOf("webhook-owner-b", appB.id)).not.toBe("Rejected");
  });

  it("counts every match: two in one workspace plus one elsewhere is ambiguous", async () => {
    const appA = seedApplication("webhook-owner-a");
    getUserStore("webhook-owner-a").applications.push({
      ...appA,
      id: `${appA.id}-second`,
    });
    const appB = seedApplication("webhook-owner-b");
    persistence.owners = ["webhook-owner-a", "webhook-owner-b"];

    const result = await processAtsWebhookEventDurably(
      "lever",
      rejectionWebhook,
    );

    expect(result.handled).toBe(false);
    expect(statusOf("webhook-owner-b", appB.id)).not.toBe("Rejected");
  });

  it("does nothing when more owners match than one webhook may inspect", async () => {
    persistence.owners = Array.from({ length: 6 }, (_, i) => {
      seedApplication(`webhook-crowd-${i}`);
      return `webhook-crowd-${i}`;
    });

    const result = await processAtsWebhookEventDurably(
      "lever",
      rejectionWebhook,
    );

    expect(result.handled).toBe(false);
    expect(persistence.syncedOwners).toEqual([]);
  });

  it("lets a provider retry apply an event whose write failed", async () => {
    const original = seedApplication("webhook-owner-a");
    persistence.owners = ["webhook-owner-a"];
    persistence.failSync = true;

    await expect(
      processAtsWebhookEventDurably("greenhouse", mappedRejection(original.id)),
    ).rejects.toThrow("database unavailable");

    // The failed attempt mutated only the request's copy; a real retry
    // re-hydrates. Reset the process store to model that.
    resetStoreForTesting();
    const retried = seedApplication("webhook-owner-a");
    retried.id = original.id;
    persistence.failSync = false;

    const result = await processAtsWebhookEventDurably(
      "greenhouse",
      mappedRejection(original.id),
    );

    expect(result.handled).toBe(true);
    expect(result.details?.resolution).not.toBe("duplicate_suppressed");
    expect(statusOf("webhook-owner-a", retried.id)).toBe("Rejected");
  });
});
