import { describe, expect, it } from "vitest";

import { createPanelText } from "./panel-text";

const strings = {
  saveJob: "Save to NextJob",
  saveFailed: "Couldn't save the job (status {{status}}).",
  fields_one: "{{count}} field",
  fields_other: "{{count}} fields",
  submission: { failed: "Couldn't record this submission." },
};

const arabic = {
  fields_zero: "بلا حقول",
  fields_one: "حقل واحد",
  fields_two: "حقلان",
  fields_few: "{{count}} حقول",
  fields_many: "{{count}} حقلًا",
  fields_other: "{{count}} حقل",
};

describe("createPanelText", () => {
  const { t } = createPanelText({ locale: "en", dir: "ltr", strings });

  it("reads plain and nested keys", () => {
    expect(t("saveJob")).toBe("Save to NextJob");
    expect(t("submission.failed")).toBe("Couldn't record this submission.");
  });

  it("fills placeholders", () => {
    expect(t("saveFailed", { status: 503 })).toBe(
      "Couldn't save the job (status 503).",
    );
  });

  it("picks the English plural form, falling back to _other", () => {
    expect(t("fields", { count: 1 })).toBe("1 field");
    expect(t("fields", { count: 0 })).toBe("0 fields");
    expect(t("fields", { count: 7 })).toBe("7 fields");
  });

  it("picks each Arabic plural form, _zero for a count of 0", () => {
    const ar = createPanelText({ locale: "ar", dir: "rtl", strings: arabic });
    expect(
      [0, 1, 2, 3, 11, 100].map((count) => ar.t("fields", { count })),
    ).toEqual(["بلا حقول", "حقل واحد", "حقلان", "3 حقول", "11 حقلًا", "100 حقل"]);
    expect(ar.dir).toBe("rtl");
  });

  it("returns the key itself when the copy is missing", () => {
    expect(t("missing.key")).toBe("missing.key");
  });
});
