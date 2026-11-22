import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { importCareerDocument } from "../career-service";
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
  beforeAll(() => {
    process.env.DATABASE_URL = TEST_DATABASE_URL;
  });

  afterAll(() => {
    delete process.env.DATABASE_URL;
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
});
