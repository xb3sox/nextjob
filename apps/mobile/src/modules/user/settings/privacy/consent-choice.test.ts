import { describe, expect, it } from "vitest";

import {
  consentChoice,
  consentRefusalView,
  needsConsentChoice,
} from "./consent-choice";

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

describe("consentRefusalView", () => {
  it("shows nothing until a refusal and a known consent", () => {
    expect(consentRefusalView(false, { hasChosen: true })).toBe("hidden");
    expect(consentRefusalView(true, undefined)).toBe("hidden");
  });

  it("lets the one-time step ask when no choice is stored", () => {
    expect(consentRefusalView(true, { hasChosen: false })).toBe("step");
  });

  it("explains when a consent is off, and drops a stale refusal", () => {
    expect(
      consentRefusalView(true, {
        hasChosen: true,
        dataProcessingConsent: false,
        aiAnalysisConsent: false,
      }),
    ).toBe("notice");
    // AI chat refuses when AI analysis is off, even with processing on.
    expect(
      consentRefusalView(true, {
        hasChosen: true,
        dataProcessingConsent: true,
        aiAnalysisConsent: false,
      }),
    ).toBe("notice");
    expect(
      consentRefusalView(true, {
        hasChosen: true,
        dataProcessingConsent: true,
        aiAnalysisConsent: true,
      }),
    ).toBe("resolved");
  });
});
