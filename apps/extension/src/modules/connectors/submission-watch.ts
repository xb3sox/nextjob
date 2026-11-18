/**
 * Noticing that the candidate submitted an application form NextJob filled.
 *
 * Only the form's `submit` event counts: the browser fires it once its own
 * validation passes, whereas a click on a submit button can happen on a
 * form that never submits. Pages that submit purely from script, without a
 * submit event, are not reported; recording a submission that did not
 * happen would be worse than missing one, which the candidate can still
 * record in the web app.
 */

const watchedForms = new WeakSet<HTMLFormElement>();

/**
 * Calls `onSubmit` the first time `form` is submitted. Watching the same
 * form again is a no-op, so repeated autofill clicks report once.
 */
export const watchFormSubmission = (
  form: HTMLFormElement,
  onSubmit: () => void,
): void => {
  if (watchedForms.has(form)) return;
  watchedForms.add(form);
  form.addEventListener("submit", () => onSubmit(), {
    once: true,
    capture: true,
  });
};

/** What the server did with a reported submission. */
export type SubmissionReportOutcome =
  | "recorded"
  | "already_recorded"
  | "ambiguous"
  | "no_match"
  | "failed";

export const readSubmissionOutcome = (
  ok: boolean,
  data: unknown,
): SubmissionReportOutcome => {
  if (!ok || typeof data !== "object" || data === null) return "failed";
  const outcome = "outcome" in data ? data.outcome : undefined;
  return outcome === "recorded" ||
    outcome === "already_recorded" ||
    outcome === "ambiguous" ||
    outcome === "no_match"
    ? outcome
    : "failed";
};
