import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

/**
 * A production build must hydrate the server HTML rather than throw it away
 * (#550). A client-only difference at the root made React re-render the
 * whole document after load, which replaced every element on the page.
 */
test.use({ viewport: { width: 390, height: 844 } });

for (const path of [pathsConfig.index, pathsConfig.marketing.pricing, "/ar"]) {
  test(`${path} hydrates without replacing the server HTML`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && /hydrat|#418/i.test(message.text()))
        errors.push(message.text());
    });

    await page.goto(path);
    // The site header comes from the layout and is never remounted on its
    // own; a mismatch at the root replaces it with everything else.
    const header = page.locator("header").first();
    await expect(header).toBeVisible();
    await header.evaluate((element) => {
      (window as { __header?: Element }).__header = element;
    });

    // The menu opens only once React has hydrated the header, and a
    // mismatch surfaces before React handles any event.
    const menu = page.locator("header button[aria-expanded]").first();
    await expect(async () => {
      if ((await menu.getAttribute("aria-expanded")) !== "true")
        await menu.click();
      await expect(menu).toHaveAttribute("aria-expanded", "true", {
        timeout: 1_000,
      });
    }).toPass();

    expect(
      await page.evaluate(
        () => (window as { __header?: Element }).__header?.isConnected ?? false,
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
  });
}
