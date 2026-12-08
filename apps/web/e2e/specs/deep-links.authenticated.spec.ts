import { expect, test, type Page } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import ar from "../../../../packages/i18n/src/translations/ar/dashboard.json" with { type: "json" };
import en from "../../../../packages/i18n/src/translations/en/dashboard.json" with { type: "json" };

/**
 * Today items link to the exact record they name (#500): `?id=` opens that
 * job's fit breakdown or focuses that claim, in English and Arabic. Two
 * fictional records of each kind are added to what the page is sent, so the
 * links must tell them apart. Nothing is written to the database.
 */
const LOCALES = [
  { locale: "en", prefix: "", text: en },
  { locale: "ar", prefix: "/ar", text: ar },
] as const;

const JOBS = [
  { id: "e2e-deeplink-job-a", title: "Fictional Platform Engineer" },
  { id: "e2e-deeplink-job-b", title: "Fictional Data Analyst" },
] as const;

const claim = (id: string, title: string) => ({
  id,
  userId: "e2e",
  profileId: "e2e",
  evidenceId: null,
  category: "experience",
  title,
  organization: "Sample Co",
  location: "Remote",
  startDate: "2022-01",
  endDate: null,
  isCurrent: true,
  description: "A fictional claim for the deep link check.",
  skills: ["TypeScript"],
  metrics: [],
  verificationStatus: "pending_review",
  confidence: 0.8,
  conflictWithClaimId: null,
  conflictDetails: null,
  updatedAt: "2026-12-01T00:00:00.000Z",
});

const CLAIMS = [
  claim("e2e-deeplink-claim-a", "Fictional lead role A"),
  claim("e2e-deeplink-claim-b", "Fictional lead role B"),
] as const;

/** Adds JOBS (copies of the first real job) to every jobs list response. */
const withJobs = (page: Page) =>
  page.route(/\/api\/nextjob\/jobs(\?.*)?$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const response = await route.fetch();
    const data = (await response.json()) as {
      jobs: Record<string, unknown>[];
    };
    const template = data.jobs[0];
    const extra = template
      ? JOBS.map((job) => ({ ...template, ...job, isSaved: false }))
      : [];
    await route.fulfill({
      response,
      json: { ...data, jobs: [...extra, ...data.jobs] },
    });
  });

/** Adds CLAIMS to the career workspace's refetch. */
const withClaims = (page: Page) =>
  page.route(/\/api\/nextjob\/career$/, async (route) => {
    const response = await route.fetch();
    const data = (await response.json()) as { claims: unknown[] };
    await route.fulfill({
      response,
      json: { ...data, claims: [...CLAIMS, ...data.claims] },
    });
  });

const jobsUrl = (prefix: string, id: string) =>
  `${prefix}${pathsConfig.dashboard.user.jobs}?id=${id}`;

for (const { locale, prefix, text } of LOCALES) {
  test(`a job link opens that job (${locale})`, async ({ page }, testInfo) => {
    await withJobs(page);
    const [jobA, jobB] = JOBS;

    // Global setup seeds a job to copy; a fresh server may need a refresh.
    await expect(async () => {
      await page.goto(jobsUrl(prefix, jobB.id));
      await expect(
        page.getByRole("dialog").getByRole("heading", { name: jobB.title }),
      ).toBeVisible({ timeout: 5000 });
    }).toPass({ timeout: 75_000 });
    await expect(
      page.getByRole("dialog").getByRole("heading", { name: jobA.title }),
    ).toHaveCount(0);
    await testInfo.attach(`job-deep-link-${locale}`, {
      body: await page.screenshot(),
      contentType: "image/png",
    });

    // Another link opens the other job; Back returns to the first.
    await page.goto(jobsUrl(prefix, jobA.id));
    await expect(
      page.getByRole("dialog").getByRole("heading", { name: jobA.title }),
    ).toBeVisible();
    await page.goBack();
    await expect(
      page.getByRole("dialog").getByRole("heading", { name: jobB.title }),
    ).toBeVisible();

    // Closing the breakdown drops the id from the URL.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).not.toHaveURL(/[?&]id=/);
  });

  test(`a link to a missing job says so (${locale})`, async ({ page }) => {
    await page.goto(jobsUrl(prefix, "e2e-deeplink-gone"));
    await expect(
      page.getByText(text.nextjob.findJobs.workspace.linkedJobMissing),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test(`a claim link focuses that claim (${locale})`, async ({
    page,
  }, testInfo) => {
    await withClaims(page);
    const [claimA, claimB] = CLAIMS;
    await page.goto(
      `${prefix}${pathsConfig.dashboard.user.career}?id=${claimB.id}`,
    );
    const titleB = page.getByRole("heading", { level: 3, name: claimB.title });
    await expect(titleB).toBeFocused();
    await expect(titleB).toBeInViewport();
    await expect(
      page.getByRole("heading", { level: 3, name: claimA.title }),
    ).not.toBeFocused();
    await testInfo.attach(`claim-deep-link-${locale}`, {
      body: await page.screenshot(),
      contentType: "image/png",
    });
  });

  test(`a link to a missing claim says so (${locale})`, async ({ page }) => {
    await page.goto(
      `${prefix}${pathsConfig.dashboard.user.career}?id=e2e-deeplink-gone`,
    );
    await expect(
      page.getByText(text.nextjob.career.claims.linkedClaimMissing),
    ).toBeVisible();
  });
}
