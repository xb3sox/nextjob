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
  /** When the last refusal came (ms), or null when there is none. */
  refusedAt: number | null;
  report: () => void;
  clear: () => void;
}

export const useConsentRequiredStore = create<ConsentRequiredState>()(
  (set) => ({
    refusedAt: null,
    report: () => set({ refusedAt: Date.now() }),
    clear: () => set({ refusedAt: null }),
  }),
);

/**
 * Whether the consent read at `consentReadAt` (ms) is newer than the
 * refusal, so it can decide what the refusal leads to. An older copy may
 * predate a change made elsewhere.
 */
export const isConsentFresh = (
  refusedAt: number | null,
  consentReadAt: number,
): boolean => refusedAt !== null && consentReadAt >= refusedAt;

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
