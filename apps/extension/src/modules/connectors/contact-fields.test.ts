// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from "vitest";

import { classifyContactField } from "./contact-fields";
import { createMockGreenhouseHtml } from "./detector";
import { createGreenhouseConnector } from "./greenhouse";
import { createLeverConnector, createMockLeverHtml } from "./lever";

import type { CandidateProfile } from "./types";

const classify = (
  identifiers: string[],
  autocomplete = "",
  inputType = "text",
) => classifyContactField({ identifiers, autocomplete, inputType });

describe("recognizing the candidate's contact fields", () => {
  it.each([
    [["phone"], "phone"],
    [["phoneNumber"], "phone"],
    [["", "", "phoneInput"], "phone"],
    [["Mobile number"], "phone"],
    [["urls[LinkedIn]"], "linkedin"],
    [["GitHub profile"], "github"],
    [["Portfolio URL"], "portfolio"],
    [["Personal website"], "portfolio"],
  ])("%j is %s", (identifiers, expected) => {
    expect(classify(identifiers)).toBe(expected);
  });

  it("accepts the standard autocomplete and input type for phones", () => {
    expect(classify(["field_17"], "tel")).toBe("phone");
    expect(classify(["field_17"], "", "tel")).toBe("phone");
  });

  it.each([
    ["Tell us about yourself"],
    ["Hotel preference"],
    ["Intel experience"],
    ["Company website"],
    ["Reference phone number"],
    ["Emergency contact phone"],
    ["Hiring manager's LinkedIn"],
    ["Recruiter GitHub"],
  ])("never treats %j as the candidate's contact field", (label) => {
    expect(classify([label])).toBeNull();
  });

  it("keeps another party's phone field out even when it is type=tel", () => {
    expect(classify(["Reference phone number"], "tel", "tel")).toBeNull();
    expect(classify(["emergency_contact"], "", "tel")).toBeNull();
  });
});

const profile: CandidateProfile = {
  firstName: "Ada",
  lastName: "Lovelace",
  fullName: "Ada Lovelace",
  email: "ada@example.org",
  phone: "+1 415 555 0100",
  linkedin: "https://www.linkedin.com/in/ada",
  github: "https://github.com/ada",
  portfolio: "https://ada.example.org",
};

const EXTRA_FIELDS = `
  <div><label for="x-about">Tell us about yourself</label>
    <textarea id="x-about" name="about"></textarea></div>
  <div><label for="x-ref">Reference phone number</label>
    <input id="x-ref" name="reference_phone" type="tel" /></div>
  <div><label for="x-site">Company website</label>
    <input id="x-site" name="company_site" /></div>
`;

describe.each([
  [
    "Lever",
    createMockLeverHtml,
    () => createLeverConnector({ allowDuplicates: true }),
  ],
  [
    "Greenhouse",
    createMockGreenhouseHtml,
    () => createGreenhouseConnector({ allowDuplicates: true }),
  ],
] as const)(
  "%s fills contact details only where they belong",
  (_name, html, create) => {
    beforeAll(() => {
      if (typeof globalThis.CSS?.escape !== "function") {
        Object.defineProperty(globalThis, "CSS", {
          value: { escape: (value: string) => value },
          configurable: true,
        });
      }
    });

    it("leaves other people's and unrelated fields empty", async () => {
      document.body.innerHTML = html();
      document
        .querySelector("form")
        ?.insertAdjacentHTML("beforeend", EXTRA_FIELDS);

      await create().fill(document, {
        jobId: "job-1",
        idempotencyKey: "key-1",
        profile,
      });

      const values = Object.fromEntries(
        ["x-about", "x-ref", "x-site"].map((id) => [
          id,
          document.querySelector<HTMLInputElement>(`#${id}`)?.value,
        ]),
      );
      expect(values).toEqual({ "x-about": "", "x-ref": "", "x-site": "" });
    });

    it("never overwrites a phone the form already holds", async () => {
      document.body.innerHTML = html();
      const phone = document.querySelector<HTMLInputElement>(
        'input[type="tel"], input[name*="phone" i]',
      );
      expect(phone).not.toBeNull();
      if (phone) phone.value = "+44 20 7946 0958";

      await create().fill(document, {
        jobId: "job-2",
        idempotencyKey: "key-2",
        profile,
      });

      expect(phone?.value).toBe("+44 20 7946 0958");
    });
  },
);
