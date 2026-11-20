import { describe, expect, it } from "vitest";

import {
  averageRubricScore,
  REFERRAL_STATUS_KEY,
  storyFilledParts,
} from "./prep-summary";

describe("prep summary", () => {
  it("averages a session's rubric like the web", () => {
    expect(
      averageRubricScore({
        starCompleteness: 80,
        specificity: 70,
        structure: 75,
      }),
    ).toBe(75);
    expect(
      averageRubricScore({
        starCompleteness: 100,
        specificity: 0,
        structure: 1,
      }),
    ).toBe(34);
  });

  it("counts the written parts of a STAR story, ignoring blanks", () => {
    expect(
      storyFilledParts({ situation: "S", task: " ", action: "A", result: "" }),
    ).toBe(2);
  });

  it("names every referral status", () => {
    expect(REFERRAL_STATUS_KEY.accepted).toBe("statusAccepted");
    expect(Object.keys(REFERRAL_STATUS_KEY)).toHaveLength(5);
  });
});
