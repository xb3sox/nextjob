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
          if (child.hasAttribute("hidden") && child.id.startsWith("S:"))
            continue;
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
      // The server's shell, as React removes it to client-render the root.
      new MutationObserver((records) => {
        if (store.__before) return;
        for (const record of records) {
          for (const node of record.removedNodes) {
            if (
              node.nodeType === 1 &&
              (node as Element).getAttribute("data-slot") === "sidebar-wrapper"
            ) {
              const holder = document.createElement("div");
              holder.append(node.cloneNode(true));
              store.__before = walk(holder, 0, []);
              return;
            }
          }
        }
      }).observe(document, { childList: true, subtree: true });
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
        after: store.__walk(
          (() => {
            const holder = document.createElement("div");
            const wrapper = document.querySelector(
              '[data-slot="sidebar-wrapper"]',
            );
            if (wrapper) holder.append(wrapper.cloneNode(true));
            return holder;
          })(),
          0,
          [],
        ),
      };
    });
    // Drop the sidebar (a Suspense fallback before, content after).
    const withoutSidebar = (lines: string[]) => {
      const out: string[] = [];
      let skipping = false;
      for (const line of lines) {
        if (line === "  aside" || line === "  div[sidebar]") {
          skipping = true;
          out.push("  <sidebar>");
          continue;
        }
        if (skipping && /^ {4}/u.test(line)) continue;
        skipping = false;
        out.push(line);
      }
      return out;
    };
    const left = withoutSidebar(before);
    const right = withoutSidebar(after);
    let first = 0;
    while (first < left.length && left[first] === right[first]) first += 1;
    throw new Error(
      [
        `DIAG ${path} lines=${before.length}/${after.length} firstDiff=${first}`,
        ...events,
        "=== BEFORE",
        ...left.slice(Math.max(0, first - 6), first + 25),
        "=== AFTER",
        ...right.slice(Math.max(0, first - 6), first + 25),
      ].join("\n"),
    );
  });
}
