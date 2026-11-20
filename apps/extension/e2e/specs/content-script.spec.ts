import { expect } from "@playwright/test";

import { webBaseUrl } from "../constants";
import { test } from "../fixtures/extension";

import type { BrowserContext } from "@playwright/test";

/**
 * The in-page panel on an application form. The page is served by the test
 * (no network): the content script runs on *.greenhouse.io and recognizes
 * Greenhouse's #application_form.
 */
const JOB_URL = "https://boards.greenhouse.io/acme/jobs/1";
const APPLICATION_PAGE = `<!doctype html>
<html lang="en">
  <head><title>Platform Engineer at Acme</title></head>
  <body>
    <h1>Platform Engineer</h1>
    <form id="application_form" action="https://boards.greenhouse.io/apply" method="POST">
      <label for="first_name">First Name</label>
      <input id="first_name" name="job_application[first_name]" required />
      <label for="email">Email</label>
      <input id="email" name="job_application[email]" type="email" required />
      <button type="submit">Submit Application</button>
    </form>
  </body>
</html>`;

const openApplicationPage = async (context: BrowserContext) => {
  await context.route(JOB_URL, (route) =>
    route.fulfill({ contentType: "text/html", body: APPLICATION_PAGE }),
  );
  const page = await context.newPage();
  await page.goto(JOB_URL);
  return page;
};

/** The extension reads its language from the web app's locale cookie. */
const setLocale = async (context: BrowserContext, locale: string) => {
  await context.addCookies([
    { name: "locale", value: locale, url: webBaseUrl },
  ]);
};

test("the in-page panel shows on an application form, in English", async ({
  context,
}) => {
  await setLocale(context, "en");
  const page = await openApplicationPage(context);

  const save = page.getByRole("button", { name: "Save to NextJob" });
  await expect(save).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole("button", {
      name: /^NextJob autofill \(GREENHOUSE • \d+ fields?\)$/,
    }),
  ).toBeVisible();
  await expect(page.locator('[dir="ltr"]', { has: save })).toBeVisible();
  await page.close();
});

test("the in-page panel follows the extension's language: Arabic, right to left", async ({
  context,
}) => {
  await setLocale(context, "ar");
  const page = await openApplicationPage(context);

  const save = page.getByRole("button", { name: "حفظ في NextJob" });
  await expect(save).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole("button", {
      // Platform and count filled in, worded for Arabic's number forms.
      name: /^تعبئة تلقائية بـ NextJob \(GREENHOUSE • (حقل واحد|حقلان|\d+ حقول|\d+ حقلًا|\d+ حقل)\)$/,
    }),
  ).toBeVisible();
  await expect(page.locator('[dir="rtl"]', { has: save })).toBeVisible();
  await expect(page.getByText("Save to NextJob")).toHaveCount(0);

  // Status lines are translated too: signed out, autofill cannot load a
  // profile and says so in Arabic.
  await page.getByRole("button", { name: /^تعبئة تلقائية بـ NextJob/ }).click();
  await expect(page.getByRole("status")).toHaveText(
    "تعذر تحميل ملفك. يرجى تسجيل الدخول.",
  );
  await page.close();
});
