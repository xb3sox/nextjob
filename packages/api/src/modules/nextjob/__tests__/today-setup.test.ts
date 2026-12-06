import { beforeEach, describe, expect, it } from "vitest";

import { getUserStore, resetStoreForTesting } from "../store";
import { getTodaySetup } from "../today-service";

const USER = "today-setup-user";
const SEEDED = "today-setup-seeded";

const emptyWorkspace = () => {
  const store = getUserStore(USER);
  store.applications.length = 0;
  store.claims.length = 0;
  store.evidence.length = 0;
  store.preferences.targetRoles = [];
  return store;
};

beforeEach(() => {
  resetStoreForTesting();
});

describe("Today setup", () => {
  it("shows every step, none done, on a fresh workspace", () => {
    emptyWorkspace();
    expect(getTodaySetup(USER)).toEqual({
      kind: "setup",
      steps: [
        { id: "import", isDone: false },
        { id: "review", isDone: false },
        { id: "preferences", isDone: false },
        { id: "application", isDone: false },
      ],
    });
  });

  it("marks the steps the candidate has done", () => {
    const store = emptyWorkspace();
    const seeded = getUserStore(SEEDED);
    store.evidence.push(seeded.evidence[0]!);
    store.preferences.targetRoles = ["Engineer"];
    store.claims.push({
      ...seeded.claims[0]!,
      verificationStatus: "unverified",
    });
    expect(getTodaySetup(USER)?.steps).toEqual([
      { id: "import", isDone: true },
      { id: "review", isDone: false },
      { id: "preferences", isDone: true },
      { id: "application", isDone: false },
    ]);
  });

  it("is gone once a claim is verified", () => {
    const store = emptyWorkspace();
    const seeded = getUserStore(SEEDED);
    store.claims.push({ ...seeded.claims[0]!, verificationStatus: "verified" });
    expect(getTodaySetup(USER)).toBeNull();
  });
});
