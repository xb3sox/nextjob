import { beforeEach, describe, expect, it } from "vitest";

import {
  ensureDataProcessingConsent,
  updateCandidateConsent,
} from "../privacy-service";
import { resetStoreForTesting } from "../store";

const USER_A = "user-a";

beforeEach(() => {
  resetStoreProcessingConsent();
});

function resetStoreProcessingConsent() {
  resetStoreForTesting();
}

describe("Consent enforcement: dataProcessingConsent gate (§4 blocker)", () => {
  it("passes when consent is granted", async () => {
    await updateCandidateConsent(USER_A, { dataProcessingConsent: true });
    await expect(ensureDataProcessingConsent(USER_A)).resolves.toBeUndefined();
  });

  it("fails closed for a user who never chose (consent denied by default)", async () => {
    await expect(
      ensureDataProcessingConsent("user-never-chose"),
    ).rejects.toMatchObject({
      status: 403,
      code: "error.consentRequired",
    });
  });

  it("throws 403 error.consentRequired when consent is revoked", async () => {
    await updateCandidateConsent(USER_A, { dataProcessingConsent: false });

    let caught: unknown;
    try {
      await ensureDataProcessingConsent(USER_A);
    } catch (error) {
      caught = error;
    }

    expect(caught).toMatchObject({
      status: 403,
      code: "error.consentRequired",
    });
  });

  it("passes again once consent is re-granted", async () => {
    await updateCandidateConsent(USER_A, { dataProcessingConsent: false });
    await updateCandidateConsent(USER_A, { dataProcessingConsent: true });
    await expect(ensureDataProcessingConsent(USER_A)).resolves.toBeUndefined();
  });

  it("fails closed on a second user with revoked consent (per-user isolation)", async () => {
    await updateCandidateConsent(USER_A, { dataProcessingConsent: true });
    await updateCandidateConsent("user-b", { dataProcessingConsent: false });
    await expect(ensureDataProcessingConsent("user-b")).rejects.toMatchObject({
      status: 403,
    });
    await expect(ensureDataProcessingConsent(USER_A)).resolves.toBeUndefined();
  });
});
