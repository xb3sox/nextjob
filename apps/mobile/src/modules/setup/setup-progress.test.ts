import { describe, expect, it } from "vitest";

import { getSetupStep } from "./setup-progress";

describe("free native setup progress", () => {
  it("starts new candidates at the welcome step", () => {
    expect(getSetupStep(0)).toBe("/steps/start");
  });

  it("resumes unfinished required choices", () => {
    expect(getSetupStep(1)).toBe("/steps/required");
  });

  it("skips the retired purchase screen for both new and returning candidates", () => {
    expect(getSetupStep(2)).toBeUndefined();
  });

  it("does not reopen setup for candidates who completed it", () => {
    expect(getSetupStep(-1)).toBeUndefined();
  });
});
