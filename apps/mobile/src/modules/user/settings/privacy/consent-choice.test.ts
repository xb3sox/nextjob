import { describe, expect, it } from "vitest";

import { consentChoice, needsConsentChoice } from "./consent-choice";

describe("consentChoice", () => {
  it("saves processing and AI when both are ticked, never autopilot", () => {
    expect(consentChoice(true, true)).toEqual({
      dataProcessingConsent: true,
      aiAnalysisConsent: true,
      autoApplyConsent: false,
    });
  });

  it("drops AI without processing", () => {
    expect(consentChoice(false, true).aiAnalysisConsent).toBe(false);
  });

  it("saves declining everything as a choice", () => {
    expect(consentChoice(false, false)).toEqual({
      dataProcessingConsent: false,
      aiAnalysisConsent: false,
      autoApplyConsent: false,
    });
  });
});

describe("needsConsentChoice", () => {
  it("asks only when the server has no stored choice", () => {
    expect(needsConsentChoice({ hasChosen: false })).toBe(true);
    expect(needsConsentChoice({ hasChosen: true })).toBe(false);
    expect(needsConsentChoice({ dataProcessingConsent: false })).toBe(false);
    expect(needsConsentChoice(null)).toBe(false);
  });
});
