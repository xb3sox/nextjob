import { checkZipExpansion } from "./zip-preflight";

/**
 * Reads the text out of a resume PDF or Word file, in the person's own
 * browser: the file is never uploaded. Only the extracted text goes on to the
 * normal import (which stays capped, rate limited and shown for review before
 * anything is saved). Both parsers are loaded on first use so they stay out of
 * the career page's initial bundle.
 */

export type DocumentKind = "pdf" | "docx";

/** More pages than any resume has; also bounds the work a hostile PDF can ask for. */
export const MAX_PDF_PAGES = 40;

/**
 * The server rejects longer text (MAX_CAREER_IMPORT_CHARS). It is repeated
 * here instead of imported so the client bundle does not pull in the API
 * schema; a test fails if the two drift apart.
 */
export const MAX_EXTRACTED_CHARS = 100_000;

export type ExtractFailure =
  | "unreadable"
  | "noText"
  | "tooLong"
  | "tooManyPages"
  | "tooLarge";

export type ExtractResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: ExtractFailure };

type RawExtract =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: ExtractFailure };

const readPdf = async (data: ArrayBuffer): Promise<RawExtract> => {
  const { extractText, getDocumentProxy } = await import("unpdf");
  // pdf.js may take ownership of the buffer, so it gets its own copy.
  const pdf = await getDocumentProxy(new Uint8Array(data.slice(0)));
  try {
    if (pdf.numPages > MAX_PDF_PAGES) {
      return { ok: false, reason: "tooManyPages" };
    }
    const { text } = await extractText(pdf, { mergePages: true });
    return { ok: true, text };
  } finally {
    await pdf.loadingTask.destroy();
  }
};

type MammothApi = typeof import("mammoth");

const isMammothApi = (value: unknown): value is MammothApi =>
  typeof value === "object" && value !== null && "extractRawText" in value;

// The browser build is the one that reads an ArrayBuffer (the Node build only
// takes a Buffer or a path), and it is the one that ships to the client.
const loadMammoth = async (): Promise<MammothApi> => {
  const loaded: unknown = await import("mammoth/mammoth.browser.min.js");
  // A UMD bundle surfaces either as the namespace or under `default`.
  const api =
    isMammothApi(loaded) || typeof loaded !== "object" || loaded === null
      ? loaded
      : "default" in loaded
        ? loaded.default
        : loaded;
  if (!isMammothApi(api)) throw new Error("Word reader failed to load");
  return api;
};

const readDocx = async (data: ArrayBuffer): Promise<RawExtract> => {
  // Before the parser inflates anything: a zip can declare it expands far
  // beyond what a resume could hold.
  const zip = checkZipExpansion(data);
  if (!zip.ok) return zip;
  const mammoth = await loadMammoth();
  const { value } = await mammoth.extractRawText({ arrayBuffer: data });
  return { ok: true, text: value };
};

export const extractDocumentText = async (
  data: ArrayBuffer,
  kind: DocumentKind,
): Promise<ExtractResult> => {
  let raw: RawExtract;
  try {
    raw = kind === "pdf" ? await readPdf(data) : await readDocx(data);
  } catch {
    // Corrupt, encrypted, or not the type its name claims.
    return { ok: false, reason: "unreadable" };
  }
  if (!raw.ok) return raw;

  const text = raw.text.replace(/\n{3,}/g, "\n\n").trim();
  // A scanned PDF is an image: there is nothing to read, and importing an
  // empty document would look like it worked.
  if (!text) return { ok: false, reason: "noText" };
  if (text.length > MAX_EXTRACTED_CHARS) {
    return { ok: false, reason: "tooLong" };
  }
  return { ok: true, text };
};
