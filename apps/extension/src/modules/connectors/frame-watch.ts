/**
 * Following application forms that appear after the page loads (#366).
 *
 * - LinkedIn Easy Apply opens in a modal, on some pages inside an iframe
 *   that is empty when the content script starts. The frame waits for the
 *   form instead of giving up.
 * - Workday and Easy Apply run an application over several steps, each
 *   rendered after the previous one is saved. Once the candidate has asked
 *   NextJob to fill the application, each new step is noticed so it can be
 *   filled too.
 */

import type { AtsPlatform } from "./types";

/** Platforms whose applications span several rendered steps. */
export const MULTI_STEP_PLATFORMS: ReadonlySet<AtsPlatform> =
  new Set<AtsPlatform>(["workday", "linkedin"]);

export type PanelMountDecision = "mount" | "wait" | "skip";

/**
 * Whether this frame shows the NextJob panel now, waits for a form to
 * appear, or does nothing.
 * - Any frame with an application form shows it.
 * - The top frame of a known ATS site shows it, as before.
 * - Other frames wait: an Easy Apply iframe starts empty (and, when it is
 *   about:blank, cannot be recognised by its address).
 */
export const panelMountDecision = ({
  isTopFrame,
  platform,
  hasForm,
}: {
  isTopFrame: boolean;
  platform: AtsPlatform;
  hasForm: boolean;
}): PanelMountDecision => {
  if (hasForm) return "mount";
  if (!isTopFrame) return "wait";
  return platform === "generic" ? "skip" : "mount";
};

/** How long a frame waits for a form, and a step watch lasts. */
export const FORM_WAIT_MS = 15 * 60 * 1000;
export const STEP_WATCH_MS = 60 * 60 * 1000;

const observe = (doc: Document, onChange: () => void): MutationObserver => {
  const observer = new MutationObserver(onChange);
  observer.observe(doc.documentElement, { childList: true, subtree: true });
  return observer;
};

/**
 * Resolves with the form `find` returns, as soon as it exists, or with
 * null after `timeoutMs`.
 */
export const waitForForm = (
  doc: Document,
  find: () => HTMLFormElement | null,
  timeoutMs: number = FORM_WAIT_MS,
): Promise<HTMLFormElement | null> => {
  const present = find();
  if (present) return Promise.resolve(present);
  return new Promise((resolve) => {
    const finish = (form: HTMLFormElement | null) => {
      observer.disconnect();
      clearTimeout(timer);
      resolve(form);
    };
    const observer = observe(doc, () => {
      const form = find();
      if (form) finish(form);
    });
    const timer = setTimeout(() => finish(null), timeoutMs);
  });
};

/** What a step is: its form and the fields it holds. */
const stepSignature = (form: HTMLFormElement): string =>
  Array.from(form.querySelectorAll("input, select, textarea"))
    .map(
      (field) =>
        `${field.tagName}:${field.getAttribute("name") ?? ""}:${field.id}`,
    )
    .join("|");

/**
 * Calls `onStep` for each application step that appears after this call:
 * a new form matching `find`, or a known form whose fields were replaced
 * (Workday swaps the step inside the same form). Steps present now are
 * not reported; the caller has just filled them. Returns a stop function;
 * the watch also ends after `timeoutMs`.
 */
export const watchApplicationSteps = (
  doc: Document,
  find: () => readonly HTMLFormElement[],
  onStep: (form: HTMLFormElement) => void,
  timeoutMs: number = STEP_WATCH_MS,
): (() => void) => {
  const seen = new WeakMap<HTMLFormElement, string>();
  for (const form of find()) seen.set(form, stepSignature(form));

  let scheduled: ReturnType<typeof setTimeout> | null = null;
  const check = () => {
    scheduled = null;
    for (const form of find()) {
      const signature = stepSignature(form);
      if (seen.get(form) === signature) continue;
      seen.set(form, signature);
      // A form with no fields yet is still rendering; its fields arrive in
      // a later mutation and change the signature then.
      if (signature) onStep(form);
    }
  };
  const observer = observe(doc, () => {
    // One check per burst of DOM changes, once the step has rendered.
    scheduled ??= setTimeout(check, 50);
  });

  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
    if (scheduled) clearTimeout(scheduled);
  };
  const timer = setTimeout(stop, timeoutMs);
  return stop;
};

/**
 * The page address to report a submission against. A form in an
 * about:blank or srcdoc frame (LinkedIn's Easy Apply iframe) has no
 * address of its own, so the top page's is used when the frame may read
 * it. Otherwise the frame's own address stands.
 */
export const reportablePageUrl = (
  frameUrl: string,
  readTopUrl: () => string | undefined,
): string => {
  if (!/^about:(blank|srcdoc)/i.test(frameUrl)) return frameUrl;
  try {
    return readTopUrl() ?? frameUrl;
  } catch {
    // A cross-origin top page cannot be read.
    return frameUrl;
  }
};
