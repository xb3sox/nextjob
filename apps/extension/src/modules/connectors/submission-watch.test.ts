// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

import { isFinalStepSubmit } from "./frame-watch";
import {
  isGenuineSubmission,
  readSubmissionOutcome,
  watchFormSubmission,
} from "./submission-watch";

const fillEmail = (form: HTMLFormElement) => {
  const email = form.querySelector<HTMLInputElement>('input[name="email"]');
  if (email) email.value = "ada@example.org";
};

const makeForm = () => {
  document.body.innerHTML = `
    <form id="apply" action="about:blank"><input name="email" required />
      <button type="submit">Submit application</button></form>`;
  const form = document.querySelector<HTMLFormElement>("#apply");
  if (!form) throw new Error("form missing");
  return form;
};

/** Lets the watcher's end-of-propagation check run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const setUserActivation = (isActive: boolean) => {
  Object.defineProperty(navigator, "userActivation", {
    value: { isActive, hasBeenActive: isActive },
    configurable: true,
  });
};

describe("deciding whether a submit is genuine", () => {
  it.each([
    [
      { isTrusted: true, hasUserActivation: true, defaultPrevented: false },
      true,
    ],
    [
      { isTrusted: false, hasUserActivation: true, defaultPrevented: false },
      false,
    ],
    [
      { isTrusted: true, hasUserActivation: false, defaultPrevented: false },
      false,
    ],
    [
      { isTrusted: true, hasUserActivation: true, defaultPrevented: true },
      false,
    ],
  ])("%j → %s", (evidence, expected) => {
    expect(isGenuineSubmission(evidence)).toBe(expected);
  });
});

describe("watching the candidate submit a filled form", () => {
  beforeEach(() => {
    setUserActivation(true);
  });

  it("reports a trusted, user-initiated, uncancelled submit once", async () => {
    const form = makeForm();
    const onSubmit = vi.fn<(pageUrl: string) => void>();
    watchFormSubmission(form, onSubmit);
    watchFormSubmission(form, onSubmit);
    fillEmail(form);

    form.requestSubmit();
    form.requestSubmit();
    await settle();

    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("reports the URL the form was submitted on, not one a handler pushes", async () => {
    window.history.replaceState(null, "", "/jobs/1234-abcd/apply");
    const form = makeForm();
    form.addEventListener("submit", () => {
      window.history.pushState(null, "", "/jobs/9999-other/apply");
    });
    const onSubmit = vi.fn<(pageUrl: string) => void>();
    watchFormSubmission(form, onSubmit);
    fillEmail(form);

    form.requestSubmit();
    await settle();

    expect(onSubmit).toHaveBeenCalledWith(
      `${window.location.origin}/jobs/1234-abcd/apply`,
    );
  });

  it("ignores a submit event dispatched by page script", async () => {
    const form = makeForm();
    const onSubmit = vi.fn<(pageUrl: string) => void>();
    watchFormSubmission(form, onSubmit);

    form.dispatchEvent(new Event("submit", { cancelable: true }));
    await settle();

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("ignores a submit that a page handler cancels", async () => {
    const form = makeForm();
    form.addEventListener("submit", (event) => event.preventDefault());
    const onSubmit = vi.fn<(pageUrl: string) => void>();
    watchFormSubmission(form, onSubmit);
    fillEmail(form);

    form.requestSubmit();
    await settle();

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("ignores a submit without the candidate's own gesture", async () => {
    setUserActivation(false);
    const form = makeForm();
    const onSubmit = vi.fn<(pageUrl: string) => void>();
    watchFormSubmission(form, onSubmit);
    fillEmail(form);

    form.requestSubmit();
    await settle();

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("does not report a submit button click on a form that fails validation", async () => {
    const form = makeForm();
    const onSubmit = vi.fn<(pageUrl: string) => void>();
    watchFormSubmission(form, onSubmit);

    // The required email is empty, so the browser never submits.
    form.querySelector("button")?.click();
    await settle();

    expect(onSubmit).not.toHaveBeenCalled();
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

describe("multi-step applications", () => {
  beforeEach(() => {
    setUserActivation(true);
  });

  it("reports the final Submit, not a submit that moves to the next step", async () => {
    document.body.innerHTML = `
      <form id="apply" action="about:blank"><input name="email" value="ada@example.org" />
        <button type="submit" id="next">Next</button>
        <button type="submit" id="final">Submit application</button></form>`;
    const form = document.querySelector<HTMLFormElement>("#apply");
    const next = document.querySelector<HTMLButtonElement>("#next");
    const final = document.querySelector<HTMLButtonElement>("#final");
    if (!form || !next || !final) throw new Error("fixture missing");
    const onSubmit = vi.fn<(pageUrl: string) => void>();
    watchFormSubmission(form, onSubmit, { isFinal: isFinalStepSubmit });

    form.requestSubmit(next);
    await settle();
    expect(onSubmit).not.toHaveBeenCalled();

    form.requestSubmit(final);
    await settle();
    expect(onSubmit).toHaveBeenCalledOnce();
  });
});
