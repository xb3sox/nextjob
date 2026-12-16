import { describe, expect, it } from "vitest";

import {
  CONSENT_FIELDS,
  exportFileName,
  isErasureConfirmed,
} from "./privacy-actions";

describe("CONSENT_FIELDS", () => {
  it("lists the web toggles in the web order", () => {
    expect(CONSENT_FIELDS).toEqual([
      "dataProcessingConsent",
      "aiAnalysisConsent",
      "autoApplyConsent",
    ]);
  });
});

describe("isErasureConfirmed", () => {
  it("is true only when the server says the data was erased", () => {
    expect(isErasureConfirmed({ erased: true, subjectId: "u1" })).toBe(true);
  });

  it("is false when the database erasure failed (200 with erased: false)", () => {
    expect(isErasureConfirmed({ erased: false, subjectId: "u1" })).toBe(false);
  });

  it("is false for anything that is not an erasure result", () => {
    expect(isErasureConfirmed(null)).toBe(false);
    expect(isErasureConfirmed("erased")).toBe(false);
    expect(isErasureConfirmed({ erased: "true" })).toBe(false);
  });
});

describe("exportFileName", () => {
  it("names the export like the web download", () => {
    expect(exportFileName(new Date("2026-12-16T10:00:00Z"))).toBe(
      "nextjob-export-2026-12-16.json",
    );
  });
});
