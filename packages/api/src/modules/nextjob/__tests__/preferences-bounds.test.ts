import { describe, expect, it } from "vitest";

import {
  careerPreferencesInputSchema,
  careerPreferencesSchema,
  MAX_PREFERENCE_ITEMS,
  MAX_PREFERENCE_ITEM_LENGTH,
} from "../../../schema/nextjob";

const valid = {
  targetRoles: ["Engineer"],
  locations: ["Remote"],
  workModes: ["remote"],
  minSalary: null,
  maxSalary: null,
  currency: "USD",
  seniorityLevels: [],
  employmentTypes: [],
  excludedCompanies: [],
  excludedKeywords: [],
  requireApprovalBeforeSubmit: true,
  requireApprovalForProfileChanges: true,
  workAuthorizationCountries: [],
  requiresSponsorship: false,
};

describe("career preferences input bounds", () => {
  it("accepts a normal preferences payload", () => {
    expect(careerPreferencesInputSchema.safeParse(valid).success).toBe(true);
  });

  it("accepts exactly the maximum number of items", () => {
    const items = Array.from(
      { length: MAX_PREFERENCE_ITEMS },
      (_, i) => `role ${i}`,
    );
    expect(
      careerPreferencesInputSchema.safeParse({ ...valid, targetRoles: items })
        .success,
    ).toBe(true);
  });

  it.each([
    "targetRoles",
    "locations",
    "seniorityLevels",
    "employmentTypes",
    "excludedCompanies",
    "excludedKeywords",
    "workAuthorizationCountries",
    "autoApplyKeywords",
  ])("refuses more than the maximum number of items in %s", (field) => {
    const items = Array.from(
      { length: MAX_PREFERENCE_ITEMS + 1 },
      (_, i) => `x${i}`,
    );
    expect(
      careerPreferencesInputSchema.safeParse({ ...valid, [field]: items })
        .success,
    ).toBe(false);
  });

  it("keeps the old contract: autoApplyKeywords defaults to empty, the other lists stay required", () => {
    const parsed = careerPreferencesInputSchema.parse(valid);
    expect(parsed.autoApplyKeywords).toEqual([]);

    const { targetRoles: _omitted, ...withoutRoles } = valid;
    expect(careerPreferencesInputSchema.safeParse(withoutRoles).success).toBe(
      false,
    );
    expect(careerPreferencesSchema.safeParse(withoutRoles).success).toBe(false);
  });

  it("refuses an item longer than the maximum length", () => {
    const long = "a".repeat(MAX_PREFERENCE_ITEM_LENGTH + 1);
    expect(
      careerPreferencesInputSchema.safeParse({ ...valid, locations: [long] })
        .success,
    ).toBe(false);
  });
});
