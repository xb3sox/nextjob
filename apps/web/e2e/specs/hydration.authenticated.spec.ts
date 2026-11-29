import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

/**
 * Dashboard pages hydrate without errors (#550). PostHog starts before
 * React hydrates and loads extra scripts; placed in <body>, they broke
 * hydration (React error 418) and React rendered the whole page again,
 * dropping anything the user had focused or typed.
 */
const HYDRATION_ERROR = /Minified React error #418|Hydration failed/u;
const POSTHOG_SCRIPT = 'script[src*="posthog.com/static/"]';

for (const path of [
  pathsConfig.dashboard.user.index,
  `/ar${pathsConfig.dashboard.user.index}`,
  pathsConfig.dashboard.user.career,
]) {
  test(`${path} hydrates without errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && HYDRATION_ERROR.test(message.text())) {
        errors.push(message.text());
      }
    });

    await page.goto(path);

    // The script PostHog adds at start-up lands in <head>, not <body>.
    const script = page.locator(POSTHOG_SCRIPT).first();
    await expect(script).toBeAttached();
    expect(
      await script.evaluate((element) => element.parentElement?.tagName),
    ).toBe("HEAD");

    // Hydrated: the sidebar toggle responds.
    const sidebar = page.locator('[data-slot="sidebar"][data-state]').first();
    const state = await sidebar.getAttribute("data-state");
    await page.locator('[data-sidebar="trigger"]').first().click();
    await expect(sidebar).not.toHaveAttribute("data-state", state ?? "");

    expect(errors).toEqual([]);
  });
}
