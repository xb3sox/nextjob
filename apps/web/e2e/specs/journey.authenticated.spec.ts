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
 * Claims awaiting review, from the sidebar's My Career badge. The sidebar
 * is server-rendered, so the count changes only once the router.refresh()
 * a save triggers has been applied: a deterministic "refresh committed"
 * signal.
 */
const pendingClaimsBadge = (page: Page) =>
  page.evaluate(() => {
    const link = [
      ...document.querySelectorAll<HTMLAnchorElement>(
        'a[data-sidebar="menu-button"][href$="/dashboard/career"]',
      ),
    ].find((a) => !a.closest("[inert]"));
    const badge = link
      ?.closest('[data-sidebar="menu-item"]')
      ?.querySelector('[data-sidebar="menu-badge"]');
    return Number(badge?.textContent ?? 0);
  });

type Probe = Window & { __kept?: Record<string, Element | null> };

/** Remembers elements so a later check can tell updated from remounted. */
const remember = (page: Page, selectors: Record<string, string>) =>
  page.evaluate((entries) => {
    (window as Probe).__kept = Object.fromEntries(
      Object.entries(entries).map(([name, selector]) => [
        name,
        document.querySelector(selector),
      ]),
    );
  }, selectors);

/** Names of remembered elements that are no longer in the page. */
const replaced = (page: Page) =>
  page.evaluate(() =>
    Object.entries((window as Probe).__kept ?? {})
      .filter(([, element]) => !element?.isConnected)
      .map(([name]) => name),
  );

const SHELL = {
  shell: '[data-slot="sidebar-wrapper"]',
  main: "main",
};

test("a career detail added in My Career survives a reload, and dismissing it does too", async ({
  page,
}) => {
  const detail = `Led the accessibility audit of the checkout flow ${runId}`;

  await page.goto(pathsConfig.dashboard.user.career);
  const before = await pendingClaimsBadge(page);
  await remember(page, SHELL);
  const { input, submit } = quickAdd(page);
  await input.fill(detail);
  await submit.click();
  // Waits on an API write; under parallel load it can take more than 5 s.
  await expect(page.getByText(detail).first()).toBeVisible({
    timeout: 15_000,
  });
  // Once the refresh after the save is applied (the badge counts the new
  // claim), the page around it was updated, not remounted (#355).
  await expect.poll(() => pendingClaimsBadge(page)).toBe(before + 1);
  expect(await replaced(page)).toEqual([]);

  await page.reload();
  const pending = page.getByText(detail).first();
  await expect(pending).toBeVisible();

  // Claims wait for review before an application can cite them.
  const review = page
    .getByRole("region", { name: "Needs Review Queue" })
    .getByRole("listitem")
    .filter({ has: pending });
  await review.getByRole("button", { name: "Dismiss" }).click();
  const confirm = page.getByRole("dialog", { name: "Dismiss this item?" });
  await remember(page, SHELL);
  // Record the confirmation the moment it is first inserted, which is before
  // the refresh can be applied, so a remount cannot swap in a copy unseen.
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const kept = (window as Probe).__kept ?? {};
      if (kept.status) return;
      const status = [...document.querySelectorAll('[role="status"]')].find(
        (el) => el.textContent?.includes("Profile updated."),
      );
      if (!status) return;
      kept.status = status;
      (window as Probe).__kept = kept;
      observer.disconnect();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  });
  await confirm.getByRole("button", { name: "Dismiss" }).click();
  await expect(confirm).toBeHidden();

  // The confirmation shown before the refresh is the same element after it.
  const status = page
    .getByRole("status")
    .filter({ hasText: "Profile updated." });
  await expect(status).toBeVisible();
  await expect.poll(() => pendingClaimsBadge(page)).toBe(before);
  expect(
    await page.evaluate(() => Boolean((window as Probe).__kept?.status)),
  ).toBe(true);
  expect(await replaced(page)).toEqual([]);
  await expect(status).toBeVisible();
  await expect(page.getByText(detail)).toHaveCount(0);

  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: "My Career" }),
  ).toBeVisible();
  await expect(page.getByText(detail)).toHaveCount(0);
});

/**
 * Clicks a save toggle and waits for the server to answer. The toggle shows
 * the new state at once (optimistic), so a reload right after the click could
 * outrun the save it is meant to check.
 */
const saveRequest = async (page: Page, click: () => Promise<void>) => {
  const saved = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      r.url().endsWith("/api/nextjob/jobs/save"),
  );
  await click();
  expect((await saved).ok()).toBe(true);
};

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
    await saveRequest(page, () => toggle.click());
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
  }

  await saveRequest(page, () => toggle.click());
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
  await saveRequest(page, () => toggle.click());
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

test("switching to Arabic preserves the selected application", async ({
  page,
}) => {
  const prepared = await page.request.post(
    "/api/nextjob/applications/prepare",
    { data: { jobId: "job-e2e-fixture", language: "en" } },
  );
  expect(prepared.ok()).toBe(true);
  const { application } = (await prepared.json()) as {
    application: { id: string; roleTitle: string };
  };
  const applications = pathsConfig.dashboard.user.applications;
  await page.goto(`${applications}?id=${encodeURIComponent(application.id)}`);
  await page
    .getByRole("combobox", { name: /change language/i })
    .first()
    .click();
  await page.getByRole("option", { name: "العربية" }).click();
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === `/ar${applications}` &&
      url.searchParams.get("id") === application.id,
  );
  await expect(
    page.getByRole("region", { name: "ردود جهة التوظيف" }),
  ).toBeVisible();
});

test.describe("employer deadlines in Applications", () => {
  test.use({ timezoneId: "Asia/Riyadh" });

  test("saves and edits a cross-zone reply deadline across DST", async ({
    page,
  }) => {
    const prepared = await page.request.post(
      "/api/nextjob/applications/prepare",
      {
        data: { jobId: "job-e2e-fixture", language: "en" },
      },
    );
    expect(prepared.ok()).toBe(true);
    const { application } = (await prepared.json()) as {
      application: { id: string };
    };
    await page.goto(
      `${pathsConfig.dashboard.user.applications}?id=${encodeURIComponent(application.id)}`,
    );
    const section = page.getByRole("region", { name: "Employer responses" });
    const source = `Fictional recruiter ${crypto.randomUUID()}`;
    await section.getByRole("button", { name: "Add response" }).click();
    await section
      .getByLabel("Source (for example, recruiter email)")
      .fill(source);
    const deadline = section.getByLabel("Reply deadline (optional)", {
      exact: true,
    });
    const zone = section.getByLabel("Deadline time zone");
    const save = section.getByRole("button", { name: "Save", exact: true });
    await deadline.fill("2026-07-01T10:00");
    await expect(zone).toHaveValue("Asia/Riyadh");
    await zone.selectOption("America/New_York");
    const savedDeadline = async () => {
      const response = page.waitForResponse(
        (res) =>
          res.url().endsWith("/api/nextjob/applications/replies") &&
          res.request().method() === "POST",
      );
      await save.click();
      const result = await response;
      expect(result.ok()).toBe(true);
      const payload = (await result.json()) as {
        replyTracking: {
          entries: {
            source: string;
            deadline: { at: string; timeZone: string };
          }[];
        };
      };
      return payload.replyTracking.entries.find(
        (item) => item.source === source,
      )?.deadline;
    };
    expect(await savedDeadline()).toEqual({
      at: "2026-07-01T14:00:00.000Z",
      timeZone: "America/New_York",
    });
    await page.reload();
    const row = section.getByRole("listitem").filter({ hasText: source });
    await expect(row).toContainText("America/New_York");
    await row.getByRole("button", { name: "Correct entry" }).click();
    await expect(deadline).toHaveValue("2026-07-01T10:00");
    await expect(zone).toHaveValue("America/New_York");
    await deadline.fill("2026-03-08T02:30");
    await expect(save).toBeDisabled();
    await deadline.fill("2026-11-01T01:30");
    const occurrence = section.getByLabel(
      "This time occurs twice. Which one did the employer mean?",
    );
    await occurrence.selectOption("2026-11-01T06:30:00.000Z");
    expect(await savedDeadline()).toEqual({
      at: "2026-11-01T06:30:00.000Z",
      timeZone: "America/New_York",
    });
    await page.reload();
    await row.getByRole("button", { name: "Correct entry" }).click();
    await expect(deadline).toHaveValue("2026-11-01T01:30");
    await expect(occurrence).toHaveValue("2026-11-01T06:30:00.000Z");
  });
});
