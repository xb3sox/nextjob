export interface ConsentChoice {
  dataProcessingConsent: boolean;
  aiAnalysisConsent: boolean;
  autoApplyConsent: boolean;
}

/**
 * What the one-time consent step saves, matching the web step: AI analysis
 * only on top of data processing, autopilot never from this step. Saving
 * with nothing ticked is a choice too (nothing is processed).
 */
export const consentChoice = (
  dataProcessing: boolean,
  aiAnalysis: boolean,
): ConsentChoice => ({
  dataProcessingConsent: dataProcessing,
  aiAnalysisConsent: dataProcessing && aiAnalysis,
  autoApplyConsent: false,
});

/** Ask only when the server says no choice is stored yet. */
export const needsConsentChoice = (consent: unknown): boolean =>
  typeof consent === "object" &&
  consent !== null &&
  "hasChosen" in consent &&
  consent.hasChosen === false;

/**
 * What to show after the server refused an action for want of consent.
 * The same refusal comes from processing endpoints (data processing off)
 * and from AI chat (data processing or AI analysis off):
 * - "step": no choice is stored yet, so the one-time step asks;
 * - "notice": a consent is off, so a notice explains and leads to the
 *   privacy settings;
 * - "resolved": both are allowed now, so the refusal is stale;
 * - "hidden": nothing was refused, or the consent is not known yet.
 */
export type ConsentRefusalView = "step" | "notice" | "resolved" | "hidden";

const isAllowed = (consent: object, key: string): boolean =>
  key in consent && (consent as Record<string, unknown>)[key] === true;

export const consentRefusalView = (
  isRefused: boolean,
  consent: unknown,
): ConsentRefusalView => {
  if (!isRefused || typeof consent !== "object" || consent === null) {
    return "hidden";
  }
  if (needsConsentChoice(consent)) return "step";
  return isAllowed(consent, "dataProcessingConsent") &&
    isAllowed(consent, "aiAnalysisConsent")
    ? "resolved"
    : "notice";
};
