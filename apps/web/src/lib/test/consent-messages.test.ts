import { describe, expect, it } from "vitest";

import { consentMessages, consentMessagesFor } from "../consent/messages";

describe("consentMessagesFor", () => {
  it.each(["en", "es", "ar"] as const)("sends only the %s copy", (locale) => {
    expect(consentMessagesFor(locale)).toEqual({
      [locale]: consentMessages[locale],
    });
  });

  it("falls back to English for an unknown locale", () => {
    expect(consentMessagesFor("fr")).toEqual({ en: consentMessages.en });
  });
});
