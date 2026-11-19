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
 * What to show after the server refused processing for want of consent:
 * - "step": no choice is stored yet, so the one-time step asks;
 * - "notice": the candidate declined processing, so a notice explains and
 *   leads to the privacy settings;
 * - "resolved": processing is allowed now, so the refusal is stale;
 * - "hidden": nothing was refused, or the consent is not known yet.
 */
export type ConsentRefusalView = "step" | "notice" | "resolved" | "hidden";

export const consentRefusalView = (
  isRefused: boolean,
  consent: unknown,
): ConsentRefusalView => {
  if (!isRefused || typeof consent !== "object" || consent === null) {
    return "hidden";
  }
  if (needsConsentChoice(consent)) return "step";
  return "dataProcessingConsent" in consent &&
    consent.dataProcessingConsent === true
    ? "resolved"
    : "notice";
};
