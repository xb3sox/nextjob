import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import { expectNoSeriousA11yViolations } from "../helpers/axe";
import { THEMES, startInTheme } from "../helpers/theme";

/** Public pages, in English and Arabic, light and dark: no serious issues. */
const PAGES = [
  pathsConfig.index,
  pathsConfig.marketing.pricing,
  pathsConfig.auth.login,
  pathsConfig.auth.register,
] as const;
const LOCALES = ["", "/ar"] as const;

for (const theme of THEMES) {
  for (const locale of LOCALES) {
    for (const path of PAGES) {
      const url = `${locale}${path === "/" && locale ? "" : path}`;
      test(`${url} (${theme})`, async ({ page }) => {
        await startInTheme(page, theme);
        await page.goto(url);
        await page.waitForLoadState("networkidle");
        await expect(page.locator("html")).toHaveClass(new RegExp(theme));
        await expectNoSeriousA11yViolations(page);
      });
    }
  }
}
