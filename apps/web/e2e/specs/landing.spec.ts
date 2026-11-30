import { expect, test } from "@playwright/test";

/**
 * The landing page (#485): one primary call to action in the hero, a demo
 * labelled as sample data, the comparison readable without sideways
 * scrolling on a phone, in English and Arabic. Screenshots go to the report.
 */
const PAGES = [
  { locale: "en", path: "/", sample: "Sample data", dir: "ltr" },
  { locale: "ar", path: "/ar", sample: "بيانات تجريبية", dir: "rtl" },
] as const;

for (const { locale, path, sample, dir } of PAGES) {
  for (const width of [390, 1280]) {
    test(`landing in ${locale} at ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(path);

      await expect(page.locator("html")).toHaveAttribute("dir", dir);
      const hero = page.locator("#hero");
      await expect(hero.locator("h1")).toBeVisible();
      // One call to action plus the preview text link, nothing else.
      await expect(hero.getByRole("link")).toHaveCount(2);
      await expect(hero.getByText(sample, { exact: true })).toBeVisible();

      const comparison = page.locator("#comparison");
      await comparison.scrollIntoViewIfNeeded();
      await expect(comparison.getByRole("heading").first()).toBeVisible();

      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        ),
      ).toBeLessThanOrEqual(0);

      await testInfo.attach(`hero-${locale}-${width}`, {
        body: await hero.screenshot(),
        contentType: "image/png",
      });
      await testInfo.attach(`comparison-${locale}-${width}`, {
        body: await comparison.screenshot(),
        contentType: "image/png",
      });
    });
  }
}
