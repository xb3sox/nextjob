import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

/**
 * A production build must hydrate the server HTML rather than throw it away
 * (#550). A client-only difference at the root made React re-render the
 * whole document after load, which replaced every element on the page.
 */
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
    const heading = page.locator("h1").first();
    await expect(heading).toBeVisible();
    await heading.evaluate((element) => {
      (window as { __heading?: Element }).__heading = element;
    });

    // A mismatch shows up within moments of load; give it time to happen.
    await page.waitForFunction(() => document.readyState === "complete");
    await page.waitForTimeout(1_500);

    expect(
      await page.evaluate(
        () =>
          (window as { __heading?: Element }).__heading?.isConnected ?? false,
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
  });
}
