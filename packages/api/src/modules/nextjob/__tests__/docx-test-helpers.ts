import { strFromU8, unzipSync } from "fflate";

/** The body XML inside a base64-encoded .docx (a zip archive). */
export const wordDocumentXml = (base64: string): string => {
  const files = unzipSync(Buffer.from(base64, "base64"));
  const body = files["word/document.xml"];
  if (!body) throw new Error("word/document.xml missing");
  return strFromU8(body);
};
