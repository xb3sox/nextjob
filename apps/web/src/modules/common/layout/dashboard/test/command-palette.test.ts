// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CommandPalette } from "../command-palette";

import type { Menu } from "../sidebar/types";
import type { Root } from "react-dom/client";

const push = vi.fn<(href: string) => void>();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

vi.mock("@workspace/i18n", () => ({
  isKey: () => true,
  useTranslation: () => ({ t: (key: string) => key, i18n: {} }),
}));

const menu: Menu = [
  {
    items: [
      { title: "today", href: "/dashboard", icon: null },
      { title: "applications", href: "/dashboard/applications", icon: null },
    ],
  },
];

let container: HTMLDivElement;
let root: Root;
const fetchSpy = vi.fn<typeof fetch>();

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  // cmdk measures and scrolls; jsdom has neither.
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal("fetch", fetchSpy);
  push.mockClear();
  fetchSpy.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(createElement(CommandPalette, { menu })));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const pressK = (init: KeyboardEventInit = { ctrlKey: true }) => {
  const event = new KeyboardEvent("keydown", {
    key: "k",
    bubbles: true,
    cancelable: true,
    ...init,
  });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
};

const dialog = () => document.querySelector('[role="dialog"]');
const items = () => [...document.querySelectorAll("[cmdk-item]")];

describe("CommandPalette", () => {
  it("has a visible trigger for touch and screen readers, closed at first", () => {
    expect(container.querySelector("button")).not.toBeNull();
    expect(dialog()).toBeNull();
  });

  it("opens and closes with Ctrl+K and Cmd+K", () => {
    pressK({ ctrlKey: true });
    expect(dialog()).not.toBeNull();
    pressK({ ctrlKey: true });
    expect(dialog()).toBeNull();
    pressK({ metaKey: true });
    expect(dialog()).not.toBeNull();
  });

  it("ignores K without a modifier and an already handled shortcut", () => {
    pressK({});
    expect(dialog()).toBeNull();

    const handled = new KeyboardEvent("keydown", {
      key: "k",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    handled.preventDefault();
    act(() => {
      window.dispatchEvent(handled);
    });
    expect(dialog()).toBeNull();
  });

  it("lists the pages from the menu", () => {
    pressK();
    expect(items().map((item) => item.textContent)).toEqual([
      "today",
      "applications",
    ]);
  });

  it("only navigates when a page is chosen: no request is made, nothing is changed", () => {
    pressK();
    act(() => {
      (items()[1] as HTMLElement).click();
    });
    expect(push).toHaveBeenCalledExactlyOnceWith("/dashboard/applications");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
  });
});
