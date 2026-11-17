import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  approveApplicationForSubmission,
  createOrPrepareApplication,
  recordApplicationSubmission,
  verifySubmissionReceipt,
} from "../applications-service";
import { resetStoreForTesting } from "../store";

import type { SubmissionReceiptItem } from "../store";

const KEY_A = "a".repeat(40);
const KEY_B = "b".repeat(40);
const USER = "receipt-signing-user";

/** Submits a fresh application and returns its receipt. */
const submitOne = (): SubmissionReceiptItem => {
  resetStoreForTesting();
  const { application } = createOrPrepareApplication(USER, {
    jobId: "job-remotive-101",
    language: "en",
  });
  approveApplicationForSubmission(USER, { applicationId: application.id });
  recordApplicationSubmission(USER, {
    applicationId: application.id,
    hasConfirmationSignal: true,
    confirmationCode: "CONF-789",
  });
  if (!application.receipt) {
    throw new Error("No receipt issued");
  }
  return application.receipt;
};

describe("submission receipt signing", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("issues legacy unkeyed receipts when no key is configured", () => {
    vi.stubEnv("RECEIPT_HMAC_SECRET", "");
    const receipt = submitOne();

    expect(receipt.hashAlgorithm).toBe("sha256");
    expect(receipt.keyId).toBeNull();
    expect(verifySubmissionReceipt(receipt)).toEqual({
      verified: true,
      integrity: "legacy_unkeyed",
    });
  });

  it("signs new receipts with the configured key", () => {
    vi.stubEnv("RECEIPT_HMAC_SECRET", KEY_A);
    const receipt = submitOne();

    expect(receipt.hashAlgorithm).toBe("hmac-sha256");
    expect(receipt.keyId).toMatch(/^[0-9a-f]{16}$/);
    expect(receipt.keyId).not.toContain(KEY_A.slice(0, 8));
    expect(verifySubmissionReceipt(receipt)).toEqual({
      verified: true,
      integrity: "keyed",
    });
  });

  it("keeps verifying receipts of a rotated-out key while it is listed", () => {
    vi.stubEnv("RECEIPT_HMAC_SECRET", KEY_A);
    const receipt = submitOne();

    vi.stubEnv("RECEIPT_HMAC_SECRET", KEY_B);
    vi.stubEnv("RECEIPT_HMAC_PREVIOUS_SECRETS", KEY_A);
    expect(verifySubmissionReceipt(receipt).integrity).toBe("keyed");

    vi.stubEnv("RECEIPT_HMAC_PREVIOUS_SECRETS", "");
    expect(verifySubmissionReceipt(receipt)).toEqual({
      verified: false,
      integrity: "unknown_key",
    });
  });

  it("detects a changed keyed receipt", () => {
    vi.stubEnv("RECEIPT_HMAC_SECRET", KEY_A);
    const receipt = submitOne();

    const altered = { ...receipt, confirmationCode: "FORGED-1" };
    expect(verifySubmissionReceipt(altered)).toEqual({
      verified: false,
      integrity: "tampered",
    });
  });

  it("never reports a receipt relabelled as legacy as keyed", () => {
    vi.stubEnv("RECEIPT_HMAC_SECRET", KEY_A);
    const receipt = submitOne();

    // Relabelled as legacy, its signature no longer verifies; a legacy
    // hash recomputed by a database writer would verify only as
    // "legacy_unkeyed", which the UI labels.
    const downgraded = {
      ...receipt,
      hashAlgorithm: "sha256" as const,
      keyId: null,
    };
    expect(verifySubmissionReceipt(downgraded).verified).toBe(false);
  });

  it("detects a changed legacy receipt", () => {
    vi.stubEnv("RECEIPT_HMAC_SECRET", "");
    const receipt = submitOne();

    const altered = { ...receipt, payloadHash: "0".repeat(64) };
    expect(verifySubmissionReceipt(altered).integrity).toBe("tampered");
  });
});
