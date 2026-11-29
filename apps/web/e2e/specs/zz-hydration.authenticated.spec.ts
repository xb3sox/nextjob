/* oxlint-disable unicorn/consistent-function-scoping -- temporary diagnostic, runs in the page */
import { test } from "@playwright/test";

// TEMPORARY diagnostic (draft PR, never merged, #550): top-level children
// of head and body as the server sent them and after React recovered.
for (const path of ["/ar/dashboard", "/dashboard/career"]) {
  test(`hydration diag ${path}`, async ({ page }) => {
    const events: string[] = [];
    page.on("pageerror", (error) =>
      events.push(`PAGEERROR ${error.message.slice(0, 60)}`),
    );
    await page.addInitScript(() => {
      const signature = (parent: Element | null) =>
        [...(parent?.childNodes ?? [])].map((node) => {
          if (node.nodeType === 8) return `<!--${node.textContent}-->`;
          if (node.nodeType === 3)
            return `#text(${node.textContent?.trim().slice(0, 20)})`;
          const element = node as Element;
          const attributes = [...element.attributes]
            .filter(
              (attribute) =>
                attribute.name !== "class" &&
                attribute.name !== "style" &&
                attribute.name !== "href",
            )
            .map(
              (attribute) =>
                `${attribute.name}=${attribute.value.slice(0, 30)}`,
            )
            .join(" ");
          return `<${element.tagName.toLowerCase()} ${attributes}>${element.tagName === "SCRIPT" ? (element.textContent ?? "").slice(0, 30) : ""}`;
        });
      const store = window as unknown as { __before?: string[] };
      document.addEventListener("DOMContentLoaded", () => {
        store.__before = [
          "HTML " +
            [...document.documentElement.attributes]
              .map((a) => `${a.name}=${a.value.slice(0, 40)}`)
              .join(" "),
          "--HEAD",
          ...signature(document.head),
          "--BODY",
          ...signature(document.body),
        ];
      });
      (window as unknown as { __signature: typeof signature }).__signature =
        signature;
    });
    await page.goto(path);
    await page.waitForTimeout(6000);
    const result = await page.evaluate(() => {
      const store = window as unknown as {
        __before?: string[];
        __signature: (parent: Element | null) => string[];
      };
      return {
        before: store.__before ?? [],
        after: [
          "HTML " +
            [...document.documentElement.attributes]
              .map((a) => `${a.name}=${a.value.slice(0, 40)}`)
              .join(" "),
          "--HEAD",
          ...store.__signature(document.head),
          "--BODY",
          ...store.__signature(document.body),
        ],
      };
    });
    throw new Error(
      [
        `DIAG ${path}`,
        ...events,
        "=== BEFORE",
        ...result.before.filter(
          (line) => !line.startsWith("<link") && !line.startsWith("<style"),
        ),
        "=== AFTER",
        ...result.after.filter(
          (line) => !line.startsWith("<link") && !line.startsWith("<style"),
        ),
      ].join("\n"),
    );
  });
}
