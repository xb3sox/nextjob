import { beforeEach, describe, expect, it } from "vitest";

import { getUserStore, resetStoreForTesting } from "../store";
import {
  exportTailoredDocument,
  generateTailoredDocumentForJob,
  updateTailoredStatement,
} from "../tailoring-service";
import { wordDocumentXml } from "./docx-test-helpers";

describe("Cover Letter Studio & Keyword Telemetry", () => {
  const userId = "user-cover-letter-001";

  beforeEach(() => {
    resetStoreForTesting();
  });

  it("generates an evidence-constrained cover letter alongside the tailored resume without overwriting it", async () => {
    const resumeDoc = generateTailoredDocumentForJob(userId, {
      jobId: "job-remotive-101",
      language: "en",
      includeCoverLetter: true,
      documentType: "resume",
    });

    const coverDoc = generateTailoredDocumentForJob(userId, {
      jobId: "job-remotive-101",
      language: "en",
      includeCoverLetter: true,
      documentType: "cover_letter",
    });

    const store = getUserStore(userId);
    const verifiedClaimIds = new Set(
      store.claims
        .filter(
          (c) => c.verificationStatus === "verified" && c.confidence >= 0.8,
        )
        .map((c) => c.id),
    );

    expect(resumeDoc.id).not.toBe(coverDoc.id);
    expect(resumeDoc.documentType).toBe("resume");
    expect(coverDoc.documentType).toBe("cover_letter");
    expect(store.tailoredDocuments.length).toBeGreaterThanOrEqual(2);

    expect(coverDoc.unsupportedClaimCount).toBe(0);
    expect(coverDoc.validationPassed).toBe(true);
    expect(coverDoc.coverLetter).toBeTruthy();
    expect(coverDoc.statements.length).toBeGreaterThanOrEqual(2);

    for (const stmt of coverDoc.statements) {
      expect(stmt.sourceClaimIds.length).toBeGreaterThan(0);
      for (const cid of stmt.sourceClaimIds) {
        expect(verifiedClaimIds.has(cid)).toBe(true);
      }
    }
  });

  it("tracks matched and missing job keywords without fabricating missing skills in cover letter statements", async () => {
    const coverDoc = generateTailoredDocumentForJob(userId, {
      jobId: "job-greenhouse-405",
      language: "en",
      includeCoverLetter: true,
      documentType: "cover_letter",
    });

    expect(coverDoc.missingKeywords).toBeDefined();
    expect(coverDoc.missingKeywords?.length ?? 0).toBeGreaterThan(0);

    const combinedText = `${coverDoc.coverLetter ?? ""} ${coverDoc.statements.map((s) => s.proposedText).join(" ")}`;
    expect(combinedText).not.toContain("RTOS");
    expect(combinedText).not.toContain("FPGA");
    expect(combinedText).not.toContain("Top Secret");
  });

  it("exports cover letter documents to html (with RTL for Arabic), docx, and json", async () => {
    const arCoverDoc = generateTailoredDocumentForJob(userId, {
      jobId: "job-remotive-101",
      language: "ar",
      includeCoverLetter: true,
      documentType: "cover_letter",
    });

    const htmlExport = await exportTailoredDocument(
      userId,
      arCoverDoc.id,
      "pdf_html",
    );
    expect(htmlExport.direction).toBe("rtl");
    expect(htmlExport.fileName).toContain("Cover_Letter.html");
    expect(htmlExport.content).toContain('dir="rtl"');

    const docxExport = await exportTailoredDocument(
      userId,
      arCoverDoc.id,
      "docx",
    );
    expect(docxExport.fileName).toContain("Cover_Letter.docx");
    expect(docxExport.mimeType).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(wordDocumentXml(docxExport.content)).toContain("<w:bidi/>");

    const jsonExport = await exportTailoredDocument(
      userId,
      arCoverDoc.id,
      "json",
    );
    const parsed = JSON.parse(jsonExport.content) as {
      coverLetter: string | null;
      direction: string;
    };
    expect(parsed.direction).toBe("rtl");
    expect(parsed.coverLetter).toBeTruthy();
  });

  it("preserves cover letter payload hash on idempotent accept and keeps coverLetter & exports in sync on edit/reject without duplication", async () => {
    const coverDoc = generateTailoredDocumentForJob(userId, {
      jobId: "job-remotive-101",
      language: "en",
      includeCoverLetter: true,
      documentType: "cover_letter",
    });

    const initialHash = coverDoc.payloadHash;
    coverDoc.status = "approved";

    // Accepting an already-accepted statement preserves hash and approval status
    const firstStmt = coverDoc.statements[0]!;
    const afterAccept = updateTailoredStatement(userId, {
      documentId: coverDoc.id,
      statementId: firstStmt.id,
      action: "accept",
    });
    expect(afterAccept.payloadHash).toBe(initialHash);
    expect(afterAccept.status).toBe("approved");

    // Editing the opening statement updates doc.coverLetter and does not duplicate the opening in HTML or DOCX exports
    const editedOpening = "Edited verified opening paragraph for CloudScale.";
    const afterEdit = updateTailoredStatement(userId, {
      documentId: coverDoc.id,
      statementId: firstStmt.id,
      action: "edit",
      editedText: editedOpening,
    });
    expect(afterEdit.coverLetter).toContain(editedOpening);

    const htmlAfterEdit = await exportTailoredDocument(
      userId,
      coverDoc.id,
      "pdf_html",
    );
    expect(htmlAfterEdit.content.split(editedOpening).length - 1).toBe(1);

    const docxAfterEdit = await exportTailoredDocument(
      userId,
      coverDoc.id,
      "docx",
    );
    expect(docxAfterEdit.mimeType).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(
      wordDocumentXml(docxAfterEdit.content).split(editedOpening).length - 1,
    ).toBe(1);

    // Rejecting a statement excludes it from doc.coverLetter and exports
    const closingStmt = coverDoc.statements[coverDoc.statements.length - 1]!;
    const removedText = closingStmt.proposedText;
    const afterReject = updateTailoredStatement(userId, {
      documentId: coverDoc.id,
      statementId: closingStmt.id,
      action: "reject",
    });
    expect(afterReject.coverLetter).not.toContain(removedText);

    const htmlAfterReject = await exportTailoredDocument(
      userId,
      coverDoc.id,
      "pdf_html",
    );
    expect(htmlAfterReject.content).not.toContain(removedText);
  });
});
