import { expect, type Page } from "@playwright/test";

import { webBaseUrl } from "../constants";

const LOGIN_TABS = {
  password: "Password",
  magicLink: "Magic link",
  emailOtp: "OTP",
} as const;

export class LoginPage {
  constructor(private readonly page: Page) {}

  async goto() {
    await this.page.goto(`${webBaseUrl}/auth/login`);
    await expect(this.page).toHaveURL(/\/auth\/login/);
  }

  async waitForReady() {
    // The cookie banner can cover the form; decline it whenever it shows.
    await this.page.addLocatorHandler(
      this.page.getByTestId("consent-banner-root"),
      async () => {
        await this.page.getByRole("button", { name: "Reject All" }).click();
      },
    );
    await expect(
      this.page.getByRole("heading", { name: "Welcome back! 👋" }),
    ).toBeVisible();
  }

  async selectTab(tab: keyof typeof LOGIN_TABS) {
    await this.page.getByRole("tab", { name: LOGIN_TABS[tab] }).click();
  }

  async signIn(email: string, password: string) {
    await this.selectTab("password");
    const emailInput = this.page.locator("#password-login-email");
    const passwordInput = this.page.locator("#password-login-password");
    // Opened from the popup, the page can still be hydrating: a value typed
    // before then is reset. Fill until both values hold.
    await expect(async () => {
      await emailInput.fill(email);
      await passwordInput.fill(password);
      await expect(emailInput).toHaveValue(email, { timeout: 1000 });
      await expect(passwordInput).toHaveValue(password, { timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    await this.page
      .locator("#password-login-form button[type='submit']")
      .click();
  }

  /** The dashboard opens on Today: its page heading is the ready signal. */
  async waitForDashboard() {
    await expect(this.page).toHaveURL(/\/dashboard/);
    await expect(
      this.page.getByRole("main").getByRole("heading", { level: 1 }),
    ).toBeVisible();
  }

  async requestMagicLink(email: string) {
    await this.selectTab("magicLink");
    await this.page.locator("#magic-link-login-email").fill(email);
    await this.page
      .locator("#magic-link-login-form button[type='submit']")
      .click();
    await expect(
      this.page.getByRole("heading", { name: "Success!" }),
    ).toBeVisible();
  }

  async requestEmailOtp(email: string) {
    await this.selectTab("emailOtp");
    await this.page.locator("#email-otp-login-email").fill(email);
    await this.page
      .locator("#email-otp-login-form button[type='submit']")
      .click();
    await expect(
      this.page.getByText(/We sent a 6-digit code to/),
    ).toBeVisible();
  }

  async verifyEmailOtp(otp: string) {
    const otpInput = this.page.locator('input[autocomplete="one-time-code"]');
    await otpInput.fill(otp);
  }
}
