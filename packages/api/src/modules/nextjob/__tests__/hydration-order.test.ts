import { beforeEach, describe, expect, it, vi } from "vitest";

import { careerProfile, user } from "@workspace/db/schema";

const recorded = vi.hoisted(() => ({
  /** Each queried table, with whether the profile read had finished by then. */
  queries: [] as { table: unknown; profileDone: boolean }[],
  profileDone: false,
  profileTable: undefined as unknown,
}));

/** A query result that resolves to no rows, like drizzle's builder does. */
const rows = (table: unknown) => {
  const isProfile = table === recorded.profileTable;
  const result = new Promise<unknown[]>((resolve) => {
    // The profile read is slow, so a read issued in parallel would start
    // while it is still pending.
    setTimeout(
      () => {
        if (isProfile) recorded.profileDone = true;
        // The account exists, so the deleted-account check passes.
        resolve(table === user ? [{ id: "hydration-order-user" }] : []);
      },
      isProfile ? 20 : 0,
    );
  });
  const builder = {
    where: () => builder,
    orderBy: () => builder,
    // eslint-disable-next-line unicorn/no-thenable -- mimics drizzle's builder
    then: result.then.bind(result),
  };
  return builder;
};

vi.mock("@workspace/db/server", () => ({
  db: {
    select: () => ({
      from: (table: unknown) => {
        recorded.queries.push({ table, profileDone: recorded.profileDone });
        return rows(table);
      },
    }),
  },
}));

const { hydrateWorkspaceFromPostgres } = await import("../db-persistence");
const { resetStoreForTesting } = await import("../store");

describe("workspace hydration read order", () => {
  beforeEach(() => {
    process.env.DATABASE_URL = "postgres://test.invalid/none";
    resetStoreForTesting();
    recorded.queries.length = 0;
    recorded.profileDone = false;
    recorded.profileTable = careerProfile;
  });

  it("reads the workspace version before any other table", async () => {
    await hydrateWorkspaceFromPostgres("hydration-order-user");

    // The version row decides whether a later save may proceed. Every other
    // read must start after it has finished: a commit that lands between a
    // data read and a later version read would otherwise be invisible to the
    // data but already counted in the version, and the save that follows
    // would delete that commit's rows as "absent".
    expect(recorded.queries.length).toBeGreaterThan(1);
    expect(recorded.queries[0]?.table).toBe(careerProfile);
    // The account check is not workspace data and may run beside it.
    const early = recorded.queries
      .slice(1)
      .filter((query) => query.table !== user && !query.profileDone);
    expect(early).toHaveLength(0);
  });
});
