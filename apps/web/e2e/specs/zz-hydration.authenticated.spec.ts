/* oxlint-disable unicorn/consistent-function-scoping -- temporary diagnostic, runs in the page */
import { test } from "@playwright/test";

// TEMPORARY diagnostic (draft PR, never merged, #550): the element tree as
// the server sent it and after React recovered, around the first difference.
for (const path of ["/ar/dashboard", "/dashboard/career"]) {
  test(`hydration diag ${path}`, async ({ page }) => {
    const events: string[] = [];
    page.on("pageerror", (error) =>
      events.push(`PAGEERROR ${error.message.slice(0, 60)}`),
    );
    await page.addInitScript(() => {
      const walk = (root: Element, depth: number, out: string[]) => {
        for (const child of root.children) {
          if (
            ["SCRIPT", "TEMPLATE", "STYLE", "LINK", "META"].includes(
              child.tagName,
            )
          ) {
            continue;
          }
          if (child.hasAttribute("hidden") && child.id.startsWith('S:')) continue;
          const slot = child.getAttribute("data-slot");
          const text = [...child.childNodes]
            .filter((node) => node.nodeType === 3)
            .map((node) => node.textContent?.trim())
            .filter(Boolean)
            .join("|")
            .slice(0, 30);
          out.push(
            `${"  ".repeat(depth)}${child.tagName.toLowerCase()}${slot ? `[${slot}]` : ""}${text ? ` "${text}"` : ""}`,
          );
          walk(child, depth + 1, out);
        }
        return out;
      };
      const store = window as unknown as {
        __before?: string[];
        __walk: typeof walk;
      };
      store.__walk = walk;
      document.addEventListener("DOMContentLoaded", () => {
        store.__before = walk(document.body, 0, []);
      });
    });
    await page.goto(path);
    await page.waitForTimeout(6000);
    const { before, after } = await page.evaluate(() => {
      const store = window as unknown as {
        __before?: string[];
        __walk: (root: Element, depth: number, out: string[]) => string[];
      };
      return {
        before: store.__before ?? [],
        after: store.__walk(document.body, 0, []),
      };
    });
    let first = 0;
    while (first < before.length && before[first] === after[first]) first += 1;
    throw new Error(
      [
        `DIAG ${path} lines=${before.length}/${after.length} firstDiff=${first}`,
        ...events,
        "=== BEFORE",
        ...before.slice(Math.max(0, first - 8), first + 12),
        "=== AFTER",
        ...after.slice(Math.max(0, first - 8), first + 12),
      ].join("\n"),
    );
  });
}
