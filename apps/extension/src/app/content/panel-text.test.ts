import { describe, expect, it } from "vitest";

import {
  createPanelText,
  formatStatus,
  loadPanelText,
  statusPart,
} from "./panel-text";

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

/** A background that never answers. */
const neverAnswers = (): Promise<never> => new Promise(() => undefined);

describe("loadPanelText", () => {
  const arabicCopy = {
    locale: "ar",
    dir: "rtl" as const,
    strings: { saveJob: "حفظ في NextJob" },
  };

  it("returns the localized copy when it arrives", async () => {
    const text = await loadPanelText(() => Promise.resolve(arabicCopy), 50);
    expect(text?.t("saveJob")).toBe("حفظ في NextJob");
    expect(text?.dir).toBe("rtl");
  });

  it("gives up after the timeout when the background never answers", async () => {
    expect(await loadPanelText(neverAnswers, 20)).toBeNull();
  });

  it("returns null for an empty answer, so English stays", async () => {
    expect(
      await loadPanelText(
        () => Promise.resolve({ ...arabicCopy, strings: {} }),
        50,
      ),
    ).toBeNull();
  });

  it("rejects when the request fails, for the caller to log", async () => {
    await expect(
      loadPanelText(() => Promise.reject(new Error("no receiver")), 50),
    ).rejects.toThrow("no receiver");
  });
});

describe("formatStatus", () => {
  it("words a stored status with the copy in use when it renders", () => {
    // Set while only English was available, shown after Arabic arrived.
    const parts = [
      statusPart("autofillFailed"),
      statusPart("fields", { count: 2 }),
    ];
    const english = createPanelText({
      locale: "en",
      dir: "ltr",
      strings: { autofillFailed: "Autofill failed.", ...strings },
    });
    const arabicText = createPanelText({
      locale: "ar",
      dir: "rtl",
      strings: { autofillFailed: "فشلت التعبئة.", ...arabic },
    });
    expect(formatStatus(parts, english)).toBe("Autofill failed. — 2 fields");
    expect(formatStatus(parts, arabicText)).toBe("فشلت التعبئة. — حقلان");
  });
});
