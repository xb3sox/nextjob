import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

const pageHeading = (page: import("@playwright/test").Page, name: string) =>
  page.getByRole("main").getByRole("heading", { level: 1, name });

test("the dashboard opens on Today", async ({ page }) => {
  await page.goto(pathsConfig.dashboard.user.index);
  await expect(pageHeading(page, "Today")).toBeVisible();
});

test.describe("each workspace renders its page", () => {
  const WORKSPACES = [
    [pathsConfig.dashboard.user.jobs, "Find Jobs"],
    [pathsConfig.dashboard.user.applications, "Applications"],
    [pathsConfig.dashboard.user.career, "My Career"],
    [pathsConfig.dashboard.user.interview, "Interview Prep"],
    [pathsConfig.dashboard.user.network, "Network"],
  ] as const;

  for (const [path, title] of WORKSPACES) {
    test(title, async ({ page }) => {
      await page.goto(path);
      await expect(pageHeading(page, title)).toBeVisible();
    });
  }
});

test("the privacy export returns a checksummed bundle", async ({ request }) => {
  const response = await request.get("/api/nextjob/privacy/export");
  expect(response.status()).toBe(200);
  const data: unknown = await response.json();
  expect(data).toMatchObject({
    exportMetadata: { sha256Checksum: expect.stringMatching(/^[0-9a-f]{64}$/) },
  });
});

test("the Arabic dashboard is right-to-left and translated", async ({
  page,
}) => {
  await page.goto("/ar/dashboard");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(pageHeading(page, "اليوم")).toBeVisible();
});
