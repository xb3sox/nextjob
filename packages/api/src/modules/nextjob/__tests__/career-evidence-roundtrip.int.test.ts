import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { importCareerDocument } from "../career-service";
import { requireDurableSync } from "../db-persistence";
import { getUserStore, resetStoreForTesting } from "../store";
import { commitWorkspaceChange, runWithWorkspace } from "../workspace-context";

/**
 * Evidence must survive a reload (#437): the onboarding checklist and the
 * privacy export both read `store.evidence`, and a claim's link to the
 * document it came from is part of its audit trail. Runs only with
 * NEXTJOB_TEST_DATABASE_URL pointing at a disposable, migrated database.
 */
const TEST_DATABASE_URL = process.env.NEXTJOB_TEST_DATABASE_URL;

const resume = JSON.stringify({
  work: [
    {
      name: "Acme Corp",
      position: "Senior Engineer",
      startDate: "2021-01",
      summary: "Built the billing service in TypeScript.",
      highlights: ["Cut p95 latency by 40%"],
    },
  ],
});

describe.skipIf(!TEST_DATABASE_URL)("career evidence round trip (#437)", () => {
  let previousDatabaseUrl: string | undefined;

  beforeAll(() => {
    previousDatabaseUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = TEST_DATABASE_URL;
  });

  afterAll(() => {
    if (previousDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = previousDatabaseUrl;
    }
  });

  it("keeps the evidence record and each claim's link to it across a reload", async () => {
    const { db } = await import("@workspace/db/server");
    const { user } = await import("@workspace/db/schema");
    const { eq } = await import("@workspace/db");
    const userId = `it-${randomUUID()}`;
    await db.insert(user).values({
      id: userId,
      name: "Evidence Round Trip",
      email: `${userId}@example.test`,
      emailVerified: true,
    });

    try {
      resetStoreForTesting();
      const imported = await runWithWorkspace(userId, () =>
        commitWorkspaceChange(userId, () =>
          importCareerDocument(userId, {
            format: "json_resume",
            fileName: "cv.json",
            content: resume,
          }),
        ),
      );
      expect(imported.importedClaims.length).toBeGreaterThan(0);

      // A new request: nothing in memory, everything comes from Postgres.
      resetStoreForTesting();
      await runWithWorkspace(userId, async () => {
        const store = getUserStore(userId);

        const evidence = store.evidence.find(
          (item) => item.id === imported.evidence.id,
        );
        expect(evidence).toBeDefined();
        expect(evidence?.type).toBe("json_resume");
        expect(evidence?.title).toBe(imported.evidence.title);
        expect(evidence?.fileName).toBe("cv.json");
        expect(evidence?.contentHash).toBe(imported.evidence.contentHash);
        expect(evidence?.extractedFactCount).toBe(
          imported.evidence.extractedFactCount,
        );

        for (const original of imported.importedClaims) {
          const reloaded = store.claims.find(
            (claim) => claim.id === original.id,
          );
          expect(reloaded?.evidenceId).toBe(imported.evidence.id);
        }
      });
    } finally {
      await db.delete(user).where(eq(user.id, userId));
    }
  });

  it("never links a claim to another user's evidence, even on an id collision", async () => {
    const { db } = await import("@workspace/db/server");
    const { user, careerEvidence } = await import("@workspace/db/schema");
    const { eq } = await import("@workspace/db");
    const owner = `it-${randomUUID()}`;
    const other = `it-${randomUUID()}`;
    const sharedId = `ev-collision-${randomUUID()}`;
    for (const id of [owner, other]) {
      await db.insert(user).values({
        id,
        name: "Evidence Collision",
        email: `${id}@example.test`,
        emailVerified: true,
      });
    }

    try {
      // The owner already holds an evidence row with this id.
      await db.insert(careerEvidence).values({
        id: sharedId,
        userId: owner,
        sourceType: "manual",
        contentHash: "owner-hash",
      });

      // The other user's workspace names the same id, with a claim on it.
      resetStoreForTesting();
      await runWithWorkspace(other, async () => {
        const store = getUserStore(other);
        const imported = importCareerDocument(other, {
          format: "json_resume",
          content: resume,
        });
        // Re-point the evidence and the claims at the colliding id.
        store.evidence = store.evidence.map((item) =>
          item.id === imported.evidence.id ? { ...item, id: sharedId } : item,
        );
        for (const claim of store.claims) {
          claim.evidenceId = sharedId;
        }
        await requireDurableSync(other);
      });

      // The owner's row is untouched, and no claim of the other user links to it.
      const [row] = await db
        .select()
        .from(careerEvidence)
        .where(eq(careerEvidence.id, sharedId));
      expect(row?.userId).toBe(owner);
      expect(row?.contentHash).toBe("owner-hash");

      resetStoreForTesting();
      await runWithWorkspace(other, async () => {
        const store = getUserStore(other);
        expect(store.claims.length).toBeGreaterThan(0);
        for (const claim of store.claims) {
          expect(claim.evidenceId).toBeNull();
        }
        expect(store.evidence.some((item) => item.id === sharedId)).toBe(false);
      });
    } finally {
      await db.delete(user).where(eq(user.id, owner));
      await db.delete(user).where(eq(user.id, other));
    }
  });
});
