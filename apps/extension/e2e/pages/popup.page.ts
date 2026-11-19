import { expect, type Page } from "@playwright/test";

import { e2eUser } from "../constants";

export class PopupPage {
  constructor(
    private readonly page: Page,
    private readonly extensionId: string,
  ) {}

  main() {
    return this.page.getByRole("main");
  }

  async open() {
    await this.page.goto(`chrome-extension://${this.extensionId}/popup.html`);
    await this.page.waitForLoadState("domcontentloaded");
  }

  /** The popup's sync line ("Loading your profile…", then the answer). */
  status() {
    return this.main().getByRole("status").first();
  }

  async waitForReady() {
    const main = this.main();

    await expect(main).toBeVisible();
    await expect(main.getByText("NextJob assistant")).toBeVisible();
    // Settles once the background has asked the server about the session.
    await expect(this.status()).not.toHaveText("Loading your profile…", {
      timeout: 15_000,
    });
  }

  signInLink() {
    return this.page.getByRole("link", { name: "Sign in" });
  }

  userMenu() {
    return this.page.getByRole("button", { name: e2eUser.name });
  }
}
