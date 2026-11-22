/**
 * What the CV import dialog does with a chosen or dropped file. Pure so the
 * rules are tested without a browser: the size is checked before the file is
 * read into memory, and the file's type decides how it is read (text as is,
 * PDF and Word through the document reader).
 */

/** Well above any real CV (the server caps the text at 100k characters). */
export const MAX_IMPORT_FILE_BYTES = 1_000_000;

/** A PDF or Word resume is larger than its text; still far above a real one. */
export const MAX_DOCUMENT_BYTES = 10_000_000;

const TEXT_EXTENSIONS = new Set([".txt", ".md", ".csv"]);

export type ImportFileFormat = "text" | "json_resume" | "pdf" | "docx";

export type ImportFileCheck =
  | { readonly ok: true; readonly format: ImportFileFormat }
  | { readonly ok: false; readonly reason: "unsupported" | "tooLarge" };

const extensionOf = (name: string): string => {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot).toLowerCase();
};

const formatOf = (extension: string): ImportFileFormat | null => {
  if (TEXT_EXTENSIONS.has(extension)) return "text";
  if (extension === ".json") return "json_resume";
  if (extension === ".pdf") return "pdf";
  if (extension === ".docx") return "docx";
  return null;
};

export const checkImportFile = (
  name: string,
  size: number,
): ImportFileCheck => {
  const format = formatOf(extensionOf(name));
  if (!format) return { ok: false, reason: "unsupported" };

  const isDocument = format === "pdf" || format === "docx";
  const cap = isDocument ? MAX_DOCUMENT_BYTES : MAX_IMPORT_FILE_BYTES;
  if (size > cap) return { ok: false, reason: "tooLarge" };

  return { ok: true, format };
};
