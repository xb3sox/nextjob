import { describe, expect, it } from "vitest";

import { checkImportFile, MAX_IMPORT_FILE_BYTES } from "../import-file";

describe("checkImportFile", () => {
  it("accepts plain text formats and picks the import format", () => {
    expect(checkImportFile("cv.txt", 2_000)).toEqual({
      ok: true,
      format: "text",
    });
    expect(checkImportFile("cv.MD", 2_000)).toEqual({
      ok: true,
      format: "text",
    });
    expect(checkImportFile("cv.csv", 2_000)).toEqual({
      ok: true,
      format: "text",
    });
    expect(checkImportFile("resume.JSON", 2_000)).toEqual({
      ok: true,
      format: "json_resume",
    });
  });

  it("names binary documents so the dialog can explain them", () => {
    expect(checkImportFile("cv.pdf", 2_000)).toEqual({
      ok: false,
      reason: "binary",
    });
    expect(checkImportFile("cv.DOCX", 2_000)).toEqual({
      ok: false,
      reason: "binary",
    });
  });

  it("rejects other types and names without an extension", () => {
    expect(checkImportFile("photo.png", 2_000)).toEqual({
      ok: false,
      reason: "unsupported",
    });
    expect(checkImportFile("resume", 2_000)).toEqual({
      ok: false,
      reason: "unsupported",
    });
    expect(checkImportFile(".txt", 2_000)).toEqual({
      ok: true,
      format: "text",
    });
  });

  it("rejects a file over the size cap before it is read", () => {
    expect(checkImportFile("cv.txt", MAX_IMPORT_FILE_BYTES)).toEqual({
      ok: true,
      format: "text",
    });
    expect(checkImportFile("cv.txt", MAX_IMPORT_FILE_BYTES + 1)).toEqual({
      ok: false,
      reason: "tooLarge",
    });
  });

  it("reports a binary type before size so the user sees the real reason", () => {
    expect(checkImportFile("cv.pdf", MAX_IMPORT_FILE_BYTES * 5)).toEqual({
      ok: false,
      reason: "binary",
    });
  });
});
