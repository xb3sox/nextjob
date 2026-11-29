import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import { expectNoSeriousA11yViolations } from "../helpers/axe";
import { THEMES, startInTheme } from "../helpers/theme";

/**
 * Every dashboard workspace, in English and Arabic, light and dark. Each
 * page's own heading is checked first, so a route that lands somewhere
 * else cannot pass by scanning the wrong page.
 */
const PAGES = [
  [pathsConfig.dashboard.user.index, { en: "Today", ar: "اليوم" }],
  [pathsConfig.dashboard.user.jobs, { en: "Find Jobs", ar: "الوظائف المتاحة" }],
  [
    pathsConfig.dashboard.user.applications,
    { en: "Applications", ar: "مسار الطلبات" },
  ],
  [pathsConfig.dashboard.user.career, { en: "My Career", ar: "ملفي المهني" }],
  [
    pathsConfig.dashboard.user.interview,
    { en: "Interview Prep", ar: "التحضير للمقابلات" },
  ],
  [pathsConfig.dashboard.user.network, { en: "Network", ar: "شبكة العلاقات" }],
  [
    pathsConfig.dashboard.user.settings.index,
    { en: "Account settings", ar: "إعدادات الحساب" },
  ],
  [
    pathsConfig.dashboard.user.settings.security,
    { en: "Security", ar: "الأمان" },
  ],
  [
    pathsConfig.dashboard.user.settings.billing,
    { en: "Billing", ar: "الفوترة" },
  ],
] as const;
const LOCALES = [
  ["en", ""],
  ["ar", "/ar"],
] as const;

for (const theme of THEMES) {
  for (const [locale, prefix] of LOCALES) {
    for (const [path, titles] of PAGES) {
      const url = `${prefix}${path}`;
      test(`${url} (${theme})`, async ({ page }) => {
        await startInTheme(page, theme);
        await page.goto(url);
        await expect(page).toHaveURL(new RegExp(`${url}$`));
        await expect(
          page
            .getByRole("main")
            .getByRole("heading", { level: 1, name: titles[locale] }),
        ).toBeVisible();
        await page.waitForLoadState("networkidle");
        await expect(page.locator("html")).toHaveClass(new RegExp(theme));
        await expectNoSeriousA11yViolations(page);
      });
    }
  }
}
