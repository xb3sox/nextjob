import { describe, expect, it } from "vitest";

import { parseConversationalUpdate } from "../conversational-parser";

describe("conversational career updates", () => {
  it.each([
    [
      "I was promoted to Staff Engineer at Acme Corp.",
      {
        category: "experience",
        title: "Staff Engineer",
        organization: "Acme Corp",
      },
    ],
    [
      "Got promoted to Information Manager",
      {
        category: "experience",
        title: "Information Manager",
        organization: null,
      },
    ],
    [
      "Me ascendieron a Gerente de Producto en Globex.",
      {
        category: "experience",
        title: "Gerente de Producto",
        organization: "Globex",
      },
    ],
    [
      "تمت ترقيتي إلى مدير منتج في شركة نماء",
      {
        category: "experience",
        title: "مدير منتج",
        organization: "شركة نماء",
      },
    ],
  ] as const)("reads a promotion: %s", (message, expected) => {
    expect(parseConversationalUpdate(message)).toEqual({
      ...expected,
      skills: [],
    });
  });

  it.each([
    [
      "I earned the AWS Solutions Architect certification.",
      "AWS Solutions Architect certification",
    ],
    ["Certified in Kubernetes Administration", "Kubernetes Administration"],
    ["Obtuve la certificación PMP", "certificación PMP"],
    ["حصلت على شهادة PMP", "شهادة PMP"],
  ])(
    "reads a certification without inventing its issuer: %s",
    (message, title) => {
      expect(parseConversationalUpdate(message)).toEqual({
        category: "certification",
        title,
        organization: null,
        skills: [],
      });
    },
  );

  it.each([
    ["I learned Rust, Go and Kotlin.", ["Rust", "Go", "Kotlin"]],
    ["Aprendí Rust y Go", ["Rust", "Go"]],
    ["تعلمت Rust و Go", ["Rust", "Go"]],
  ])("reads skills: %s", (message, skills) => {
    expect(parseConversationalUpdate(message)).toMatchObject({
      category: "skill",
      organization: null,
      skills,
      title: skills.join(", "),
    });
  });

  it.each([
    [
      "تَمَّتْ تَرْقِيَتِي إِلَى مُدِيرِ مُنْتَجٍ فِي شَرِكَةِ نَمَاء",
      { category: "experience", title: "مُدِيرِ مُنْتَجٍ", organization: "شَرِكَةِ نَمَاء" },
    ],
    [
      "حَصَلْتُ عَلَى شَهَادَةِ PMP",
      { category: "certification", title: "شَهَادَةِ PMP", organization: null },
    ],
    [
      "تعـلّمت Rust وَ Go",
      { category: "skill", title: "Rust, Go", organization: null },
    ],
  ] as const)(
    "reads Arabic written with vowel marks or tatweel: %s",
    (message, expected) => {
      expect(parseConversationalUpdate(message)).toMatchObject(expected);
    },
  );

  it("leaves what it cannot read empty instead of making it up", () => {
    expect(parseConversationalUpdate("Things are going well at work")).toEqual({
      category: "experience",
      title: null,
      organization: null,
      skills: [],
    });
  });
});
