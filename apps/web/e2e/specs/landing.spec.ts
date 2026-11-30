import { expect, test, type Locator, type Page } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import ar from "../../../../packages/i18n/src/translations/ar/marketing.json" with { type: "json" };
import en from "../../../../packages/i18n/src/translations/en/marketing.json" with { type: "json" };

/**
 * The landing page (#485) in English and Arabic, on a phone and a desktop:
 * one call to action plus the preview link, a demo labelled as sample data
 * whose steps can be picked, and a comparison that fits the screen (cards on
 * phones, a table on wider screens). Screenshots go to the report.
 */
const PAGES = [
  { locale: "en", path: "/", dir: "ltr", text: en },
  { locale: "ar", path: "/ar", dir: "rtl", text: ar },
] as const;

/** Every element inside `root` stays within the viewport horizontally. */
const overflowing = (root: Locator) =>
  root.evaluate((element) => {
    const width = window.innerWidth;
    return [...element.querySelectorAll("*")]
      .filter((child) => {
        const box = child.getBoundingClientRect();
        if (box.width === 0) return false;
        // Skip anything inside a container that scrolls or clips on purpose.
        for (
          let a = child.parentElement;
          a && a !== element;
          a = a.parentElement
        )
          if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(a).overflowX))
            return false;
        return box.left < -1 || box.right > width + 1;
      })
      .map((child) => child.tagName.toLowerCase())
      .slice(0, 5);
  });

const STEPS = ["scan", "match", "tailor", "approve", "receipt"] as const;

/**
 * A step button is named "<number> <label>". Match the label as a whole
 * word: Arabic "توافق" (Match) ends with "وافق" (Approve).
 */
const stepName = (label: string) => new RegExp(`(^|\\s)${label}$`);

/**
 * Text inside `figure` that is cut off: wider than its own box, or reaching
 * past the figure or any ancestor that clips, horizontally or vertically.
 */
const clipped = (figure: Locator) =>
  figure.evaluate((element) => {
    return [...element.querySelectorAll("p, li, span, dt, dd")]
      .filter((child) => {
        if (!(child instanceof HTMLElement) || child.offsetWidth === 0)
          return false;
        if (child.classList.contains("sr-only")) return false;
        const box = child.getBoundingClientRect();
        if (
          child.scrollWidth > child.clientWidth + 1 &&
          getComputedStyle(child).display !== "inline"
        )
          return true;
        for (
          let ancestor = child.parentElement;
          ancestor;
          ancestor = ancestor.parentElement
        ) {
          const style = getComputedStyle(ancestor);
          const clips =
            ancestor === element ||
            /(auto|scroll|hidden|clip)/.test(style.overflowX + style.overflowY);
          const frame = ancestor.getBoundingClientRect();
          if (
            clips &&
            (box.left < frame.left - 1 ||
              box.right > frame.right + 1 ||
              box.top < frame.top - 1 ||
              box.bottom > frame.bottom + 1)
          )
            return true;
          if (ancestor === element) break;
        }
        return false;
      })
      .map((child) => child.textContent?.trim().slice(0, 30));
  });

/** A line only the given step's panel shows, to know it is on screen. */
const STEP_MARKERS = {
  scan: (text: typeof en) => text.hero.demo.scan.status,
  match: (text: typeof en) => text.hero.demo.match.gap,
  tailor: (text: typeof en) => text.hero.demo.tailor.stamp,
  approve: (text: typeof en) => text.hero.demo.approve.status,
  receipt: (text: typeof en) => text.hero.demo.receipt.status,
} as const;

const settle = (page: Page) => page.evaluate(() => document.fonts.ready);

for (const { locale, path, dir, text } of PAGES) {
  for (const width of [390, 1280]) {
    test(`landing in ${locale} at ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(path);
      await settle(page);

      await expect(page.locator("html")).toHaveAttribute("dir", dir);
      const hero = page.locator("#hero");
      await expect(hero.locator("h1")).toBeVisible();

      // One call to action (sign up) and the preview link, nothing else.
      await expect(hero.getByRole("link")).toHaveCount(2);
      await expect(
        hero.getByRole("link", { name: text.cta.button }),
      ).toHaveAttribute("href", new RegExp(`${pathsConfig.auth.register}$`));
      await expect(
        hero.getByRole("link", { name: text.hero.previewCta }),
      ).toHaveAttribute(
        "href",
        new RegExp(`${pathsConfig.marketing.preview}$`),
      );

      // The demo says it is sample data, and a step can be picked.
      await expect(
        hero.getByText(text.hero.demo.sample, { exact: true }),
      ).toBeVisible();
      await hero
        .getByRole("button", { name: stepName(text.hero.demo.match.label) })
        .click();
      await expect(hero.getByText(text.hero.demo.match.gap)).toBeVisible();
      expect(await overflowing(hero)).toEqual([]);
      // The demo clips its own content, so check inside it: every step label
      // and panel line fits its box and stays within the demo.
      for (const step of STEPS) {
        await hero
          .getByRole("button", { name: stepName(text.hero.demo[step].label) })
          .click();
        // The outgoing panel stays mounted until its exit finishes; measure
        // only once the selected panel is the one on screen.
        const figure = hero.locator("figure");
        await expect
          .poll(() =>
            figure
              .locator("[data-step]")
              .evaluateAll((panels) =>
                panels.map((panel) => panel.getAttribute("data-step")),
              ),
          )
          .toEqual([step]);
        await expect(
          figure
            .locator(`[data-step="${step}"]`)
            .getByText(STEP_MARKERS[step](text)),
        ).toBeVisible();
        expect(await clipped(figure), step).toEqual([]);
      }

      const comparison = page.locator("#comparison");
      await comparison.scrollIntoViewIfNeeded();
      const approval = text.comparison.rows.approval;
      if (width < 768) {
        await expect(comparison.locator("table")).toBeHidden();
        const cards = comparison.getByRole("listitem");
        await expect(cards).toHaveCount(5);
        await expect(
          cards.first().getByRole("heading", { name: approval.label }),
        ).toBeVisible();
        await expect(cards.first().getByText(approval.nextjob)).toBeVisible();
      } else {
        const table = comparison.getByRole("table");
        await expect(table).toBeVisible();
        await expect(table.getByRole("rowheader")).toHaveCount(5);
        await expect(
          table.getByRole("rowheader", { name: approval.label }),
        ).toBeVisible();
        await expect(table.getByText(approval.nextjob)).toBeVisible();
      }
      expect(await overflowing(comparison)).toEqual([]);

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

test("sections fade in with full motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(pathsConfig.index);
  const heading = page.locator("#how-it-works h2");
  await heading.scrollIntoViewIfNeeded();

  // Opacity of the heading and every ancestor: 1 once the fade-in has run,
  // which needs the lazily loaded animation features.
  await expect
    .poll(() =>
      heading.evaluate((element) => {
        let opacity = 1;
        for (
          let node: Element | null = element;
          node;
          node = node.parentElement
        )
          opacity *= Number(getComputedStyle(node).opacity);
        return opacity;
      }),
    )
    .toBe(1);
});
