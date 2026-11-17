import { beforeEach, describe, expect, it } from "vitest";

import { getUserStore, resetStoreForTesting } from "../store";
import {
  exportTailoredDocument,
  generateTailoredDocumentForJob,
} from "../tailoring-service";

describe("AI-use disclosure on exports (§3 P2-10)", () => {
  const userA = "user-disclosure-001";

  beforeEach(() => {
    resetStoreForTesting();
  });

  const seedDoc = (aiRefined: boolean) => {
    const doc = generateTailoredDocumentForJob(userA, {
      jobId: "job-remotive-101",
      language: "en",
      includeCoverLetter: true,
    });
    const store = getUserStore(userA);
    const stored = store.tailoredDocuments.find((d) => d.id === doc.id);
    if (!stored) throw new Error("test document missing");
    stored.aiRefined = aiRefined;
    return stored;
  };

  it("appends the localized disclosure to every format when requested and AI-refined", () => {
    const doc = seedDoc(true);

    const jsonExport = exportTailoredDocument(userA, doc.id, "json", true);
    const parsed = JSON.parse(jsonExport.content) as {
      aiDisclosure?: string;
    };
    expect(parsed.aiDisclosure).toContain("AI-use disclosure");
    expect(parsed.aiDisclosure).toContain("verified claims");
    expect(parsed.aiDisclosure).toContain("approved by the candidate");

    const docxExport = exportTailoredDocument(userA, doc.id, "docx", true);
    expect(docxExport.content).toContain("AI-use disclosure");

    const htmlExport = exportTailoredDocument(userA, doc.id, "pdf_html", true);
    expect(htmlExport.content).toContain("AI-use disclosure");
  });

  it("never discloses without AI refinement or without the toggle", () => {
    const refinedDoc = seedDoc(true);
    const plainDoc = seedDoc(false);

    // Toggle off on an AI-refined document: no disclosure anywhere.
    const jsonExport = exportTailoredDocument(
      userA,
      refinedDoc.id,
      "json",
      false,
    );
    expect(
      (JSON.parse(jsonExport.content) as { aiDisclosure?: string })
        .aiDisclosure,
    ).toBeUndefined();

    // Toggle on but deterministically-generated document: no fabricated
    // provenance.
    const plainJson = exportTailoredDocument(userA, plainDoc.id, "json", true);
    expect(
      (JSON.parse(plainJson.content) as { aiDisclosure?: string }).aiDisclosure,
    ).toBeUndefined();
    const plainHtml = exportTailoredDocument(
      userA,
      plainDoc.id,
      "pdf_html",
      true,
    );
    expect(plainHtml.content).not.toContain("AI-use disclosure");
  });

  it("localizes the disclosure to the document language", () => {
    const arDoc = generateTailoredDocumentForJob(userA, {
      jobId: "job-remotive-101",
      language: "ar",
      includeCoverLetter: true,
    });
    const store = getUserStore(userA);
    const stored = store.tailoredDocuments.find((d) => d.id === arDoc.id);
    if (!stored) throw new Error("test document missing");
    stored.aiRefined = true;

    const htmlExport = exportTailoredDocument(
      userA,
      stored.id,
      "pdf_html",
      true,
    );
    expect(htmlExport.content).toContain("إفصاح عن استخدام الذكاء الاصطناعي");
  });
});
