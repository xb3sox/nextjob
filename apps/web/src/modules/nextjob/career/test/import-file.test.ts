import { describe, expect, it } from "vitest";

import {
  checkImportFile,
  MAX_DOCUMENT_BYTES,
  MAX_IMPORT_FILE_BYTES,
} from "../import-file";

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

  it("accepts PDF and Word documents as their own formats", () => {
    expect(checkImportFile("cv.pdf", 2_000)).toEqual({
      ok: true,
      format: "pdf",
    });
    expect(checkImportFile("CV.DOCX", 2_000)).toEqual({
      ok: true,
      format: "docx",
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
    // The legacy binary Word format cannot be read.
    expect(checkImportFile("cv.doc", 2_000)).toEqual({
      ok: false,
      reason: "unsupported",
    });
    expect(checkImportFile(".txt", 2_000)).toEqual({
      ok: true,
      format: "text",
    });
  });

  it("caps a text file at 1 MB before it is read", () => {
    expect(checkImportFile("cv.txt", MAX_IMPORT_FILE_BYTES)).toEqual({
      ok: true,
      format: "text",
    });
    expect(checkImportFile("cv.txt", MAX_IMPORT_FILE_BYTES + 1)).toEqual({
      ok: false,
      reason: "tooLarge",
    });
  });

  it("allows documents more room than text but still caps them", () => {
    expect(MAX_DOCUMENT_BYTES).toBeGreaterThan(MAX_IMPORT_FILE_BYTES);
    expect(checkImportFile("cv.pdf", MAX_DOCUMENT_BYTES)).toEqual({
      ok: true,
      format: "pdf",
    });
    expect(checkImportFile("cv.docx", MAX_DOCUMENT_BYTES + 1)).toEqual({
      ok: false,
      reason: "tooLarge",
    });
  });
});
