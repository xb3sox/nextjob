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
