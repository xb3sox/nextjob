import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { HttpStatusCode } from "@workspace/shared/constants";
import { getStatusCode, HttpException } from "@workspace/shared/utils";

import {
  eraseCandidateData,
  exportCandidateData,
  getCandidateConsent,
  updateCandidateConsent,
} from "../privacy-service";
import {
  createFreshUserStore,
  getUserStore,
  resetStoreForTesting,
  runInWorkspaceScope,
} from "../store";

describe("GDPR Privacy & Data Subject Rights (SEC-04)", () => {
  const userId = "test-user-gdpr-123";

  beforeEach(() => {
    resetStoreForTesting();
  });

  it("exports candidate data in full portable GDPR Article 20 format with SHA-256 checksum", () => {
    const store = getUserStore(userId);
    expect(store.claims.length).toBeGreaterThan(0);

    const bundle = exportCandidateData(userId);

    expect(bundle.exportMetadata.subjectId).toBe(userId);
    expect(bundle.exportMetadata.formatVersion).toBe("1.0.0");
    expect(bundle.exportMetadata.sha256Checksum).toHaveLength(64);
    expect(bundle.exportMetadata.recordsCount).toBeGreaterThan(0);
    expect(bundle.claims).toEqual(store.claims);
    expect(bundle.profile).toEqual(store.profile);
    expect(bundle.preferences).toEqual(store.preferences);
  });

  it("performs irreversible candidate data erasure under GDPR Article 17", async () => {
    const storeBefore = getUserStore(userId);
    storeBefore.claims.push({
      ...storeBefore.claims[0]!,
      id: "claim-custom-to-erase",
      title: "Unique Custom Title To Erase",
    });
    expect(
      storeBefore.claims.some((c) => c.id === "claim-custom-to-erase"),
    ).toBe(true);

    const result = await eraseCandidateData(userId);

    expect(result.erased).toBe(true);
    expect(result.subjectId).toBe(userId);
    expect(result.clearedCollections).toContain("careerClaims");
    expect(result.clearedCollections).toContain("jobApplications");
    expect(result.clearedCollections).toContain("tailoredDocuments");
    expect(result.clearedCollections).toContain("submissionReceipts");
    // P1-wave entities must also be reported as cleared.
    expect(result.clearedCollections).toContain("interviewStories");
    expect(result.clearedCollections).toContain("networkContacts");
    expect(result.clearedCollections).toContain("pushDevices");

    // Re-accessing store yields a fresh default profile, not the previous mutated state
    const storeAfter = getUserStore(userId);
    expect(
      storeAfter.claims.some((c) => c.id === "claim-custom-to-erase"),
    ).toBe(false);

    // New-entity data does not survive erasure.
    expect(storeAfter.interviewStories).toHaveLength(0);
    expect(storeAfter.contacts).toHaveLength(0);
    expect(storeAfter.referrals).toHaveLength(0);
    expect(storeAfter.pushDevices).toHaveLength(0);
  });

  it("records and updates candidate consent preferences", async () => {
    const initial = await getCandidateConsent(userId);
    expect(initial.dataProcessingConsent).toBe(false);
    expect(initial.aiAnalysisConsent).toBe(false);
    expect(initial.autoApplyConsent).toBe(false);
    expect(initial.hasChosen).toBe(false);

    const updated = await updateCandidateConsent(userId, {
      dataProcessingConsent: true,
      autoApplyConsent: true,
      aiAnalysisConsent: true,
    });

    expect(updated.hasChosen).toBe(true);
    expect(updated.autoApplyConsent).toBe(true);
    expect(updated.dataProcessingConsent).toBe(true);

    const fetched = await getCandidateConsent(userId);
    expect(fetched.autoApplyConsent).toBe(true);
  });

  it("clears stored consent records on erasure so defaults are restored", async () => {
    await updateCandidateConsent(userId, { autoApplyConsent: true });
    expect((await getCandidateConsent(userId)).autoApplyConsent).toBe(true);

    await eraseCandidateData(userId);

    expect((await getCandidateConsent(userId)).autoApplyConsent).toBe(false);
  });

  describe("consent durability fail-closed (review QT-04)", () => {
    const originalDatabaseUrl = process.env.DATABASE_URL;

    afterEach(() => {
      if (originalDatabaseUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = originalDatabaseUrl;
      }
    });

    it("fails closed (all features denied) when the consent read fails with DATABASE_URL configured", async () => {
      process.env.DATABASE_URL = "not-a-valid-postgres-url";

      const consent = await getCandidateConsent("consent-failclosed-read");

      expect(consent.aiAnalysisConsent).toBe(false);
      expect(consent.autoApplyConsent).toBe(false);
      expect(consent.dataProcessingConsent).toBe(false);
    });

    it("throws 503 error.persistenceUnavailable when the consent write cannot be persisted", async () => {
      process.env.DATABASE_URL = "not-a-valid-postgres-url";

      let error: unknown;
      try {
        await updateCandidateConsent("consent-failclosed-write", {
          autoApplyConsent: true,
        });
      } catch (err) {
        error = err;
      }

      expect(error).toBeInstanceOf(HttpException);
      expect(getStatusCode(error)).toBe(HttpStatusCode.SERVICE_UNAVAILABLE);
      expect((error as HttpException).code).toBe(
        "error.persistenceUnavailable",
      );
    });
  });

  it("starts production users with an empty store instead of fabricated seed claims", () => {
    const previousNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const prodUserId = "test-user-production-empty";
      // Production has no in-memory process store (#514): the request scope
      // carries the workspace a fresh account starts with.
      const store = createFreshUserStore(prodUserId);
      runInWorkspaceScope({ userId: prodUserId, store }, () => {
        // No fabricated career facts in production: empty profile, zero claims,
        // no seed evidence or reusable answers.
        expect(store.profile.headline).toBe("");
        expect(store.profile.summary).toBe("");
        expect(store.profile.yearsOfExperience).toBe(0);
        expect(store.claims).toHaveLength(0);
        expect(store.evidence).toHaveLength(0);
        expect(store.reusableAnswers).toHaveLength(0);
        expect(store.applications).toHaveLength(0);
        expect(store.savedJobIds.size).toBe(0);

        // The GDPR export reflects the empty profile.
        const bundle = exportCandidateData(prodUserId);
        expect(bundle.claims).toHaveLength(0);
        expect(bundle.evidence).toHaveLength(0);
      });
    } finally {
      process.env.NODE_ENV = previousNodeEnv;
    }
  });
});
