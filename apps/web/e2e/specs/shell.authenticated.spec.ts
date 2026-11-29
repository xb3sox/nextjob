import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

/**
 * The dashboard shell (#484): at most five primary destinations, usable at
 * 390px wide in English and Arabic, and reachable by keyboard.
 */

test("the primary navigation has five destinations at most", async ({
  page,
}) => {
  await page.goto(pathsConfig.dashboard.user.index);
  const primary = page
    .locator('[data-sidebar="group"]')
    .filter({ has: page.getByText("Platform", { exact: true }) });

  await expect(primary.getByRole("link")).toHaveCount(5);
});

for (const [locale, prefix, dir, today] of [
  ["en", "", "ltr", "Today"],
  ["ar", "/ar", "rtl", "اليوم"],
] as const) {
  test(`works at 390px in ${locale}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${prefix}${pathsConfig.dashboard.user.index}`);

    await expect(page.locator("html")).toHaveAttribute("dir", dir);
    await expect(
      page.getByRole("main").getByRole("heading", { level: 1, name: today }),
    ).toBeVisible();
    // No sideways scrolling on a phone.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    // The navigation opens as a sheet and lists the same destinations.
    await page
      .getByRole("button", { name: locale === "ar" ? "تبديل" : "Toggle" })
      .first()
      .click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByRole("link", { name: today })).toBeVisible();

    await testInfo.attach(`shell-${locale}-390.png`, {
      body: await page.screenshot(),
      contentType: "image/png",
    });
  });
}

test("the skip link moves keyboard focus to the page", async ({ page }) => {
  await page.goto(pathsConfig.dashboard.user.index);

  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(page.locator("#main")).toBeFocused();
});
