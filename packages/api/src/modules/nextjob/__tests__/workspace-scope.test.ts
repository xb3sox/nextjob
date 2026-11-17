import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { HttpStatusCode } from "@workspace/shared/constants";
import { getStatusCode, HttpException } from "@workspace/shared/utils";

import {
  createFreshUserStore,
  getActiveWorkspaceScope,
  getUserStore,
  listAllUserStores,
  resetStoreForTesting,
  runInWorkspaceScope,
} from "../store";
import { runWithWorkspace } from "../workspace-context";

const ENV_KEYS = ["DATABASE_URL", "NODE_ENV"] as const;

describe("request-scoped workspace (M1a)", () => {
  const saved: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

  beforeEach(() => {
    resetStoreForTesting();
    for (const key of ENV_KEYS) saved[key] = process.env[key];
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it("serves the scope's own store to every getUserStore call inside it", () => {
    const store = createFreshUserStore("scope-user");
    const seen = runInWorkspaceScope({ userId: "scope-user", store }, () =>
      getUserStore("scope-user"),
    );
    expect(seen).toBe(store);
    // The scope's store never leaks into the process map.
    expect(listAllUserStores()).not.toContain(store);
  });

  it("refuses another user's store inside a scope", () => {
    const store = createFreshUserStore("scope-owner");
    let error: unknown;
    runInWorkspaceScope({ userId: "scope-owner", store }, () => {
      try {
        getUserStore("someone-else");
      } catch (err) {
        error = err;
      }
    });
    expect(error).toBeInstanceOf(HttpException);
    expect(getStatusCode(error)).toBe(HttpStatusCode.FORBIDDEN);
  });

  it("refuses unscoped access when a database is configured outside tests", () => {
    process.env.DATABASE_URL = "postgres://unused";
    process.env.NODE_ENV = "production";
    expect(() => getUserStore("unscoped-user")).toThrow(/runWithWorkspace/);
  });

  it("falls back to the process store in tests and in-memory mode", () => {
    delete process.env.DATABASE_URL;
    const first = getUserStore("memory-user");
    expect(getUserStore("memory-user")).toBe(first);
  });

  it("uses the process store as the scope in in-memory mode", async () => {
    delete process.env.DATABASE_URL;
    const processStore = getUserStore("memory-scope-user");
    const seen = await runWithWorkspace("memory-scope-user", async () =>
      getUserStore("memory-scope-user"),
    );
    expect(seen).toBe(processStore);
  });

  it("fails closed with 503 when the workspace cannot be hydrated", async () => {
    process.env.DATABASE_URL = "not-a-valid-postgres-url";
    let ran = false;
    let error: unknown;
    try {
      await runWithWorkspace("hydrate-fails-user", async () => {
        ran = true;
      });
    } catch (err) {
      error = err;
    }
    expect(ran).toBe(false);
    expect(getStatusCode(error)).toBe(HttpStatusCode.SERVICE_UNAVAILABLE);
    expect((error as HttpException).code).toBe("error.persistenceUnavailable");
  });

  it("reuses the active scope for nested calls on the same user", async () => {
    delete process.env.DATABASE_URL;
    await runWithWorkspace("nested-user", async () => {
      const outer = getActiveWorkspaceScope();
      await runWithWorkspace("nested-user", async () => {
        expect(getActiveWorkspaceScope()).toBe(outer);
      });
    });
  });
});
