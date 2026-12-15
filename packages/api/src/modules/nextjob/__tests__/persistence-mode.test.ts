import { afterEach, describe, expect, it, vi } from "vitest";

import { runDailyDigest } from "../digest-service";
import { isDurableMode } from "../persistence-mode";
import { getUserStore, resetStoreForTesting } from "../store";
import { loadWorkspaceStore } from "../workspace-context";

describe("persistence mode (#514)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetStoreForTesting();
  });

  it("is durable whenever DATABASE_URL is set", () => {
    vi.stubEnv("DATABASE_URL", "postgres://unused");
    vi.stubEnv("NODE_ENV", "production");
    expect(isDurableMode()).toBe(true);
  });

  it("allows the in-memory store only under the test runner", () => {
    vi.stubEnv("DATABASE_URL", "");
    expect(isDurableMode()).toBe(false);
  });

  it("reports a failed durable digest enumeration instead of reading process stores", async () => {
    // A process store a test-only run would have sent to.
    getUserStore("process-only-user");
    vi.stubEnv("DATABASE_URL", "not-a-valid-postgres-url");

    const result = await runDailyDigest();

    expect(result).toEqual({ sent: 0, skipped: 0, errors: 1 });
  });

  it.each(["production", "development", "staging", undefined])(
    "refuses the in-memory store outside tests (NODE_ENV=%s)",
    async (nodeEnv) => {
      vi.stubEnv("DATABASE_URL", "");
      vi.stubEnv("NODE_ENV", nodeEnv);
      expect(() => isDurableMode()).toThrow(/DATABASE_URL/);
      expect(() => getUserStore("no-db-user")).toThrow(/DATABASE_URL/);
      await expect(loadWorkspaceStore("no-db-user")).rejects.toThrow(
        /DATABASE_URL/,
      );
    },
  );
});
