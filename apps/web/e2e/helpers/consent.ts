import { expect, type Page } from "@playwright/test";

/**
 * Auto-dismiss the c15t consent banner when it would intercept clicks.
 * Cache Components keeps overlays more sticky across navigations, so auth
 * flows need this for reliable submit clicks.
 */
export const installConsentBannerHandler = async (page: Page) => {
  await page.addLocatorHandler(
    page.getByTestId("consent-banner-root"),
    async () => {
      await page.getByRole("button", { name: "Accept All" }).click();
    },
  );
};

const PRIVACY_CONSENT_TITLE = "Before NextJob works with your data";

/**
 * Answers NextJob's data-processing consent step if it is asked: allow
 * processing, leave AI off (so journeys never call a model). The answer is
 * stored on the account, so the step must not come back after a reload.
 */
export const answerPrivacyConsentIfAsked = async (page: Page) => {
  const dialog = page.getByRole("dialog", { name: PRIVACY_CONSENT_TITLE });
  const isAsked = await dialog
    .waitFor({ state: "visible", timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  if (!isAsked) return;

  await dialog
    .getByRole("checkbox", { name: "Store and process my career data" })
    .check();
  await expect(
    dialog.getByRole("checkbox", { name: /Use AI to draft/ }),
  ).not.toBeChecked();
  await dialog.getByRole("button", { name: "Save my choices" }).click();
  await expect(dialog).toBeHidden();

  await page.reload();
  await expect(
    page.getByRole("dialog", { name: PRIVACY_CONSENT_TITLE }),
  ).toBeHidden();
};
