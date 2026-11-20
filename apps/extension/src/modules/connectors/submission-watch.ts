/**
 * Noticing that the candidate submitted an application form NextJob filled.
 *
 * A report marks an application as submitted, which cannot be undone
 * automatically, so a submit counts only when all of these hold:
 * - it is the form's `submit` event, which the browser fires after its own
 *   validation (a click on a submit button of an invalid form is not one);
 * - the event is trusted, so page script cannot fake it with dispatchEvent;
 * - the page has transient user activation, so it followed the candidate's
 *   own click or key press, not a script calling requestSubmit();
 * - no handler cancelled it by the end of propagation, so the browser is
 *   going ahead with the native submission.
 * Pages that cancel the native submit and post from script are therefore
 * not reported. Missing a submission, which the candidate can record in
 * the web app, is better than recording one that did not happen.
 */

const watchedForms = new WeakSet<HTMLFormElement>();

export interface SubmitEvidence {
  isTrusted: boolean;
  hasUserActivation: boolean;
  defaultPrevented: boolean;
}

/** Whether a submit event, once propagation ended, is a real submission. */
export const isGenuineSubmission = ({
  isTrusted,
  hasUserActivation,
  defaultPrevented,
}: SubmitEvidence): boolean =>
  isTrusted && hasUserActivation && !defaultPrevented;

const hasTransientUserActivation = (): boolean => {
  // Absent in engines without the User Activation API: then never.
  const activation: UserActivation | undefined =
    globalThis.navigator?.userActivation;
  return activation?.isActive ?? false;
};

/**
 * Calls `onSubmit` the first time `form` is genuinely submitted (see
 * above), with the page URL as it was when the submit happened. Watching
 * the same form again is a no-op, so repeated autofill clicks report once.
 */
export const watchFormSubmission = (
  form: HTMLFormElement,
  onSubmit: (pageUrl: string) => void,
  {
    isFinal,
  }: {
    /**
     * For multi-step applications: whether the button that submitted the
     * form ends the application. A submit that only moves to the next step
     * is not a submission, and the form stays watched.
     */
    isFinal?: (submitter: Element | null) => boolean;
  } = {},
): void => {
  if (watchedForms.has(form)) return;
  watchedForms.add(form);
  let reported = false;
  form.addEventListener(
    "submit",
    (event) => {
      if (reported) return;
      if (isFinal) {
        const submitter =
          "submitter" in event && event.submitter instanceof Element
            ? event.submitter
            : null;
        if (!isFinal(submitter)) return;
      }
      // Read activation and the URL now. Activation can expire, and a
      // submit handler can rewrite history (pushState) before the check
      // below; the report must name the page the form was submitted on.
      const hasUserActivation = hasTransientUserActivation();
      const pageUrl = form.ownerDocument.location.href;
      // Decide after every handler has run, when a cancellation is final.
      setTimeout(() => {
        if (
          !reported &&
          isGenuineSubmission({
            isTrusted: event.isTrusted,
            hasUserActivation,
            defaultPrevented: event.defaultPrevented,
          })
        ) {
          reported = true;
          onSubmit(pageUrl);
        }
      }, 0);
    },
    { capture: true },
  );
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
