const MAX_CAPTURE_TEXT_CHARS = 15000;
const MIN_CAPTURE_CANDIDATE_CHARS = 200;
const JOB_CONTAINER_SELECTORS = [
  '[class*="job"]',
  "[data-qa]",
  "article",
  "main",
] as const;

/**
 * The posting's text from a job container on the page, or "" when there is
 * none. Never the whole page: on a non-job page (an inbox, a profile) that
 * would send the candidate's private text to the server.
 */
export const extractJobPageText = (doc: Document = document): string => {
  for (const selector of JOB_CONTAINER_SELECTORS) {
    for (const el of doc.querySelectorAll<HTMLElement>(selector)) {
      const text = (el.innerText || "").trim();
      if (text.length >= MIN_CAPTURE_CANDIDATE_CHARS) {
        return text.slice(0, MAX_CAPTURE_TEXT_CHARS);
      }
    }
  }
  return "";
};
