import { beforeEach, describe, expect, it } from "vitest";

import { approveApplicationsBatchPayloadSchema } from "../../../schema/nextjob";
import {
  approveApplicationsBatch,
  createOrPrepareApplication,
} from "../applications-service";
import { getUserStore, resetStoreForTesting } from "../store";

const userA = "user-alice-001";
const userB = "user-bob-002";

const parse = (
  items: { applicationId: string; payloadHash: string }[],
): boolean =>
  approveApplicationsBatchPayloadSchema.safeParse({ items }).success;

const prepare = (userId: string, jobId: string) => {
  const store = getUserStore(userId);
  const app = createOrPrepareApplication(userId, {
    jobId,
    language: "en",
  }).application;
  const doc = store.tailoredDocuments.find(
    (d) => d.id === app.tailoredDocumentId,
  );
  if (!doc) throw new Error("test document missing");
  return { app, doc };
};

describe("Batch approval", () => {
  beforeEach(() => {
    resetStoreForTesting();
  });

  it("approves each item bound to its own payload hash and approval receipt", () => {
    const first = prepare(userA, "job-remotive-101");
    const second = prepare(userA, "job-greenhouse-102");
    expect(first.doc.payloadHash).not.toBe(second.doc.payloadHash);

    const { results } = approveApplicationsBatch(userA, {
      items: [
        { applicationId: first.app.id, payloadHash: first.doc.payloadHash },
        { applicationId: second.app.id, payloadHash: second.doc.payloadHash },
      ],
    });

    expect(results).toHaveLength(2);
    for (const [index, item] of [first, second].entries()) {
      const result = results[index];
      expect(result?.status).toBe("approved");
      expect(result?.applicationId).toBe(item.app.id);
      expect(result?.receipt?.payloadHash).toBe(item.doc.payloadHash);
      expect(result?.receipt?.eventId).toMatch(/^evt/);
    }
    expect(results[0]?.receipt?.eventId).not.toBe(results[1]?.receipt?.eventId);

    const store = getUserStore(userA);
    for (const item of [first, second]) {
      const app = store.applications.find((a) => a.id === item.app.id);
      expect(app?.uiStatus).toBe("Ready");
      expect(app?.approvedPayloadHash).toBe(item.doc.payloadHash);
      expect(app?.events[0]?.reason).toContain(
        item.doc.payloadHash.slice(0, 16),
      );
    }
  });

  it("rejects an item whose shown payload hash is stale without blocking the rest", () => {
    const first = prepare(userA, "job-remotive-101");
    const second = prepare(userA, "job-greenhouse-102");

    const { results } = approveApplicationsBatch(userA, {
      items: [
        { applicationId: first.app.id, payloadHash: "0".repeat(64) },
        { applicationId: second.app.id, payloadHash: second.doc.payloadHash },
      ],
    });

    expect(results[0]).toMatchObject({
      applicationId: first.app.id,
      status: "rejected",
      reason: "payload_changed",
      receipt: null,
    });
    expect(results[1]?.status).toBe("approved");
    const store = getUserStore(userA);
    expect(
      store.applications.find((a) => a.id === first.app.id)?.uiStatus,
    ).toBe("Needs Approval");
  });

  it("rejects items that are not awaiting approval or not owned", () => {
    const own = prepare(userA, "job-remotive-101");
    const other = prepare(userB, "job-remotive-101");
    approveApplicationsBatch(userA, {
      items: [{ applicationId: own.app.id, payloadHash: own.doc.payloadHash }],
    });

    const { results } = approveApplicationsBatch(userA, {
      items: [
        { applicationId: own.app.id, payloadHash: own.doc.payloadHash },
        { applicationId: other.app.id, payloadHash: other.doc.payloadHash },
      ],
    });

    expect(results.map((r) => r.reason)).toEqual(["not_awaiting", "not_found"]);
    expect(
      getUserStore(userB).applications.find((a) => a.id === other.app.id)
        ?.uiStatus,
    ).toBe("Needs Approval");
  });

  it("schema rejects an empty, oversized or duplicate batch", () => {
    const hash = "a".repeat(64);
    expect(parse([])).toBe(false);
    expect(
      parse(
        Array.from({ length: 26 }, (_, i) => ({
          applicationId: `app-${i}`,
          payloadHash: hash,
        })),
      ),
    ).toBe(false);
    expect(
      parse([
        { applicationId: "app-1", payloadHash: hash },
        { applicationId: "app-1", payloadHash: hash },
      ]),
    ).toBe(false);
    expect(parse([{ applicationId: "app-1", payloadHash: hash }])).toBe(true);
  });
});
