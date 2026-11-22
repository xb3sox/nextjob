/**
 * What the CV import dialog does with a chosen or dropped file. Pure so the
 * rules are tested without a browser: only plain-text formats are read in the
 * browser, and the size is checked before the file is read into memory.
 */

/** Well above any real CV (the server caps the text at 100k characters). */
export const MAX_IMPORT_FILE_BYTES = 1_000_000;

const TEXT_EXTENSIONS = new Set([".txt", ".md", ".csv"]);
const JSON_EXTENSION = ".json";
const BINARY_EXTENSIONS = new Set([".pdf", ".docx"]);

export type ImportFileCheck =
  | { readonly ok: true; readonly format: "text" | "json_resume" }
  | {
      readonly ok: false;
      readonly reason: "binary" | "unsupported" | "tooLarge";
    };

const extensionOf = (name: string): string => {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot).toLowerCase();
};

export const checkImportFile = (
  name: string,
  size: number,
): ImportFileCheck => {
  const extension = extensionOf(name);

  // A binary document is named first so the person sees the real reason, not
  // "too large", for a PDF that happens to be big.
  if (BINARY_EXTENSIONS.has(extension)) {
    return { ok: false, reason: "binary" };
  }

  const isJson = extension === JSON_EXTENSION;
  if (!isJson && !TEXT_EXTENSIONS.has(extension)) {
    return { ok: false, reason: "unsupported" };
  }

  if (size > MAX_IMPORT_FILE_BYTES) {
    return { ok: false, reason: "tooLarge" };
  }

  return { ok: true, format: isJson ? "json_resume" : "text" };
};
