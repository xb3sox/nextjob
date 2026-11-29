/* oxlint-disable unicorn/consistent-function-scoping -- temporary diagnostic, runs in the page */
import { test } from "@playwright/test";

// TEMPORARY diagnostic (draft PR, never merged, #550): record the subtrees
// React removes and inserts while recovering from hydration error 418.
for (const path of ["/ar/dashboard", "/dashboard/career", "/dashboard"]) {
  test(`hydration diag ${path}`, async ({ page }) => {
    const events: string[] = [];
    page.on("pageerror", (error) =>
      events.push(`PAGEERROR ${error.message.slice(0, 80)}`),
    );
    page.on("console", (message) => {
      if (message.type() === "error")
        events.push(`CONSOLE ${message.text().slice(0, 300)}`);
    });
    await page.addInitScript(() => {
      const log: string[] = [];
      (window as unknown as { __log: string[] }).__log = log;
      const show = (node: Node) =>
        node.nodeType === 1
          ? (node as Element).outerHTML.replaceAll(/\s+/gu, " ").slice(0, 400)
          : `#text:${node.textContent?.slice(0, 80)}`;
      new MutationObserver((records) => {
        for (const record of records) {
          const target = record.target as Element;
          const where = `${target.nodeName}${target.id ? `#${target.id}` : ""}.${(target.getAttribute?.("class") ?? "").slice(0, 60)}`;
          for (const node of record.removedNodes) {
            if (node.nodeName === "TEMPLATE" || node.nodeName === "SCRIPT")
              continue;
            log.push(
              `${Math.round(performance.now())} REMOVED in ${where}: ${show(node)}`,
            );
          }
          for (const node of record.addedNodes) {
            if (node.nodeName === "SCRIPT" || node.nodeName === "TEMPLATE")
              continue;
            log.push(
              `${Math.round(performance.now())} ADDED in ${where}: ${show(node)}`,
            );
          }
        }
      }).observe(document, { childList: true, subtree: true });
    });
    await page.goto(path);
    await page.waitForTimeout(6000);
    const log = await page.evaluate(
      () => (window as unknown as { __log: string[] }).__log,
    );
    const kept = log.filter(
      (line) => !line.includes("<link") && !line.includes("<style"),
    );
    const first = kept.findIndex((line) => line.includes(" REMOVED "));
    const shown = kept.slice(Math.max(0, first - 5)).slice(0, 60);
    throw new Error(
      [`DIAG ${path} firstRemoved=${first}`, ...events, ...shown].join("\n"),
    );
  });
}
