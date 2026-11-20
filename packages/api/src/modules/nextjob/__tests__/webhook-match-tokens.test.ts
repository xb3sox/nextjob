import { describe, expect, it } from "vitest";

import { matchTokenSetsOverlapFully, toMatchTokens } from "../store";

const matches = (field: string, hint: string) =>
  matchTokenSetsOverlapFully(toMatchTokens(field), toMatchTokens(hint));

describe("webhook match words", () => {
  it("splits on whitespace, dots and hyphens, without duplicates", () => {
    expect(toMatchTokens("  Senior Full-Stack  Engineer ")).toEqual([
      "senior",
      "full",
      "stack",
      "engineer",
    ]);
    expect(toMatchTokens("Node.js / Node.js")).toEqual(["node", "js"]);
    expect(toMatchTokens("شركة الأفق للتقنية")).toEqual([
      "شركة",
      "الأفق",
      "للتقنية",
    ]);
    expect(toMatchTokens("")).toEqual([]);
  });

  it("matches whole words in either direction", () => {
    expect(matches("Acme Cloud Systems", "Acme")).toBe(true);
    expect(matches("Acme", "Acme Cloud Systems")).toBe(true);
    expect(matches("Senior Full-Stack Engineer", "full stack engineer")).toBe(
      true,
    );
    expect(matches("Acme Inc.", "acme inc")).toBe(true);
  });

  it("does not match partial words, unrelated words or empty values", () => {
    expect(matches("Engineer", "Eng")).toBe(false);
    expect(matches("Acme Cloud", "Acme Robotics")).toBe(false);
    expect(matches("", "Acme")).toBe(false);
    expect(matches("Acme", "")).toBe(false);
  });
});
