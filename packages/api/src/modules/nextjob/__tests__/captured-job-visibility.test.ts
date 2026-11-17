import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createOrPrepareApplication } from "../applications-service";
import { getSalaryCompAnalysis } from "../comp-analysis-service";
import {
  captureJobFromPage,
  listJobsWithFitForUser,
  setSavedJob,
  syncPermittedPublicJobSources,
} from "../jobs-service";
import {
  findVisibleJob,
  getGlobalJobCatalog,
  getUserStore,
  resetStoreForTesting,
} from "../store";
import { generateTailoredDocumentForJob } from "../tailoring-service";

const OWNER = "capture-owner";
const OTHER = "capture-other";

const capturePayload = {
  url: "https://jobs.lever.co/privatecorp/staff-data-engineer-4471",
  title: "Staff Data Engineer | Lever",
  text: `Staff Data Engineer
Private Corp is hiring a Staff Data Engineer to own the analytics platform.
Location: Lisbon, Portugal (Remote)
Required skills: Python, SQL, Airflow, dbt
Salary: 90000 - 120000 EUR`,
};

const captureAsOwner = () => captureJobFromPage(OWNER, capturePayload);

describe("captured job visibility", () => {
  beforeEach(() => {
    resetStoreForTesting();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("makes a captured listing private to the user who captured it", async () => {
    const captured = await captureAsOwner();
    const listing = getGlobalJobCatalog().find((job) => job.id === captured.id);

    expect(listing?.capturedByUserId).toBe(OWNER);
    expect(captured.id).toMatch(/^job-cap-/);
    expect(findVisibleJob(OWNER, captured.id)).toBeDefined();
    expect(findVisibleJob(OTHER, captured.id)).toBeUndefined();
  });

  it("keeps another user's capture out of their job list", async () => {
    const captured = await captureAsOwner();

    expect(listJobsWithFitForUser(OWNER, {}).map((job) => job.id)).toContain(
      captured.id,
    );
    expect(
      listJobsWithFitForUser(OTHER, {}).map((job) => job.id),
    ).not.toContain(captured.id);
  });

  it("refuses to save, apply to or tailor for another user's capture", async () => {
    const { id } = await captureAsOwner();

    expect(() => setSavedJob(OTHER, id, true)).toThrow(/not found/i);
    expect(() =>
      createOrPrepareApplication(OTHER, { jobId: id, language: "en" }),
    ).toThrow(/not found/i);
    expect(() =>
      generateTailoredDocumentForJob(OTHER, {
        jobId: id,
        language: "en",
        includeCoverLetter: false,
      }),
    ).toThrow(/not found/i);
  });

  it("leaves another user's capture out of their salary analysis", async () => {
    const { id } = await captureAsOwner();
    const before = getSalaryCompAnalysis(OTHER);

    // Even with the id in their saved set (e.g. a forged request), the
    // listing is not one they can see.
    getUserStore(OTHER).savedJobIds.add(id);
    expect(getSalaryCompAnalysis(OTHER)).toEqual(before);
  });

  it("gives each user their own listing for the same page", async () => {
    const ownerCapture = await captureAsOwner();
    const otherCapture = await captureJobFromPage(OTHER, capturePayload);

    expect(otherCapture.isDuplicate).toBe(false);
    expect(otherCapture.id).not.toBe(ownerCapture.id);
    // The second capture did not overwrite the first user's listing.
    expect(findVisibleJob(OWNER, ownerCapture.id)?.capturedByUserId).toBe(
      OWNER,
    );
    expect(findVisibleJob(OTHER, otherCapture.id)?.capturedByUserId).toBe(
      OTHER,
    );
  });

  it("does not let another user's capture change their catalog count", async () => {
    // Job boards offline: the sync reports the catalog it already has.
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    const before = (await syncPermittedPublicJobSources(OTHER))
      .totalCatalogCount;
    await captureAsOwner();
    expect((await syncPermittedPublicJobSources(OTHER)).totalCatalogCount).toBe(
      before,
    );
    expect((await syncPermittedPublicJobSources(OWNER)).totalCatalogCount).toBe(
      before + 1,
    );
  });

  it("treats a re-capture by the same user as a duplicate of their listing", async () => {
    const first = await captureAsOwner();
    const again = await captureAsOwner();

    expect(again.isDuplicate).toBe(true);
    expect(again.id).toBe(first.id);
  });
});
