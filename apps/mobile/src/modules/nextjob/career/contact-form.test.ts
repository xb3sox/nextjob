import { describe, expect, it } from "vitest";

import { EMPTY_CONTACT, validateContact } from "./contact-form";

describe("validateContact", () => {
  it("accepts an empty form: every field is optional", () => {
    expect(validateContact(EMPTY_CONTACT)).toEqual({
      ok: true,
      contact: EMPTY_CONTACT,
    });
  });

  it("accepts a phone and https links, trimming the phone", () => {
    const result = validateContact({
      ...EMPTY_CONTACT,
      phone: " +966 (55) 123-4567 ",
      linkedinUrl: "https://www.linkedin.com/in/someone",
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.contact.phone).toBe("+966 (55) 123-4567");
  });

  it("names the message each bad field needs", () => {
    const result = validateContact({
      ...EMPTY_CONTACT,
      phone: "call me",
      githubUrl: "javascript:alert(1)",
    });
    expect(result).toEqual({
      ok: false,
      errors: { phone: "phone", githubUrl: "url" },
    });
  });
});
