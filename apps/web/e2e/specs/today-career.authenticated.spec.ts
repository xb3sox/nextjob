import { expect, test, type Page } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import ar from "../../../../packages/i18n/src/translations/ar/dashboard.json" with { type: "json" };
import en from "../../../../packages/i18n/src/translations/en/dashboard.json" with { type: "json" };
import { THEMES, startInTheme } from "../helpers/theme";

/**
 * Today and My Career after the redesign (#486), in English and Arabic,
 * light and dark, on a phone and a desktop. Read-only: other specs count
 * the shared user's claims, so this one changes nothing. My Career's review
 * queue is shown from a claim added to the page's own refetch, so it is on
 * screen in every run without writing one. Screenshots go to the report.
 */
const LOCALES = [
  { locale: "en", prefix: "", dir: "ltr", text: en },
  { locale: "ar", prefix: "/ar", dir: "rtl", text: ar },
] as const;

/** A claim waiting for review, added only to what this page is sent. */
const PENDING_CLAIM = {
  id: "e2e-redesign-pending",
  userId: "e2e",
  profileId: "e2e",
  evidenceId: null,
  category: "experience",
  title: "Staff engineer (sample for the redesign check)",
  organization: "Sample Co",
  location: "Remote",
  startDate: "2022-01",
  endDate: null,
  isCurrent: true,
  description: "Led the platform team.",
  skills: ["TypeScript"],
  metrics: [],
  verificationStatus: "pending_review",
  confidence: 0.8,
  conflictWithClaimId: null,
  conflictDetails: null,
  updatedAt: "2026-11-30T00:00:00.000Z",
};

/**
 * The workspace refetches its data on mount; answer that request with the
 * real data plus PENDING_CLAIM. Nothing is written to the database.
 */
const withPendingClaim = (page: Page) =>
  page.route(/\/api\/nextjob\/career$/, async (route) => {
    const response = await route.fetch();
    const data = (await response.json()) as { claims: unknown[] };
    await route.fulfill({
      response,
      json: { ...data, claims: [PENDING_CLAIM, ...data.claims] },
    });
  });

/** The page is in the theme, language and direction its screenshot says. */
const expectDocument = async (
  page: Page,
  theme: string,
  locale: string,
  dir: string,
) => {
  const html = page.locator("html");
  await expect(html).toHaveClass(new RegExp(`\\b${theme}\\b`));
  await expect(html).toHaveAttribute("lang", locale);
  await expect(html).toHaveAttribute("dir", dir);
};

/** Cards inside cards: the redesign shows review items as rows instead. */
const nestedCards = (page: Page) =>
  page.locator('main [data-slot="card"] [data-slot="card"]').count();

for (const { locale, prefix, dir, text } of LOCALES) {
  for (const theme of THEMES) {
    for (const width of [390, 1440]) {
      const name = `${locale} ${theme} ${width}px`;

      test(`Today: ${name}`, async ({ page }, testInfo) => {
        await startInTheme(page, theme);
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${prefix}${pathsConfig.dashboard.user.index}`);
        const main = page.getByRole("main");
        await expect(
          main.getByRole("heading", {
            level: 1,
            name: text.nextjob.today.title,
          }),
        ).toBeVisible();

        // First-run setup, the queue or its empty state; never the loading
        // rows.
        const setup = main.getByRole("region", {
          name: text.nextjob.onboarding.checklist.title,
        });
        const empty = main.getByRole("heading", {
          name: text.nextjob.today.empty,
        });
        const queue = main.locator("ol").filter({ has: page.locator("li h2") });
        await expect(setup.or(empty).or(queue).first()).toBeVisible();
        if (await setup.isVisible()) {
          // Setup names one next step and links to where it is done.
          await expect(setup.getByRole("link")).toHaveCount(1);
          // A new candidate is never told they are caught up.
          await expect(empty).toHaveCount(0);
        }
        await expect(main.locator('[aria-busy="true"]')).toHaveCount(0);
        // Each action heading has one count, in the warning tone: it is
        // waiting on the candidate.
        for (const heading of await queue.locator("li h2").all()) {
          const count = heading.locator('[data-slot="badge"]');
          await expect(count).toHaveCount(1);
          await expect(count).toHaveAttribute("data-variant", "warning");
        }
        expect(await nestedCards(page)).toBe(0);

        await expectDocument(page, theme, locale, dir);
        await testInfo.attach(`today-${name}`, {
          body: await page.screenshot({ fullPage: true }),
          contentType: "image/png",
        });
      });

      test(`My Career: ${name}`, async ({ page }, testInfo) => {
        await startInTheme(page, theme);
        await page.setViewportSize({ width, height: 900 });
        await withPendingClaim(page);
        await page.goto(`${prefix}${pathsConfig.dashboard.user.career}`);
        const main = page.getByRole("main");
        const claims = main.getByRole("region", {
          name: text.nextjob.career.claims.sectionAria,
        });
        await expect(claims).toBeVisible();
        expect(await nestedCards(page)).toBe(0);

        // The review queue: rows under a warning tone, counted in warning.
        const review = main.getByRole("region", {
          name: text.nextjob.career.claims.needsReviewAria,
        });
        const row = review
          .getByRole("listitem")
          .filter({ hasText: PENDING_CLAIM.title });
        await expect(row).toBeVisible();
        await expect(
          review.locator('h2 + [data-slot="badge"]'),
        ).toHaveAttribute("data-variant", "warning");
        await expect(
          main.locator('h1 ~ [data-slot="badge"]').first(),
        ).toHaveAttribute("data-variant", "warning");
        expect(await nestedCards(page)).toBe(0);

        // The chart is a summary: below the claims, not above them.
        const chart = main.getByRole("group", {
          name: text.nextjob.career.charts.claimsAria,
        });
        await expect(chart).toBeVisible();
        const [claimsBox, chartBox] = await Promise.all([
          claims.boundingBox(),
          chart.boundingBox(),
        ]);
        expect(chartBox?.y ?? 0).toBeGreaterThanOrEqual(
          (claimsBox?.y ?? 0) + (claimsBox?.height ?? 0),
        );

        await expectDocument(page, theme, locale, dir);
        await testInfo.attach(`career-${name}`, {
          body: await page.screenshot({ fullPage: true }),
          contentType: "image/png",
        });
      });
    }
  }
}
