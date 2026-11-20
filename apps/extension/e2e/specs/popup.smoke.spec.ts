import { expect } from "@playwright/test";

import { test } from "../fixtures/extension";
import { PopupPage } from "../pages/popup.page";

// The background relay is covered by content-script.spec.ts: the panel's
// Arabic copy arrives through it.
test("popup renders and reads the session from the server", async ({
  popupPage,
  extensionId,
}) => {
  const popup = new PopupPage(popupPage, extensionId);

  await popup.waitForReady();

  // Signed out is the server's answer to the popup's own request; an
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
