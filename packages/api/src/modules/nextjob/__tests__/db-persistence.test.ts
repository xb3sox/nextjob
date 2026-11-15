import { afterEach, describe, expect, it } from "vitest";

import { HttpStatusCode } from "@workspace/shared/constants";
import { getStatusCode, HttpException } from "@workspace/shared/utils";

import { requireDurableSync } from "../db-persistence";

describe("Postgres durability gate (QT-04)", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;

  afterEach(() => {
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });

  it("resolves in the in-memory dev mode (no DATABASE_URL): fallback is intentional there", async () => {
    delete process.env.DATABASE_URL;

    await expect(
      requireDurableSync("durability-user-memory"),
    ).resolves.toBeUndefined();
  });

  it("throws 503 error.persistenceUnavailable when DATABASE_URL is set but the write cannot be persisted", async () => {
    // Invalid URL makes `postgres()` fail fast at client construction, which
    // the sync's catch converts into a `in_memory_fallback` summary — the
    // exact condition the gate must not silently ignore.
    process.env.DATABASE_URL = "not-a-valid-postgres-url";

    let error: unknown;
    try {
      await requireDurableSync("durability-user-db-down");
    } catch (err) {
      error = err;
    }

    expect(error).toBeInstanceOf(HttpException);
    expect(getStatusCode(error)).toBe(HttpStatusCode.SERVICE_UNAVAILABLE);
    expect((error as HttpException).code).toBe("error.persistenceUnavailable");
  });
});
