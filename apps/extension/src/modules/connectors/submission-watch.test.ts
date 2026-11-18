// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import { readSubmissionOutcome, watchFormSubmission } from "./submission-watch";

const fillEmail = (form: HTMLFormElement) => {
  const email = form.querySelector<HTMLInputElement>('input[name="email"]');
  if (email) email.value = "ada@example.org";
};

const makeForm = () => {
  document.body.innerHTML = `
    <form id="apply"><input name="email" required />
      <button type="submit">Submit application</button></form>`;
  const form = document.querySelector<HTMLFormElement>("#apply");
  if (!form) throw new Error("form missing");
  // jsdom does not navigate on submit.
  form.addEventListener("submit", (event) => event.preventDefault());
  return form;
};

describe("watching the candidate submit a filled form", () => {
  it("reports once, on the submit event", () => {
    const form = makeForm();
    const onSubmit = vi.fn<() => void>();
    watchFormSubmission(form, onSubmit);
    fillEmail(form);

    form.requestSubmit();
    form.requestSubmit();

    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("does not report a submit button click on a form that fails validation", () => {
    const form = makeForm();
    const onSubmit = vi.fn<() => void>();
    watchFormSubmission(form, onSubmit);

    // The required email is empty, so the browser never submits.
    form.querySelector("button")?.click();

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("watches a form only once across repeated fills", () => {
    const form = makeForm();
    const first = vi.fn<() => void>();
    const second = vi.fn<() => void>();
    watchFormSubmission(form, first);
    watchFormSubmission(form, second);
    fillEmail(form);

    form.requestSubmit();

    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
  });
});

describe("reading the server's answer", () => {
  it.each([
    [true, { outcome: "recorded", applicationId: "app-1" }, "recorded"],
    [true, { outcome: "already_recorded" }, "already_recorded"],
    [true, { outcome: "ambiguous" }, "ambiguous"],
    [true, { outcome: "no_match" }, "no_match"],
    [true, { outcome: "something else" }, "failed"],
    [true, null, "failed"],
    [false, { outcome: "recorded" }, "failed"],
  ])("ok=%s %j → %s", (ok, data, expected) => {
    expect(readSubmissionOutcome(ok, data)).toBe(expected);
  });
});
