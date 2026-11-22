import { careerEvidenceItemSchema } from "../../schema/nextjob";

import type { careerEvidence } from "@workspace/db/schema";
import type { z } from "zod";

type EvidenceItem = z.infer<typeof careerEvidenceItemSchema>;
type EvidenceRow = typeof careerEvidence.$inferSelect;
type NewEvidenceRow = typeof careerEvidence.$inferInsert;
type SourceType = NewEvidenceRow["sourceType"];

/**
 * The table keeps a coarse source type; the in-memory record has finer types
 * and a title the table has no column for. The coarse type goes in
 * `source_type`, and the exact type, title and counts travel in
 * `extracted_data`, so nothing is lost and no migration is needed.
 */
const SOURCE_TYPE_BY_TYPE = {
  resume_pdf: "pdf",
  resume_docx: "docx",
  resume_text: "manual",
  json_resume: "json_resume",
  portfolio_url: "manual",
  certificate: "manual",
  manual_entry: "manual",
  conversational_update: "conversational",
} as const satisfies Record<EvidenceItem["type"], SourceType>;

const TYPE_BY_SOURCE_TYPE = {
  pdf: "resume_pdf",
  docx: "resume_docx",
  json_resume: "json_resume",
  manual: "manual_entry",
  conversational: "conversational_update",
} as const satisfies Record<SourceType, EvidenceItem["type"]>;

const asCount = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : 0;

/** A table row for an evidence record. The raw text is never stored. */
export const evidenceToRow = (item: EvidenceItem): NewEvidenceRow => {
  const importedAt = new Date(item.importedAt);

  return {
    id: item.id,
    userId: item.userId,
    sourceType: SOURCE_TYPE_BY_TYPE[item.type],
    fileName: item.fileName,
    contentHash: item.contentHash,
    extractedData: {
      type: item.type,
      title: item.title,
      extractedFactCount: item.extractedFactCount,
      conflictCount: item.conflictCount,
    },
    createdAt: Number.isNaN(importedAt.getTime()) ? new Date() : importedAt,
  };
};

/** The in-memory evidence record for a table row. */
export const evidenceFromRow = (row: EvidenceRow): EvidenceItem => {
  const data = row.extractedData ?? {};
  const exactType = careerEvidenceItemSchema.shape.type.safeParse(data.type);

  return {
    id: row.id,
    userId: row.userId,
    type: exactType.success
      ? exactType.data
      : (TYPE_BY_SOURCE_TYPE[row.sourceType] ?? "manual_entry"),
    title:
      typeof data.title === "string" && data.title.length > 0
        ? data.title
        : (row.fileName ?? "Imported document"),
    fileName: row.fileName,
    contentHash: row.contentHash,
    extractedFactCount: asCount(data.extractedFactCount),
    conflictCount: asCount(data.conflictCount),
    importedAt: row.createdAt.toISOString(),
  };
};
