import { create } from "zustand";

/**
 * Noticing that the server refused processing for want of consent (#349).
 * Processing endpoints answer 403 with code `error.consentRequired` when
 * the candidate has not agreed to data processing. Each screen handles its
 * own failures, so the API client flags it here and one notice in the
 * dashboard leads the candidate to the choice.
 */

const CONSENT_REQUIRED_CODE = "error.consentRequired";

/** Whether a response body is the server's consent-required refusal. */
export const isConsentRequiredBody = (body: unknown): boolean =>
  typeof body === "object" &&
  body !== null &&
  "code" in body &&
  body.code === CONSENT_REQUIRED_CODE;

interface ConsentRequiredState {
  isRequired: boolean;
  report: () => void;
  clear: () => void;
}

export const useConsentRequiredStore = create<ConsentRequiredState>()(
  (set) => ({
    isRequired: false,
    report: () => set({ isRequired: true }),
    clear: () => set({ isRequired: false }),
  }),
);

/**
 * Wraps fetch so a consent-required refusal is flagged. The response is
 * returned untouched; the body is read from a clone.
 */
export const fetchNoticingConsent =
  (baseFetch: typeof fetch, onConsentRequired: () => void): typeof fetch =>
  async (input, init) => {
    const response = await baseFetch(input, init);
    if (response.status === 403) {
      try {
        if (isConsentRequiredBody(await response.clone().json())) {
          onConsentRequired();
        }
      } catch {
        // Not JSON: not the refusal this looks for.
      }
    }
    return response;
  };
