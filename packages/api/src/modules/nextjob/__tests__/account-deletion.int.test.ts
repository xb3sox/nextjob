import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createOrPrepareApplication } from "../applications-service";
import { captureJobFromPage } from "../jobs-service";
import { updateCandidateConsent } from "../privacy-service";
import { listAllUserStores, resetStoreForTesting } from "../store";
import { commitWorkspaceChange, runWithWorkspace } from "../workspace-context";

/**
 * Account deletion erases career data through the database (M1d): every
 * table that stores a user's rows cascades on the user row, which Better
 * Auth deletes only after the emailed confirmation. Runs only with
 * NEXTJOB_TEST_DATABASE_URL pointing at a disposable, migrated database.
 */
const TEST_DATABASE_URL = process.env.NEXTJOB_TEST_DATABASE_URL;

/** Every public table with a column naming a user, and that column. */
const userOwnedColumns = async () => {
  const { db } = await import("@workspace/db/server");
  const { sql } = await import("@workspace/db");
  const rows = await db.execute<{ table_name: string; column_name: string }>(
    sql`select table_name, column_name from information_schema.columns
        where table_schema = 'public'
          and column_name in ('user_id', 'captured_by_user_id')
          and table_name not in ('session', 'account')
        order by table_name, column_name`,
  );
  return [...rows];
};

/** Rows that still name `userId`, per table. Only non-zero counts. */
const remainingRows = async (userId: string) => {
  const { db } = await import("@workspace/db/server");
  const { sql } = await import("@workspace/db");
  const counts: Record<string, number> = {};
  for (const { table_name, column_name } of await userOwnedColumns()) {
    const [row] = await db.execute<{ count: number }>(
      sql`select count(*)::int as count from ${sql.identifier(table_name)}
          where ${sql.identifier(column_name)} = ${userId}`,
    );
    if ((row?.count ?? 0) > 0) {
      counts[`${table_name}.${column_name}`] = row!.count;
    }
  }
  return counts;
};

describe.skipIf(!TEST_DATABASE_URL)(
  "account deletion erases career data (M1d)",
  () => {
    beforeAll(() => {
      process.env.DATABASE_URL = TEST_DATABASE_URL;
    });

    afterAll(() => {
      delete process.env.DATABASE_URL;
    });

    it("leaves no row naming the user once the account row is deleted", async () => {
      const { db } = await import("@workspace/db/server");
      const { user } = await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      const userId = `it-${randomUUID()}`;
      await db.insert(user).values({
        id: userId,
        name: "Account Deletion Test",
        email: `${userId}@example.test`,
        emailVerified: true,
      });

      // A populated workspace: seeded claims, preferences and answers, a
      // private capture, an application with its timeline, and consent.
      resetStoreForTesting();
      await runWithWorkspace(userId, async () => {
        await commitWorkspaceChange(
          userId,
          () =>
            captureJobFromPage(userId, {
              url: `https://jobs.lever.co/deletion-it/${randomUUID()}`,
              title: "Senior Platform Engineer | Lever",
              text: `Senior Platform Engineer
Deletion Test Labs is hiring a Senior Platform Engineer for its core team.
Location: Remote
Required skills: TypeScript, PostgreSQL, Kubernetes`,
            }),
          { retryOnConflict: false },
        );
        await commitWorkspaceChange(userId, () =>
          createOrPrepareApplication(userId, {
            jobId: "job-remotive-101",
            language: "en",
          }),
        );
      });
      await updateCandidateConsent(userId, {
        dataProcessingConsent: true,
        aiAnalysisConsent: true,
        autoApplyConsent: false,
      });

      // Durable mode keeps no workspace between requests: nothing in this
      // process can serve the account once its rows are gone, even without
      // the in-process deletion signal (another instance deleting it).
      expect(listAllUserStores().some((store) => store.userId === userId)).toBe(
        false,
      );

      const before = await remainingRows(userId);
      // Enough tables populated for the check to mean something.
      expect(Object.keys(before).length).toBeGreaterThanOrEqual(6);

      // What Better Auth does when the emailed deletion link is confirmed.
      await db.delete(user).where(eq(user.id, userId));

      expect(await remainingRows(userId)).toEqual({});
    });
  },
);
