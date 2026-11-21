// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { extractJobPageText } from "./job-text";

// jsdom has no layout, so innerText is not implemented; give each element
// the text a browser would report.
const addElement = (html: string, text: string): HTMLElement => {
  const wrapper = document.createElement("div");
  wrapper.innerHTML = html;
  const el = wrapper.firstElementChild as HTMLElement;
  Object.defineProperty(el, "innerText", { value: text });
  document.body.append(el);
  return el;
};

describe("extractJobPageText", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("returns the text of a job container", () => {
    const posting = "Senior Platform Engineer. ".repeat(20);
    addElement('<section class="jobsearch-JobComponent"></section>', posting);

    expect(extractJobPageText(document)).toBe(posting.trim());
  });

  it("caps the text at 15,000 characters", () => {
    addElement("<article></article>", "a".repeat(20_000));

    expect(extractJobPageText(document)).toHaveLength(15_000);
  });

  it("returns nothing on a page without a job container", () => {
    Object.defineProperty(document.body, "innerText", {
      value: "Private inbox message from a recruiter. ".repeat(20),
      configurable: true,
    });
    addElement("<div></div>", "Private inbox message. ".repeat(20));

    expect(extractJobPageText(document)).toBe("");
  });

  it("skips containers too short to be a posting", () => {
    addElement("<main></main>", "Sign in to continue");

    expect(extractJobPageText(document)).toBe("");
  });
});
