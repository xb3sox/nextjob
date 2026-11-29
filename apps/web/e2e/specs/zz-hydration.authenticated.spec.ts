/* oxlint-disable unicorn/consistent-function-scoping -- temporary diagnostic, runs in the page */
import { test } from "@playwright/test";

// TEMPORARY diagnostic (draft PR, never merged): compare the server HTML
// with the hydrated DOM to find what React's error 418 is about.
for (const path of ["/ar/dashboard", "/dashboard/career"]) {
  test(`hydration diag ${path}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message.slice(0, 120)));
    const html = await (await page.request.get(path)).text();
    await page.goto(path);
    await page.waitForTimeout(6000);
    const report = await page.evaluate((serverHtml) => {
      const server = new DOMParser().parseFromString(serverHtml, "text/html");
      const describe = (root: Document) =>
        [...root.querySelectorAll("body *")]
          .filter((el) => !["SCRIPT", "STYLE", "TEMPLATE"].includes(el.tagName))
          .map(
            (el) =>
              `${el.tagName.toLowerCase()}${el.getAttribute("data-slot") ? `[${el.getAttribute("data-slot")}]` : ""}:${[
                ...el.childNodes,
              ]
                .filter((node) => node.nodeType === 3)
                .map((node) => node.textContent?.trim())
                .filter(Boolean)
                .join("|")}`,
          );
      const a = describe(server);
      const b = describe(document);
      const onlyServer = a.filter((line) => !b.includes(line));
      const onlyClient = b.filter((line) => !a.includes(line));
      return {
        counts: [a.length, b.length],
        onlyServer: onlyServer.slice(0, 40),
        onlyClient: onlyClient.slice(0, 40),
      };
    }, html);
    throw new Error(
      `DIAG ${path} errors=${JSON.stringify(errors)}\n${JSON.stringify(report, null, 1)}`,
    );
  });
}
