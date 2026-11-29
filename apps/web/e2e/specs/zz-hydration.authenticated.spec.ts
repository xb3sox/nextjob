import { test } from "@playwright/test";

// TEMPORARY diagnostic (draft PR, never merged): print React hydration errors.
for (const path of ["/ar/dashboard", "/dashboard/career", "/dashboard"]) {
  test(`hydration diag ${path}`, async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    const lines: string[] = [];
    page.on("console", (message) => {
      lines.push(`[${message.type()}] ${message.text()}`);
    });
    page.on("pageerror", (error) => lines.push(`[pageerror] ${error.message}`));
    await page.goto(path, { timeout: 150_000 });
    await page.waitForTimeout(8000);
    const found = lines.filter((line) =>
      /ydrat|did not match|Refused|418/u.test(line),
    );
    await testInfo.attach("diag", { body: found.join("\n---\n") });
    throw new Error(`DIAG ${path}\n${found.join("\n---\n")}`);
  });
}
