import { expect, test, type Page } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import ar from "../../../../packages/i18n/src/translations/ar/dashboard.json" with { type: "json" };
import en from "../../../../packages/i18n/src/translations/en/dashboard.json" with { type: "json" };
import { THEMES, startInTheme } from "../helpers/theme";

/**
 * Today and My Career after the redesign (#486), in English and Arabic,
 * light and dark, on a phone and a desktop. Read-only: other specs count
 * the shared user's claims, so this one changes nothing. Screenshots go to
 * the report.
 */
const LOCALES = [
  { locale: "en", prefix: "", text: en },
  { locale: "ar", prefix: "/ar", text: ar },
] as const;

/** Cards inside cards: the redesign shows review items as rows instead. */
const nestedCards = (page: Page) =>
  page.locator('main [data-slot="card"] [data-slot="card"]').count();

for (const { locale, prefix, text } of LOCALES) {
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

        // Either the queue or its empty state, never the loading rows.
        const empty = main.getByRole("heading", {
          name: text.nextjob.today.empty,
        });
        const queue = main.locator("ol").filter({ has: page.locator("li h2") });
        await expect(empty.or(queue)).toBeVisible();
        await expect(main.locator('[aria-busy="true"]')).toHaveCount(0);
        // Each count is waiting on the candidate: the warning tone.
        const counts = queue.locator('h2 [data-slot="badge"]');
        for (const count of await counts.all())
          await expect(count).toHaveAttribute("data-variant", "warning");
        expect(await nestedCards(page)).toBe(0);

        await testInfo.attach(`today-${name}`, {
          body: await page.screenshot({ fullPage: true }),
          contentType: "image/png",
        });
      });

      test(`My Career: ${name}`, async ({ page }, testInfo) => {
        await startInTheme(page, theme);
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${prefix}${pathsConfig.dashboard.user.career}`);
        const main = page.getByRole("main");
        const claims = main.getByRole("region", {
          name: text.nextjob.career.claims.sectionAria,
        });
        await expect(claims).toBeVisible();
        expect(await nestedCards(page)).toBe(0);

        // The review queue, when there is one, is rows under a warning tone.
        const review = main.getByRole("region", {
          name: text.nextjob.career.claims.needsReviewAria,
        });
        if (await review.isVisible()) {
          await expect(
            review.locator('h2 + [data-slot="badge"]'),
          ).toHaveAttribute("data-variant", "warning");
          await expect(review.getByRole("listitem").first()).toBeVisible();
        }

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

        await testInfo.attach(`career-${name}`, {
          body: await page.screenshot({ fullPage: true }),
          contentType: "image/png",
        });
      });
    }
  }
}
