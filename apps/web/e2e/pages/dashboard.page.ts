import { expect, type Page } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

export class DashboardPage {
  constructor(private readonly page: Page) {}

  async goto() {
    await this.page.goto(pathsConfig.dashboard.user.index);
    await expect(this.page).toHaveURL(/\/dashboard/);
  }

  /** The dashboard opens on Today: its page heading is the ready signal. */
  async waitForReady() {
    await expect(this.page).toHaveURL(/\/dashboard/);
    await expect(
      this.page.getByRole("main").getByRole("heading", { level: 1 }),
    ).toBeVisible();
  }
}
