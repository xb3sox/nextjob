import { test as setup } from "@playwright/test";

import { authStatePathFor, e2eUserFor, projectBrowser } from "../constants";
import { answerPrivacyConsentIfAsked } from "../helpers/consent";
import { DashboardPage } from "../pages/dashboard.page";
import { LoginPage } from "../pages/login.page";

setup("authenticate as a user", async ({ page }, testInfo) => {
  const browser = projectBrowser(testInfo.project);
  const user = e2eUserFor(browser);
  const login = new LoginPage(page);
  const dashboard = new DashboardPage(page);

  await login.goto();
  await login.signIn(user.email, user.password);
  await dashboard.waitForReady();
  await answerPrivacyConsentIfAsked(page);

  await page.context().storageState({ path: authStatePathFor(browser) });
});
