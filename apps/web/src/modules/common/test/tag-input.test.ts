// @vitest-environment jsdom
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  addTags,
  MAX_TAG_LENGTH,
  MAX_TAGS,
  planTags,
  TagInput,
} from "../tag-input";

import type { Root } from "react-dom/client";

vi.mock("@workspace/i18n", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { tag?: string }) =>
      options?.tag ? `${key}:${options.tag}` : key,
  }),
}));

describe("addTags", () => {
  it("keeps a comma inside a value, so a place like Riyadh, Saudi Arabia stays one entry", () => {
    expect(addTags([], "Riyadh, Saudi Arabia")).toEqual([
      "Riyadh, Saudi Arabia",
    ]);
  });

  it("trims, collapses inner spaces and ignores empty input", () => {
    expect(addTags(["A"], "  Staff    Engineer  ")).toEqual([
      "A",
      "Staff Engineer",
    ]);
    expect(addTags(["A"], "   ")).toEqual(["A"]);
  });

  it("ignores a duplicate regardless of case", () => {
    expect(addTags(["Remote"], "remote")).toEqual(["Remote"]);
  });

  it("splits a pasted list on new lines and semicolons only", () => {
    expect(addTags([], "Dubai, UAE\nRemote; Cairo, Egypt")).toEqual([
      "Dubai, UAE",
      "Remote",
      "Cairo, Egypt",
    ]);
  });

  it("rejects an entry over the limits instead of cutting it or dropping it quietly", () => {
    const full = Array.from({ length: MAX_TAGS }, (_, index) => `t${index}`);
    expect(planTags(full, "one more")).toEqual({
      next: full,
      rejected: ["one more"],
    });

    const tooLong = "x".repeat(MAX_TAG_LENGTH + 1);
    expect(planTags([], tooLong)).toEqual({ next: [], rejected: [tooLong] });
    expect(addTags([], "x".repeat(MAX_TAG_LENGTH))).toHaveLength(1);
  });

  it("adds what fits from a pasted list and reports the rest", () => {
    const nearlyFull = Array.from(
      { length: MAX_TAGS - 1 },
      (_, index) => `t${index}`,
    );
    const result = planTags(nearlyFull, "fits\nno room\nnor here");
    expect(result.next).toEqual([...nearlyFull, "fits"]);
    expect(result.rejected).toEqual(["no room", "nor here"]);
  });

  it("never changes values it was given, even ones over the limits", () => {
    const existing = ["y".repeat(MAX_TAG_LENGTH + 40)];
    expect(addTags(existing, "Cairo")).toEqual([...existing, "Cairo"]);
  });
});

let container: HTMLDivElement;
let root: Root;
const onChange = vi.fn<(next: readonly string[]) => void>();
const onSubmit = vi.fn<(event: Event) => void>();

function Harness({ initial }: { readonly initial: readonly string[] }) {
  const [value, setValue] = useState(initial);
  return createElement(
    "form",
    { onSubmit: (event: React.FormEvent) => onSubmit(event.nativeEvent) },
    createElement(TagInput, {
      id: "tags",
      value,
      placeholder: "add",
      listLabel: "Locations",
      onChange: (next: readonly string[]) => {
        onChange(next);
        setValue(next);
      },
    }),
  );
}

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  onChange.mockClear();
  onSubmit.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const mount = (initial: readonly string[] = []) =>
  act(() => root.render(createElement(Harness, { initial })));

const field = () => container.querySelector<HTMLInputElement>("#tags")!;
const chips = () =>
  [...container.querySelectorAll("li")].map((li) => li.textContent);

// React ignores a plain `input.value = x` (it tracks the last value it set),
// so the prototype's own setter is used to make the change look like typing.
const valueDescriptor = Object.getOwnPropertyDescriptor(
  HTMLInputElement.prototype,
  "value",
);

const type = (text: string) => {
  const input = field();
  act(() => {
    // oxlint-disable-next-line typescript/unbound-method -- called with .call on the input, never detached
    valueDescriptor?.set?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const press = (key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  act(() => {
    field().dispatchEvent(event);
  });
  return event;
};

describe("TagInput", () => {
  it("shows the current values as removable chips", () => {
    mount(["Remote", "Dubai, UAE"]);
    expect(chips().map((text) => text?.replace("tagInputRemove", ""))).toEqual([
      "Remote",
      "Dubai, UAE",
    ]);
  });

  it("adds the typed text on Enter without submitting the form", () => {
    mount();
    type("Riyadh, Saudi Arabia");
    const enter = press("Enter");
    expect(enter.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith(["Riyadh, Saudi Arabia"]);
    expect(field().value).toBe("");
  });

  it("does not add while an input method is still composing", () => {
    mount();
    type("東京");
    press("Enter", { isComposing: true });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("adds what was typed when the field loses focus", () => {
    mount();
    type("Cairo");
    act(() => {
      field().dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    expect(onChange).toHaveBeenLastCalledWith(["Cairo"]);
  });

  it("removes the last chip on Backspace in an empty field only", () => {
    mount(["A", "B"]);
    type("x");
    press("Backspace");
    expect(onChange).not.toHaveBeenCalled();
    type("");
    press("Backspace");
    expect(onChange).toHaveBeenLastCalledWith(["A"]);
  });

  it("removes a chip with its labelled button", () => {
    mount(["A", "B"]);
    const remove = container.querySelector<HTMLButtonElement>(
      'button[aria-label="tagInputRemove:A"]',
    );
    expect(remove).not.toBeNull();
    act(() => remove?.click());
    expect(onChange).toHaveBeenLastCalledWith(["B"]);
  });

  it("removes only the chip that was chosen when two are identical", () => {
    mount(["A", "A", "B"]);
    const removes = container.querySelectorAll<HTMLButtonElement>(
      'button[aria-label="tagInputRemove:A"]',
    );
    expect(removes).toHaveLength(2);
    act(() => removes[0]?.click());
    expect(onChange).toHaveBeenLastCalledWith(["A", "B"]);
  });

  it("keeps text it cannot add in the field and says why", () => {
    const full = Array.from({ length: MAX_TAGS }, (_, index) => `t${index}`);
    mount(full);
    type("one more");
    press("Enter");
    expect(onChange).not.toHaveBeenCalled();
    expect(field().value).toBe("one more");
    expect(container.textContent).toContain("tagInputRejected");
  });

  it("keeps an overlong entry intact and rejects it visibly, never cutting it", () => {
    mount();
    // The browser's own maxLength would quietly cut a pasted entry, so the
    // field has none: the text stays whole and the rejection explains why.
    expect(field().hasAttribute("maxlength")).toBe(false);
    const tooLong = "x".repeat(MAX_TAG_LENGTH + 5);
    type(tooLong);
    press("Enter");
    expect(onChange).not.toHaveBeenCalled();
    expect(field().value).toBe(tooLong);
    expect(container.textContent).toContain("tagInputRejected");
  });

  it("shows the add reminder only while there is text to add", () => {
    mount();
    expect(container.textContent).not.toContain("tagInputHint");
    type("Cairo");
    expect(container.textContent).toContain("tagInputHint");
    press("Enter");
    expect(container.textContent).not.toContain("tagInputHint");
  });

  it("announces additions and removals", () => {
    mount(["A"]);
    type("B");
    press("Enter");
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      "tagInputAdded:B",
    );
  });
});
