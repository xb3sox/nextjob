import { beforeEach, describe, expect, it } from "vitest";

import { candidateContactSchema } from "../../../schema/nextjob";
import { getCareerWorkspace, updateCandidateContact } from "../career-service";
import { getUserStore, resetStoreForTesting } from "../store";

const USER = "contact-user";

const valid = {
  phone: "+1 (415) 555-0100",
  linkedinUrl: "https://www.linkedin.com/in/example",
  githubUrl: "https://github.com/example",
  portfolioUrl: "",
};

describe("candidate contact details", () => {
  beforeEach(() => {
    resetStoreForTesting();
  });

  it("starts empty, so autofill never submits invented details", () => {
    expect(getCareerWorkspace(USER).profile.contact).toEqual({
      phone: "",
      linkedinUrl: "",
      githubUrl: "",
      portfolioUrl: "",
    });
  });

  it("stores what the candidate entered and returns it in the workspace", () => {
    updateCandidateContact(USER, candidateContactSchema.parse(valid));
    expect(getCareerWorkspace(USER).profile.contact).toEqual(valid);
    expect(getUserStore(USER).profile.contact).toEqual(valid);
  });

  it.each([
    ["phone", "call me maybe"],
    ["phone", "1".repeat(41)],
    ["linkedinUrl", "javascript:alert(1)"],
    ["githubUrl", "ftp://github.com/example"],
    ["portfolioUrl", "not a url"],
  ])("rejects %s %j", (field, value) => {
    expect(
      candidateContactSchema.safeParse({ ...valid, [field]: value }).success,
    ).toBe(false);
  });

  it("accepts empty values and trims the phone", () => {
    expect(
      candidateContactSchema.parse({
        phone: "  +44 20 7946 0958 ",
        linkedinUrl: "",
        githubUrl: "",
        portfolioUrl: "",
      }).phone,
    ).toBe("+44 20 7946 0958");
  });
});
