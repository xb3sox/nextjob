import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

/**
 * Dashboard pages hydrate without errors (#550). PostHog starts before
 * React hydrates and loads extra scripts; placed in <body>, they broke
 * hydration (React error 418) and React rendered the whole page again,
 * dropping anything the user had focused or typed.
 */
const HYDRATION_ERROR = /Minified React error #418|Hydration failed/u;
const AUTOCAPTURE_SCRIPT = "**/static/**/exception-autocapture.js*";

for (const path of [
  pathsConfig.dashboard.user.index,
  `/ar${pathsConfig.dashboard.user.index}`,
  pathsConfig.dashboard.user.career,
  "/",
  "/pricing",
]) {
  test(`${path} hydrates without errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && HYDRATION_ERROR.test(message.text())) {
        errors.push(message.text());
      }
    });
    // Served locally, so the check does not depend on PostHog's CDN.
    await page.route(AUTOCAPTURE_SCRIPT, (route) =>
      route.fulfill({ contentType: "text/javascript", body: "" }),
    );

    await page.goto(path);

    // The script PostHog adds at start-up lands in <head>, not <body>.
    if (path.includes("dashboard"))
      await expect
        .poll(() =>
          page.evaluate(() => {
            const script = document.querySelector(
              'script[src*="exception-autocapture.js"]',
            );
            return script?.parentElement?.tagName ?? null;
          }),
        )
        .toBe("HEAD");

    if (!path.includes("dashboard")) {
      await page.waitForTimeout(4000);
      expect(errors).toEqual([]);
      return;
    }
    // Hydrated: the sidebar toggle responds (retried until React has
    // attached its handler).
    const sidebar = page.locator('[data-slot="sidebar"][data-state]').first();
    const state = await sidebar.getAttribute("data-state");
    await expect(async () => {
      if ((await sidebar.getAttribute("data-state")) === state) {
        await page.locator('[data-sidebar="trigger"]').first().click();
      }
      expect(await sidebar.getAttribute("data-state")).not.toBe(state);
    }).toPass();

    expect(errors).toEqual([]);
  });
}
