import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HttpStatusCode } from "@workspace/shared/constants";
import { getStatusCode, HttpException } from "@workspace/shared/utils";

import { WORKSPACE_CONFLICT_CODE } from "../db-persistence";
import {
  createFreshUserStore,
  getUserStore,
  resetStoreForTesting,
  runInWorkspaceScope,
} from "../store";
import { commitWorkspaceChange } from "../workspace-context";

const sync = vi.hoisted(() => ({
  outcomes: [] as ("ok" | "conflict" | "down")[],
  calls: 0,
}));

const conflictError = () =>
  new HttpException(409, {
    code: "error.workspaceConflict",
    message: "Your workspace changed on another device or tab.",
  });

// The durable write and the hydration are the PostgreSQL boundary; the
// conflict detection and the retry logic under test stay real.
vi.mock("../db-persistence", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../db-persistence")>();
  const store = await import("../store");
  return {
    ...actual,
    hydrateWorkspaceFromPostgres: vi.fn<(userId: string) => Promise<void>>(
      async (userId) => {
        store.getUserStore(userId).postgresHydrated = true;
      },
    ),
    requireDurableSync: vi.fn<() => Promise<void>>(async () => {
      sync.calls += 1;
      const outcome = sync.outcomes.shift() ?? "ok";
      if (outcome === "conflict") throw conflictError();
      if (outcome === "down") throw new Error("database unavailable");
    }),
  };
});

const userId = "commit-change-user";

/** Runs `fn` in a scope whose store is a fresh copy, as a request would. */
const inRequestScope = <T>(fn: () => Promise<T>) =>
  runInWorkspaceScope({ userId, store: createFreshUserStore(userId) }, fn);

describe("commitWorkspaceChange (M1b)", () => {
  const savedDatabaseUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    resetStoreForTesting();
    sync.outcomes = [];
    sync.calls = 0;
    // Durable mode, so a retry hydrates a fresh store (mocked above).
    process.env.DATABASE_URL = "postgres://mocked-for-commit-tests";
  });

  afterEach(() => {
    if (savedDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = savedDatabaseUrl;
  });

  it("commits once when nobody else wrote in between", async () => {
    const mutate = vi.fn<() => string>(() => "done");

    const result = await inRequestScope(() =>
      commitWorkspaceChange(userId, mutate),
    );

    expect(result).toBe("done");
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(sync.calls).toBe(1);
  });

  it("re-applies the change once on a fresh workspace after a conflict", async () => {
    sync.outcomes = ["conflict", "ok"];
    const storesSeen: unknown[] = [];

    const result = await inRequestScope(() =>
      commitWorkspaceChange(userId, () => {
        storesSeen.push(getUserStore(userId));
        return storesSeen.length;
      }),
    );

    expect(result).toBe(2);
    expect(sync.calls).toBe(2);
    expect(storesSeen).toHaveLength(2);
    // The retry ran against a newly hydrated store, not the stale copy.
    expect(storesSeen[1]).not.toBe(storesSeen[0]);
  });

  it("returns 409 when the retry loses again", async () => {
    sync.outcomes = ["conflict", "conflict"];

    let error: unknown;
    try {
      await inRequestScope(() => commitWorkspaceChange(userId, () => "x"));
    } catch (err) {
      error = err;
    }

    expect(getStatusCode(error)).toBe(HttpStatusCode.CONFLICT);
    expect((error as HttpException).code).toBe(WORKSPACE_CONFLICT_CODE);
    expect(sync.calls).toBe(2);
  });

  it("never re-runs a mutation marked as non-retryable", async () => {
    sync.outcomes = ["conflict"];
    const mutate = vi.fn<() => string>(() => "paid call");

    await expect(
      inRequestScope(() =>
        commitWorkspaceChange(userId, mutate, { retryOnConflict: false }),
      ),
    ).rejects.toMatchObject({ code: WORKSPACE_CONFLICT_CODE });
    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it("does not retry errors other than a conflict", async () => {
    sync.outcomes = ["down"];
    const mutate = vi.fn<() => string>(() => "x");

    await expect(
      inRequestScope(() => commitWorkspaceChange(userId, mutate)),
    ).rejects.toThrow("database unavailable");
    expect(mutate).toHaveBeenCalledTimes(1);
  });
});
