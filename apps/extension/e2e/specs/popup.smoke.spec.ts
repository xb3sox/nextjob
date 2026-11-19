import { expect } from "@playwright/test";

import { test } from "../fixtures/extension";
import { PopupPage } from "../pages/popup.page";

test("popup renders and background messaging responds", async ({
  popupPage,
  extensionId,
}) => {
  const popup = new PopupPage(popupPage, extensionId);

  await popup.waitForReady();

  // Signed out is the server's answer, relayed by the background; an
  // unreachable server would say so instead.
  await expect(popup.status()).toHaveText(
    "Sign in to NextJob to use autofill.",
  );
});

test("popup shows sign-in affordance when logged out", async ({
  popupPage,
  extensionId,
}) => {
  const popup = new PopupPage(popupPage, extensionId);

  await popup.waitForReady();
  await expect(popup.signInLink()).toBeVisible();
});
