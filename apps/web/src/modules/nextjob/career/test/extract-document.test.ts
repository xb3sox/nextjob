// @vitest-environment node
import JSZip from "jszip";
import { describe, expect, it } from "vitest";

import { MAX_CAREER_IMPORT_CHARS } from "@workspace/api/schema";

import {
  extractDocumentText,
  MAX_EXTRACTED_CHARS,
  MAX_PDF_PAGES,
} from "../extract-document";

const encoder = new TextEncoder();

/** A minimal valid PDF: one Helvetica line per entry, one page per group. */
const makePdf = (pages: readonly (readonly string[])[]): ArrayBuffer => {
  const objects: string[] = [];
  const pageIds = pages.map((_, index) => 4 + index * 2);
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageIds
    .map((id) => `${id} 0 R`)
    .join(" ")}] /Count ${pages.length} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  pages.forEach((lines, index) => {
    const pageId = 4 + index * 2;
    const stream = `BT /F1 12 Tf 14 TL 50 700 Td ${lines
      .map((line) => `(${line}) Tj T*`)
      .join(" ")} ET`;
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
    objects[pageId + 1] =
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = body.length;
    body += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefAt = body.length;
  body += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) {
    body += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF`;
  return encoder.encode(body).buffer;
};

const makeDocx = async (
  paragraphs: readonly string[],
): Promise<ArrayBuffer> => {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs
      .map((text) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`)
      .join("")}</w:body></w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
};

describe("extractDocumentText", () => {
  it("reads the text of a PDF, page after page", async () => {
    const pdf = makePdf([
      ["Senior Engineer at Acme Corp", "Built payment APIs"],
      ["Education", "BSc Computer Science"],
    ]);
    const result = await extractDocumentText(pdf, "pdf");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.text).toContain("Senior Engineer at Acme Corp");
    expect(result.text).toContain("Built payment APIs");
    expect(result.text).toContain("BSc Computer Science");
    expect(result.text.indexOf("Acme")).toBeLessThan(
      result.text.indexOf("BSc"),
    );
  });

  it("reads the text of a Word document, Arabic included", async () => {
    const docx = await makeDocx([
      "Senior Engineer at Acme Corp",
      "مهندس برمجيات في شركة أكمي",
    ]);
    const result = await extractDocumentText(docx, "docx");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.text).toContain("Senior Engineer at Acme Corp");
    expect(result.text).toContain("مهندس برمجيات في شركة أكمي");
  });

  it("says so when a PDF has no text layer instead of importing nothing", async () => {
    const result = await extractDocumentText(makePdf([[""]]), "pdf");
    expect(result).toEqual({ ok: false, reason: "noText" });
  });

  it("reports a corrupt file as unreadable, for both formats", async () => {
    const junk = encoder.encode("this is not a document").buffer;
    expect(await extractDocumentText(junk, "pdf")).toEqual({
      ok: false,
      reason: "unreadable",
    });
    expect(await extractDocumentText(junk, "docx")).toEqual({
      ok: false,
      reason: "unreadable",
    });
  });

  it("refuses a PDF with more pages than a resume could have", async () => {
    const many = Array.from({ length: MAX_PDF_PAGES + 1 }, () => ["Page"]);
    const result = await extractDocumentText(makePdf(many), "pdf");
    expect(result).toEqual({ ok: false, reason: "tooManyPages" });
  });

  it("refuses text longer than the server will accept", async () => {
    const long = await makeDocx(["x".repeat(MAX_EXTRACTED_CHARS + 1)]);
    const result = await extractDocumentText(long, "docx");
    expect(result).toEqual({ ok: false, reason: "tooLong" });
  });

  it("keeps its limit in step with the server's import cap", () => {
    expect(MAX_EXTRACTED_CHARS).toBe(MAX_CAREER_IMPORT_CHARS);
  });
});
