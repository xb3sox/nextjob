import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import { expectNoSeriousA11yViolations } from "../helpers/axe";
import { THEMES, startInTheme } from "../helpers/theme";

/** Every dashboard workspace, in English and Arabic, light and dark. */
const PAGES = [
  pathsConfig.dashboard.user.index,
  pathsConfig.dashboard.user.jobs,
  pathsConfig.dashboard.user.applications,
  pathsConfig.dashboard.user.career,
  pathsConfig.dashboard.user.interview,
  pathsConfig.dashboard.user.network,
  pathsConfig.dashboard.user.settings.index,
] as const;
const LOCALES = ["", "/ar"] as const;

for (const theme of THEMES) {
  for (const locale of LOCALES) {
    for (const path of PAGES) {
      const url = `${locale}${path}`;
      test(`${url} (${theme})`, async ({ page }) => {
        await startInTheme(page, theme);
        await page.goto(url);
        await expect(
          page.getByRole("main").getByRole("heading", { level: 1 }),
        ).toBeVisible();
        await page.waitForLoadState("networkidle");
        await expect(page.locator("html")).toHaveClass(new RegExp(theme));
        await expectNoSeriousA11yViolations(page);
      });
    }
  }
}
