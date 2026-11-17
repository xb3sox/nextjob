import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createFreshUserStore,
  getGlobalJobCatalog,
  listUnpersistedJobListings,
  resetStoreForTesting,
  SEED_JOB_IDS,
} from "../store";

describe("sample data in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetStoreForTesting();
  });

  it("starts with sample listings and claims outside production", () => {
    resetStoreForTesting();
    expect(getGlobalJobCatalog().map((job) => job.id)).toEqual(
      expect.arrayContaining([...SEED_JOB_IDS]),
    );
    expect(createFreshUserStore("dev-user").claims.length).toBeGreaterThan(0);
  });

  it("starts with no sample listings or claims, so a sync writes none", () => {
    vi.stubEnv("NODE_ENV", "production");
    resetStoreForTesting();

    expect(getGlobalJobCatalog()).toEqual([]);
    expect(listUnpersistedJobListings()).toEqual([]);
    const store = createFreshUserStore("prod-user");
    expect(store.claims).toEqual([]);
    expect([...store.savedJobIds]).toEqual([]);
  });
});
