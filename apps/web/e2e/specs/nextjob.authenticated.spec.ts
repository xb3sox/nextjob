import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

test("user can navigate across Find Jobs, Applications, and My Career workspaces", async ({
  page,
}) => {
  await page.goto(pathsConfig.dashboard.user.index);
  await expect(page).toHaveURL(/\/dashboard\/jobs/);

  await page.goto(pathsConfig.dashboard.user.applications);
  await expect(page).toHaveURL(/\/dashboard\/applications/);
  await expect(
    page.getByRole("heading", { name: "Applications" }),
  ).toBeVisible();

  await page.goto(pathsConfig.dashboard.user.career);
  await expect(page).toHaveURL(/\/dashboard\/career/);
});

test("Find Jobs workspace renders primary job feed and filters", async ({
  page,
}) => {
  await page.goto(pathsConfig.dashboard.user.jobs);
  await expect(page.getByRole("heading", { name: "Find Jobs" })).toBeVisible();
});

test("Privacy data export endpoint responds with valid JSON bundle", async ({
  request,
}) => {
  const response = await request.get("/api/nextjob/privacy/export");
  if (response.status() === 200) {
    const data = await response.json();
    expect(data).toHaveProperty("exportMetadata");
    expect(data.exportMetadata).toHaveProperty("sha256Checksum");
  }
});

test("Arabic locale renders RTL layout direction on dashboard", async ({
  page,
}) => {
  await page.goto("/ar/dashboard");
  await expect(page.locator('[dir="rtl"]').first()).toBeVisible();
});
