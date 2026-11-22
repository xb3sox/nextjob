// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ReceiptHashCopy } from "../receipt-hash-copy";

import type { Root } from "react-dom/client";

vi.mock("@workspace/i18n", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const HASH = "a3f9c2d1".repeat(8);

let container: HTMLDivElement;
let root: Root;
let writeText: ReturnType<typeof vi.fn<(text: string) => Promise<void>>>;

beforeEach(() => {
  // React only flushes act() work when it knows it runs under a test.
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  writeText = vi.fn<(text: string) => Promise<void>>(() => Promise.resolve());
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const status = () => container.querySelector('[role="status"]');
const button = () => container.querySelector("button");

describe("ReceiptHashCopy", () => {
  it("offers a labelled button and announces nothing until it is used", () => {
    act(() => root.render(createElement(ReceiptHashCopy, { hash: HASH })));
    expect(button()?.textContent).toContain("copyReceiptHash");
    expect(status()?.textContent).toBe("");
  });

  it("copies the full hash, not the shortened one shown in the badge", async () => {
    act(() => root.render(createElement(ReceiptHashCopy, { hash: HASH })));
    await act(async () => {
      button()?.click();
    });
    expect(writeText).toHaveBeenCalledWith(HASH);
    expect(HASH.length).toBe(64);
  });

  it("announces that the hash was copied to screen readers", async () => {
    act(() => root.render(createElement(ReceiptHashCopy, { hash: HASH })));
    await act(async () => {
      button()?.click();
    });
    expect(status()?.textContent).toContain("receiptHashCopied");
    expect(button()?.textContent).toContain("receiptHashCopied");
  });
});
