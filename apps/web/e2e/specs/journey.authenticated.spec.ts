import { expect, test, type Page } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

/**
 * The candidate's core loop, end to end against a production build. Every
 * change is checked after a reload, so it must have come back from the
 * database rather than from the page's memory.
 */

const runId = Date.now().toString(36);

const quickAdd = (page: Page) => {
  const input = page.getByRole("textbox", {
    name: "Quickly add a role, skill, or achievement",
  });
  return {
    input,
    submit: page
      .getByRole("group")
      .filter({ has: input })
      .getByRole("button", { name: "Add", exact: true }),
  };
};

/**
 * Resolves once the router.refresh() a save triggers has been applied: its
 * RSC response has arrived and React has had time to commit it.
 */
const afterRefresh = (page: Page) => {
  const response = page.waitForResponse(
    (r) => r.request().method() === "GET" && Boolean(r.request().headers().rsc),
  );
  return async () => {
    await response;
    await page.waitForTimeout(1500);
  };
};

const isShellKept = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { __shell?: Element | null }).__shell?.isConnected,
  );

test("a career detail added in My Career survives a reload, and dismissing it does too", async ({
  page,
}) => {
  const detail = `Led the accessibility audit of the checkout flow ${runId}`;

  await page.goto(pathsConfig.dashboard.user.career);
  await page.evaluate(() => {
    (window as unknown as { __shell?: Element | null }).__shell =
      document.querySelector('[data-slot="sidebar-wrapper"]');
  });
  const { input, submit } = quickAdd(page);
  await input.fill(detail);
  const added = afterRefresh(page);
  await submit.click();
  await expect(page.getByText(detail).first()).toBeVisible();
  // After the refresh that follows the save, the dashboard shell must still
  // be the same element: updated, not remounted (#355).
  await added();
  expect(await isShellKept(page)).toBe(true);

  await page.reload();
  const pending = page.getByText(detail).first();
  await expect(pending).toBeVisible();

  // Claims wait for review before an application can cite them.
  const review = page
    .locator("div", { has: pending })
    .filter({ has: page.getByRole("button", { name: "Dismiss" }) })
    .last();
  await review.getByRole("button", { name: "Dismiss" }).click();
  const confirm = page.getByRole("dialog", { name: "Dismiss this item?" });
  const dismissed = afterRefresh(page);
  await confirm.getByRole("button", { name: "Dismiss" }).click();
  await expect(confirm).toBeHidden();
  // Its confirmation survives the refresh that follows the save (#355).
  await dismissed();
  await expect(
    page.getByRole("status").filter({ hasText: "Profile updated." }),
  ).toBeVisible();
  await expect(page.getByText(detail)).toHaveCount(0);

  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: "My Career" }),
  ).toBeVisible();
  await expect(page.getByText(detail)).toHaveCount(0);
});

test("a saved job stays saved after a reload and shows under Saved", async ({
  page,
}) => {
  await page.goto(pathsConfig.dashboard.user.jobs);
  await expect(
    page.getByRole("heading", { level: 1, name: "Find Jobs" }),
  ).toBeVisible();

  // Global setup writes this listing (setup/e2e-database.mjs).
  const title = "E2E Fixture Frontend Engineer";
  const name = `Save ${title}`;
  // A running server refreshes its catalog at most once a minute.
  await expect(async () => {
    await page.reload();
    await expect(page.getByRole("button", { name, exact: true })).toBeVisible({
      timeout: 3000,
    });
  }).toPass({ timeout: 75_000 });
  const toggle = page.getByRole("button", { name, exact: true });
  if ((await toggle.getAttribute("aria-pressed")) === "true") {
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
  }

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");

  await page.reload();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");

  // Switching to Saved straight away must show the saved state, not the
  // list as it was when the page loaded.
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(
    page.getByRole("heading", { level: 2, name: title }).first(),
  ).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");

  // Unsaving from the Saved view removes it there and everywhere.
  await toggle.click();
  await expect(toggle).toHaveCount(0);
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(page.getByRole("button", { name, exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await page.reload();
  await expect(page.getByRole("button", { name, exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});

test("Today and Applications show the candidate's queue", async ({ page }) => {
  await page.goto(pathsConfig.dashboard.user.index);
  await expect(
    page.getByRole("main").getByRole("heading", { level: 1, name: "Today" }),
  ).toBeVisible();

  // The sidebar keeps its other menu panels inert; use the live one.
  await page
    .locator('a[data-sidebar="menu-button"]:not([inert] *)')
    .getByText("Applications", { exact: true })
    .click();
  await expect(page).toHaveURL(/\/dashboard\/applications/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Applications" }),
  ).toBeVisible();
});
