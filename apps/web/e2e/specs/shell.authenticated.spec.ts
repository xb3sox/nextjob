import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

/**
 * The dashboard shell (#484): at most five primary destinations, usable at
 * 390px wide in English and Arabic, and usable by keyboard.
 */

/** The sidebar keeps inert copies of nearby menus; only one is active. */
const ACTIVE_MENU = '[data-sidebar="content"]:not([inert])';

const PRIMARY = [
  "Today",
  "Find Jobs",
  "Applications",
  "My Career",
  "Interview Prep",
] as const;

test("the primary navigation has five destinations at most", async ({
  page,
}) => {
  await page.goto(pathsConfig.dashboard.user.index);
  const primary = page
    .locator(`${ACTIVE_MENU} [data-sidebar="group"]`)
    .filter({ has: page.getByText("Platform", { exact: true }) });

  for (const name of PRIMARY) {
    await expect(primary.getByRole("link", { name })).toBeVisible();
  }
  // Counted once the streamed sidebar has rendered.
  expect(await primary.getByRole("link").count()).toBeLessThanOrEqual(5);
});

for (const [locale, prefix, dir, today, toggle] of [
  ["en", "", "ltr", "Today", "Toggle"],
  ["ar", "/ar", "rtl", "اليوم", "تبديل"],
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

    await page.getByRole("button", { name: toggle }).first().click();
    const sheet = page.locator('[data-slot="sidebar"][data-mobile="true"]');
    await expect(
      sheet.locator(ACTIVE_MENU).getByRole("link", { name: today }),
    ).toBeVisible();

    // The drawer opens from the reading start, flush with that edge once
    // its animation has settled: left in English, right in Arabic.
    await expect(sheet).toHaveAttribute(
      "data-side",
      dir === "ltr" ? "left" : "right",
    );
    await expect
      .poll(() =>
        sheet.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          // Measured against the layout viewport: a scrollbar gutter is
          // not part of it.
          const width = document.documentElement.clientWidth;
          return Math.round(
            document.dir === "rtl" ? width - rect.right : rect.left,
          );
        }),
      )
      .toBe(0);

    await testInfo.attach(`shell-${locale}-390.png`, {
      body: await page.screenshot(),
      contentType: "image/png",
    });
  });
}

test("the skip link moves keyboard focus to the page", async ({ page }) => {
  await page.goto(pathsConfig.dashboard.user.index);

  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to content" }),
  ).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(page.locator("#main")).toBeFocused();
});

test("the phone navigation works by keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/ar${pathsConfig.dashboard.user.index}`);

  const toggle = page.getByRole("button", { name: "تبديل" }).first();
  // Reach the toggle with Tab (the skip link comes first).
  for (let step = 0; step < 10; step += 1) {
    if (await toggle.evaluate((button) => button === document.activeElement)) {
      break;
    }
    await page.keyboard.press("Tab");
  }
  await expect(toggle).toBeFocused();
  await page.keyboard.press("Enter");
  const sheet = page.locator('[data-slot="sidebar"][data-mobile="true"]');
  await expect(sheet).toBeVisible();

  // Escape closes the drawer and gives focus back to the toggle.
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(toggle).toBeFocused();

  // Open it again and go to another destination with the keyboard alone.
  await page.keyboard.press("Enter");
  const findJobs = sheet
    .locator(ACTIVE_MENU)
    .getByRole("link", { name: "البحث عن وظائف" });
  // Reach it with Tab, as a keyboard user would.
  for (let step = 0; step < 15; step += 1) {
    if (await findJobs.evaluate((link) => link === document.activeElement)) {
      break;
    }
    await page.keyboard.press("Tab");
  }
  await expect(findJobs).toBeFocused();
  await page.keyboard.press("Enter");
  // The drawer closes at once; the Find Jobs page can take a while to render.
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(
    new RegExp(`/ar${pathsConfig.dashboard.user.jobs}$`),
    { timeout: 30_000 },
  );
});

test("leaving the Settings menu returns focus to Settings", async ({
  page,
}) => {
  await page.goto(pathsConfig.dashboard.user.settings.index);

  // The Settings submenu is open on its own pages; its first row goes back.
  const back = page
    .locator(ACTIVE_MENU)
    .getByRole("button", { name: "Settings" });
  for (let step = 0; step < 15; step += 1) {
    if (await back.evaluate((button) => button === document.activeElement)) {
      break;
    }
    await page.keyboard.press("Tab");
  }
  await expect(back).toBeFocused();
  await page.keyboard.press("Enter");

  const settings = page
    .locator(ACTIVE_MENU)
    .getByRole("link", { name: "Settings" });
  await expect(settings).toBeFocused();

  // Enter reopens the submenu and puts focus on its Back row again.
  await page.keyboard.press("Enter");
  await expect(back).toBeFocused();
});
