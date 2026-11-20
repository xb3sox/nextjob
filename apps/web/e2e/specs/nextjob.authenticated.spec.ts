import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";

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

/** The sections the export checksum covers, in the order it hashes them. */
const CHECKSUMMED_SECTIONS = [
  "profile",
  "claims",
  "evidence",
  "revisions",
  "preferences",
  "reusableAnswers",
  "tailoredDocuments",
  "applications",
  "receipts",
  "interviewStories",
  "interviewSessions",
  "contacts",
  "referrals",
  "notificationState",
] as const;

test("the privacy export's checksum matches its contents", async ({
  request,
}) => {
  const response = await request.get("/api/nextjob/privacy/export");
  expect(response.status()).toBe(200);
  const data = (await response.json()) as Record<string, unknown> & {
    exportMetadata: { sha256Checksum: string };
  };

  const covered = Object.fromEntries(
    CHECKSUMMED_SECTIONS.map((section) => [section, data[section]]),
  );
  const expected = createHash("sha256")
    .update(JSON.stringify(covered))
    .digest("hex");
  expect(data.exportMetadata.sha256Checksum).toBe(expected);
});

test("the Arabic dashboard is right-to-left and translated", async ({
  page,
}) => {
  await page.goto("/ar/dashboard");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(pageHeading(page, "اليوم")).toBeVisible();
});
