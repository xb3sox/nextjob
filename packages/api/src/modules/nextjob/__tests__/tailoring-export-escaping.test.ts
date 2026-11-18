import { beforeEach, describe, expect, it } from "vitest";

import { getUserStore, resetStoreForTesting } from "../store";
import {
  exportTailoredDocument,
  generateTailoredDocumentForJob,
  updateTailoredStatement,
} from "../tailoring-service";
import { wordDocumentXml } from "./docx-test-helpers";

// Regression coverage for the HTML injection reported in #314: candidate-
// controlled text must come out escaped in every markup export format.
const XSS_PAYLOAD = `<script>alert("xss")</script><img src=x onerror=alert(1)> & 'Safe'`;

const createDocWithPayload = (userId: string, language: "en" | "ar") => {
  const doc = generateTailoredDocumentForJob(userId, {
    jobId: "job-remotive-101",
    language,
    includeCoverLetter: false,
  });
  const statement = doc.statements[0];
  expect(statement).toBeDefined();
  updateTailoredStatement(userId, {
    documentId: doc.id,
    statementId: statement!.id,
    action: "edit",
    editedText: XSS_PAYLOAD,
  });
  return doc;
};

describe("tailored document export escaping (#314)", () => {
  beforeEach(() => {
    resetStoreForTesting();
  });

  it.each(["en", "ar"] as const)(
    "escapes candidate text in the %s pdf_html export",
    async (language) => {
      const userId = `export-escape-html-${language}`;
      const doc = createDocWithPayload(userId, language);

      const { content } = await exportTailoredDocument(
        userId,
        doc.id,
        "pdf_html",
      );

      expect(content).not.toContain("<script>");
      expect(content).not.toContain("<img");
      expect(content).toContain(
        "&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;",
      );
      expect(content).toContain(
        "&lt;img src=x onerror=alert(1)&gt; &amp; &#39;Safe&#39;",
      );
    },
  );

  it("escapes candidate text in the docx export", async () => {
    const userId = "export-escape-docx";
    const doc = createDocWithPayload(userId, "en");

    const exported = await exportTailoredDocument(userId, doc.id, "docx");
    const content = wordDocumentXml(exported.content);

    expect(content).not.toContain("<script>");
    expect(content).not.toContain("<img");
    expect(content).toContain("&lt;script&gt;");
  });

  it("escapes a corrupted language value in the html lang attribute", async () => {
    const userId = "export-escape-lang";
    const doc = generateTailoredDocumentForJob(userId, {
      jobId: "job-remotive-101",
      language: "en",
      includeCoverLetter: false,
    });
    // Simulates a tampered or legacy row: the schema only admits en/ar/es,
    // but the export must not trust the stored value.
    const stored = getUserStore(userId).tailoredDocuments.find(
      (d) => d.id === doc.id,
    );
    expect(stored).toBeDefined();
    Object.assign(stored!, { language: `en" onload="alert(1)` });

    const { content } = await exportTailoredDocument(
      userId,
      doc.id,
      "pdf_html",
    );

    expect(content).not.toContain(`onload="alert(1)"`);
    expect(content).toContain(`lang="en&quot; onload=&quot;alert(1)"`);
  });
});
