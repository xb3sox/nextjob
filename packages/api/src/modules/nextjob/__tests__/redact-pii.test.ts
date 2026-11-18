import { describe, expect, it } from "vitest";

import { redactPII } from "../career-service";

describe("redacting contact details before they are stored", () => {
  it.each([
    ["Call me on +34 612 345 678", "Call me on [REDACTED-PHONE]"],
    ["US 555-123-4567 anytime", "US [REDACTED-PHONE] anytime"],
    ["Sydney (02) 9876 5432", "Sydney [REDACTED-PHONE]"],
    ["رقمي ٠٥٥١٢٣٤٥٦٧ للتواصل", "رقمي [REDACTED-PHONE] للتواصل"],
    ["هاتف +٩٦٦ ٥٥ ١٢٣ ٤٥٦٧", "هاتف [REDACTED-PHONE]"],
  ])("removes the phone number in %j", (input, expected) => {
    expect(redactPII(input)).toBe(expected);
  });

  it.each([
    ["write to ana.lópez@correo.es", "write to [REDACTED-EMAIL]"],
    ["راسلني على سارة@مثال.السعودية", "راسلني على [REDACTED-EMAIL]"],
    ["dev+jobs@example.co.uk please", "[REDACTED-EMAIL] please"],
    // A decomposed accent: "a" followed by U+0301.
    ["mail aná@example.com now", "mail [REDACTED-EMAIL] now"],
    ["mail jose@café.com now", "mail [REDACTED-EMAIL] now"],
    // Devanagari vowel signs are combining marks, in every label.
    ["संपर्क उदाहरण@डाटा.भारत पर", "संपर्क [REDACTED-EMAIL] पर"],
    // A Devanagari conjunct written with a zero-width joiner (U+200D).
    ["लिखें user@क्\u200Dष.भारत अभी", "लिखें [REDACTED-EMAIL] अभी"],
    // A Persian word with a zero-width non-joiner (U+200C), in both parts.
    [
      "ایمیل می\u200Cخواهم@نمونه\u200Cها.ایران است",
      "ایمیل [REDACTED-EMAIL] است",
    ],
  ])("removes the address in %j", (input, expected) => {
    expect(redactPII(input)).toBe(expected);
  });

  it("removes a long international number, as a phone or a card", () => {
    expect(redactPII("UK office 0044 20 7946 0958")).toMatch(
      /^UK office \[REDACTED-(?:PHONE|CARD)\]$/,
    );
  });

  it.each([
    "I worked there 2019-2022.",
    "Promoted to Staff Engineer in 2024",
    "Cut p95 latency by 42% across 120 services",
    "Version 3.14.159 shipped",
  ])("keeps ordinary numbers in %j", (input) => {
    expect(redactPII(input)).toBe(input);
  });
});
