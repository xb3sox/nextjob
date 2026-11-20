import { describe, expect, it } from "vitest";

import { findCustomAnswer, toAnswerKey } from "./custom-answers";

const answers = {
  relocation: "Yes, within the EU.",
  "notice period": "Four weeks.",
};

describe("matching reusable answers to form fields", () => {
  it("normalizes spacing, punctuation and case", () => {
    expect(toAnswerKey("  Notice-Period? ")).toBe("notice_period");
    expect(findCustomAnswer(["NOTICE_PERIOD"], answers)).toBe("Four weeks.");
    expect(findCustomAnswer(["Relocation"], answers)).toBe(
      "Yes, within the EU.",
    );
  });

  it("never fills a field whose name only contains a category", () => {
    expect(findCustomAnswer(["relocation_notes"], answers)).toBe("");
    expect(findCustomAnswer(["preferred_relocation_city"], answers)).toBe("");
    expect(
      findCustomAnswer(["What is your notice period and salary?"], answers),
    ).toBe("");
  });

  it("matches on any identifier, name first", () => {
    expect(
      findCustomAnswer(
        ["job_application[answers][0][text_value]", "", "Relocation"],
        answers,
      ),
    ).toBe("Yes, within the EU.");
  });

  it("ignores empty identifiers and missing answers", () => {
    expect(findCustomAnswer(["", "  "], answers)).toBe("");
    expect(findCustomAnswer(["relocation"], undefined)).toBe("");
  });
});
