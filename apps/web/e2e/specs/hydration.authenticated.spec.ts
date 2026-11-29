import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

/**
 * Dashboard pages hydrate without errors (#550). A mismatch makes React
 * throw away the server HTML and render the whole page again, which also
 * drops anything the user already focused or typed.
 */
for (const path of [
  pathsConfig.dashboard.user.index,
  `/ar${pathsConfig.dashboard.user.index}`,
  pathsConfig.dashboard.user.career,
]) {
  test(`${path} hydrates without errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    await page.goto(path);
    await expect(page.getByRole("main")).toBeVisible();
    // Monitoring loads its scripts after start-up; give them time to land.
    await page.waitForLoadState("networkidle");

    expect(errors).toEqual([]);
  });
}
