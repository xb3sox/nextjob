import { describe, expect, it } from "vitest";

import { careerEvidenceItemSchema } from "../../../schema/nextjob";
import { evidenceFromRow, evidenceToRow } from "../evidence-persistence";

import type { z } from "zod";

type EvidenceItem = z.infer<typeof careerEvidenceItemSchema>;

const TYPES = careerEvidenceItemSchema.shape.type.options;

const item = (type: EvidenceItem["type"]): EvidenceItem => ({
  id: `ev-${type}`,
  userId: "user-1",
  type,
  title: `Title for ${type}`,
  fileName: type === "resume_pdf" ? "cv.pdf" : null,
  contentHash: "a".repeat(64),
  extractedFactCount: 7,
  conflictCount: 2,
  importedAt: "2026-11-22T10:15:30.123Z",
});

/** What the database hands back for an inserted row. */
const stored = (original: EvidenceItem) => {
  const row = evidenceToRow(original);
  return {
    id: row.id ?? "",
    userId: row.userId,
    sourceType: row.sourceType,
    fileName: row.fileName ?? null,
    mimeType: null,
    contentHash: row.contentHash,
    rawText: null,
    extractedData: row.extractedData ?? null,
    createdAt: row.createdAt ?? new Date(),
  };
};

describe("evidence persistence mapping", () => {
  it.each(TYPES)("round-trips an evidence record of type %s", (type) => {
    const original = item(type);
    expect(evidenceFromRow(stored(original))).toEqual(original);
  });

  it("never stores the raw text", () => {
    expect(evidenceToRow(item("resume_text")).rawText).toBeUndefined();
  });

  it("keeps the exact type even though the table's source type is coarse", () => {
    expect(evidenceToRow(item("certificate")).sourceType).toBe("manual");
    expect(evidenceFromRow(stored(item("certificate"))).type).toBe(
      "certificate",
    );
  });

  it("falls back to the source type for a row written without extracted data", () => {
    const row = { ...stored(item("resume_pdf")), extractedData: null };
    const restored = evidenceFromRow(row);
    expect(restored.type).toBe("resume_pdf");
    expect(restored.title).toBe("cv.pdf");
    expect(restored.extractedFactCount).toBe(0);
    expect(restored.conflictCount).toBe(0);
  });

  it("ignores counts that are not non-negative numbers", () => {
    const row = {
      ...stored(item("json_resume")),
      extractedData: {
        type: "json_resume",
        title: "t",
        extractedFactCount: "many",
        conflictCount: -3,
      },
    };
    const restored = evidenceFromRow(row);
    expect(restored.extractedFactCount).toBe(0);
    expect(restored.conflictCount).toBe(0);
  });
});
