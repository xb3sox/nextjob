import { expect, test } from "@playwright/test";

import { e2eUserFor, projectBrowser } from "../constants";
import { installConsentBannerHandler } from "../helpers/consent";
import { SettingsPage } from "../pages/settings.page";

test("user can open account settings with a persisted session", async ({
  page,
}, testInfo) => {
  const settings = new SettingsPage(page);

  await settings.goto();
  await settings.waitForReady();

  const { email } = e2eUserFor(projectBrowser(testInfo.project));
  const expectedName = email.split("@")[0] ?? "";
  await expect(page.locator("#user-edit-name")).toHaveValue(expectedName);
});

test("automation settings save and the pause switch rolls back a failed request", async ({
  page,
}, testInfo) => {
  // Keep the writes local to this page so the seeded candidate stays as is.
  const settings = {
    automationMode: "review_first",
    dailyApplicationCap: 15,
    automationPaused: false,
  };
  await page.route("**/api/nextjob/career/preferences", async (route) => {
    if (route.request().method() === "PUT") {
      expect(route.request().postDataJSON()).toEqual({
        automationMode: "auto_apply",
        dailyApplicationCap: 3,
      });
      settings.automationMode = "auto_apply";
      settings.dailyApplicationCap = 3;
    }
    await route.fulfill({ json: settings });
  });
  await page.route("**/api/nextjob/extension/pause", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ paused: true });
    settings.automationPaused = true;
    await route.fulfill({
      json: { automationPaused: true, dailyApplicationCap: 3 },
    });
  });
  await installConsentBannerHandler(page);
  await new SettingsPage(page).goto();
  const card = page.locator("#automation");
  const pause = card.getByRole("switch", { name: "Pause automation" });
  await card.getByLabel("Preparation mode").selectOption("auto_apply");
  await card.getByLabel("Daily application limit").fill("3");
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card.getByRole("status")).toHaveText(
    "Automation settings saved.",
  );
  await pause.click();
  await expect(pause).toBeChecked();
  await expect(pause).toBeEnabled();
  await page.reload();
  await expect(pause).toBeChecked();
  await expect(card.getByLabel("Daily application limit")).toHaveValue("3");
  await expect(card.getByLabel("Preparation mode")).toHaveValue("auto_apply");
  await testInfo.attach("automation-settings", {
    body: await card.screenshot(),
    contentType: "image/png",
  });

  await page.route("**/api/nextjob/extension/pause", async (route) => {
    await expect(pause).not.toBeChecked();
    await expect(pause).toBeDisabled();
    await route.fulfill({ status: 503 });
  });
  await pause.click();
  await expect(card.getByRole("alert")).toBeVisible();
  await expect(pause).toBeChecked();
  await expect(pause).toBeEnabled();
});
