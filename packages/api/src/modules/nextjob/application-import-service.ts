import {
  APPLICATION_IMPORT_MAX_ROWS,
  isValidTimeZone,
} from "../../schema/nextjob";
import {
  computeSha256,
  createId,
  getUserStore,
  upsertGlobalJobListings,
} from "./store";

import type {
  applicationImportCommitPayloadSchema,
  applicationImportIssueSchema,
  applicationImportPreviewRowSchema,
  applicationImportPreviewSchema,
  applicationImportResultSchema,
  applicationInternalStateSchema,
  applicationUiStatusSchema,
} from "../../schema/nextjob";
import type { ApplicationItem, RawJobListing } from "./store";
import type * as z from "zod";

type ImportIssue = z.infer<typeof applicationImportIssueSchema>;
type ImportField = ImportIssue["field"];
type PreviewRow = z.infer<typeof applicationImportPreviewRowSchema>;
type ImportPreview = z.infer<typeof applicationImportPreviewSchema>;
type ImportResult = z.infer<typeof applicationImportResultSchema>;
type ImportCommitPayload = z.infer<typeof applicationImportCommitPayloadSchema>;
type ApplicationUiStatus = z.infer<typeof applicationUiStatusSchema>;
type ApplicationInternalState = z.infer<typeof applicationInternalStateSchema>;
type ColumnField = Exclude<ImportField, "file">;

/** Stages a spreadsheet may record. Never "Confirmed": only an employer's
 * evidence confirms a submission. */
type ImportStage = Extract<
  ApplicationUiStatus,
  | "Saved"
  | "Submission Uncertain"
  | "Interview"
  | "Offer"
  | "Rejected"
  | "Withdrawn"
>;

const STAGE_STATE: Record<ImportStage, ApplicationInternalState> = {
  Saved: "SAVED",
  "Submission Uncertain": "SUBMITTED_UNVERIFIED",
  Interview: "INTERVIEW",
  Offer: "OFFER",
  Rejected: "REJECTED",
  Withdrawn: "WITHDRAWN",
};

const STAGE_ALIASES: readonly (readonly [ImportStage, readonly string[]])[] = [
  ["Saved", ["saved", "wishlist", "interested", "محفوظ", "محفوظة", "guardado"]],
  [
    "Submission Uncertain",
    [
      "applied",
      "submitted",
      "تم التقديم",
      "تقدمت",
      "مقدم",
      "مقدمة",
      "aplicado",
      "postulado",
      "enviado",
    ],
  ],
  ["Interview", ["interview", "interviewing", "مقابلة", "entrevista"]],
  ["Offer", ["offer", "عرض", "oferta"]],
  ["Rejected", ["rejected", "declined", "مرفوض", "رفض", "rechazado"]],
  ["Withdrawn", ["withdrawn", "منسحب", "انسحاب", "retirado"]],
];

const COLUMN_ALIASES: readonly (readonly [ColumnField, readonly string[]])[] = [
  [
    "role",
    [
      "role",
      "title",
      "job title",
      "position",
      "المسمى الوظيفي",
      "المسمى",
      "الوظيفة",
      "puesto",
      "cargo",
    ],
  ],
  [
    "company",
    ["company", "employer", "organization", "الشركة", "جهة العمل", "empresa"],
  ],
  ["stage", ["stage", "status", "المرحلة", "الحالة", "etapa", "estado"]],
  [
    "appliedDate",
    [
      "applied",
      "applied date",
      "applied on",
      "date applied",
      "تاريخ التقديم",
      "fecha de solicitud",
      "fecha de postulación",
    ],
  ],
  [
    "interviewDate",
    ["interview date", "تاريخ المقابلة", "fecha de entrevista"],
  ],
  [
    "followUpDate",
    [
      "follow up",
      "follow-up",
      "follow up date",
      "follow-up date",
      "next action",
      "due",
      "due date",
      "تاريخ المتابعة",
      "المتابعة",
      "seguimiento",
      "fecha de seguimiento",
    ],
  ],
  [
    "timeZone",
    ["time zone", "timezone", "tz", "المنطقة الزمنية", "zona horaria"],
  ],
  ["sourceUrl", ["url", "source url", "link", "job url", "الرابط", "enlace"]],
];

const REQUIRED_COLUMNS: readonly ColumnField[] = ["role", "company", "stage"];
const MAX_TEXT_LENGTH = 300;
const MAX_URL_LENGTH = 2048;
const DAY_MS = 86_400_000;

const IMPORTED_HISTORY_EVENT_PREFIX = "evt-imp-";

/**
 * The event an import records. Its stage is self-reported and it is dated
 * at import time: it is neither an employer reply nor a submission made
 * then, so reply metrics and "applied today" skip it.
 */
export const isImportedHistoryEvent = (event: { id: string }): boolean =>
  event.id.startsWith(IMPORTED_HISTORY_EVENT_PREFIX);

/** What an imported "applied" row says instead of employer evidence. */
export const SELF_REPORTED_REASON =
  "Self-reported in a spreadsheet import. No employer confirmation was captured.";

const INVALID_CODES = new Set<ImportIssue["code"]>([
  "required",
  "unknownStage",
  "invalidDate",
  "futureDate",
  "invalidTimeZone",
  "invalidUrl",
  "tooLong",
]);

/**
 * RFC 4180 CSV: quoted fields may hold commas, quotes ("") and newlines.
 * A leading byte-order mark is dropped; CRLF and LF both end a record.
 */
export const parseCsv = (text: string): string[][] => {
  const input = text.replace(/^﻿/, "");
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (inQuotes) {
      if (char === '"' && input[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
    } else if (char === '"' && field.length === 0) {
      inQuotes = true;
    } else if (char === ",") {
      record.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i += 1;
      record.push(field);
      records.push(record);
      record = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field.length > 0 || record.length > 0) {
    record.push(field);
    records.push(record);
  }
  return records;
};

/** NFKC, lower case, Arabic-Indic and Persian digits as ASCII, one space. */
const normalizeText = (value: string): string =>
  value
    .normalize("NFKC")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .toLowerCase()
    .replace(/[\s_]+/g, " ")
    .trim();

const headerKey = (value: string): string =>
  normalizeText(value).replace(/[^\p{L}\p{N}]/gu, "");

const COLUMN_BY_HEADER = new Map<string, ColumnField>(
  COLUMN_ALIASES.flatMap(([field, aliases]) =>
    aliases.map((alias) => [headerKey(alias), field] as const),
  ),
);

const STAGE_BY_ALIAS = new Map<string, ImportStage>(
  STAGE_ALIASES.flatMap(([stage, aliases]) =>
    aliases.map((alias) => [normalizeText(alias), stage] as const),
  ),
);

const isImportStage = (
  stage: ApplicationUiStatus | null,
): stage is ImportStage => stage !== null && Object.hasOwn(STAGE_STATE, stage);

/** Identity of a role at a company, for duplicate checks. */
const importKey = (company: string, role: string): string =>
  `${normalizeText(company)}\u0000${normalizeText(role)}`;

type ParsedDate =
  | { kind: "empty" }
  | { kind: "ok"; date: string }
  | { kind: "ambiguous" }
  | { kind: "invalid" };

const calendarDate = (y: number, m: number, d: number): ParsedDate => {
  const ms = Date.UTC(y, m - 1, d);
  const check = new Date(ms);
  if (
    y < 1970 ||
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    return { kind: "invalid" };
  }
  return { kind: "ok", date: check.toISOString().slice(0, 10) };
};

/**
 * A date as written in a spreadsheet: `YYYY-MM-DD` (a trailing time is
 * ignored) or day and month in either order with a 4-digit year. When
 * both day and month could be either, the row is ambiguous: the candidate
 * says which, nothing is guessed.
 */
export const parseImportDate = (raw: string): ParsedDate => {
  const value = normalizeText(raw);
  if (value.length === 0) return { kind: "empty" };
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[t ][\d:.]+z?)?$/.exec(
    value,
  );
  if (iso) return calendarDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const local = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(value);
  if (!local) return { kind: "invalid" };
  const first = Number(local[1]);
  const second = Number(local[2]);
  const year = Number(local[3]);
  if (first === second) return calendarDate(year, first, second);
  if (first > 12 && second <= 12) return calendarDate(year, second, first);
  if (second > 12 && first <= 12) return calendarDate(year, first, second);
  if (first <= 12 && second <= 12) return { kind: "ambiguous" };
  return { kind: "invalid" };
};

const timeZoneOffsetMs = (ms: number, timeZone: string): number => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(ms));
  const part = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    part("year"),
    part("month") - 1,
    part("day"),
    part("hour"),
    part("minute"),
    part("second"),
  );
  return asUtc - Math.floor(ms / 1000) * 1000;
};

/** `hour`:00 on `date` in `timeZone`, as a UTC ISO timestamp. */
export const zonedDateTimeIso = (
  date: string,
  timeZone: string,
  hour: number,
): string => {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  const wall = Date.UTC(y, m - 1, d, hour);
  const offset = timeZoneOffsetMs(wall, timeZone);
  let utc = wall - offset;
  const corrected = timeZoneOffsetMs(utc, timeZone);
  if (corrected !== offset) utc = wall - corrected;
  return new Date(utc).toISOString();
};

const isHttpUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
};

interface RowDraft {
  row: PreviewRow;
  key: string;
}

const buildRow = (
  rowNumber: number,
  cells: Partial<Record<ColumnField, string>>,
): RowDraft => {
  const issues: ImportIssue[] = [];
  const text = (field: ColumnField): string =>
    (cells[field] ?? "").normalize("NFC").replace(/\s+/g, " ").trim();

  const role = text("role");
  const company = text("company");
  for (const [field, value] of [
    ["role", role],
    ["company", company],
  ] as const) {
    if (value.length === 0) issues.push({ field, code: "required" });
    else if (value.length > MAX_TEXT_LENGTH)
      issues.push({ field, code: "tooLong" });
  }

  const stageRaw = normalizeText(cells.stage ?? "");
  const stage = STAGE_BY_ALIAS.get(stageRaw) ?? null;
  if (stageRaw.length === 0) issues.push({ field: "stage", code: "required" });
  else if (!stage) issues.push({ field: "stage", code: "unknownStage" });

  const timeZoneRaw = text("timeZone");
  const timeZone = timeZoneRaw.length > 0 ? timeZoneRaw : null;
  if (timeZone && (timeZone.length > 100 || !isValidTimeZone(timeZone))) {
    issues.push({ field: "timeZone", code: "invalidTimeZone" });
  }

  const tomorrow = new Date(Date.now() + DAY_MS).toISOString().slice(0, 10);
  const dateOf = (
    field: "appliedDate" | "interviewDate" | "followUpDate",
  ): string | null => {
    const parsed = parseImportDate(cells[field] ?? "");
    if (parsed.kind === "ambiguous") {
      issues.push({ field, code: "ambiguousDate" });
    } else if (parsed.kind === "invalid") {
      issues.push({ field, code: "invalidDate" });
    } else if (parsed.kind === "ok") {
      if (field === "appliedDate" && parsed.date > tomorrow) {
        issues.push({ field, code: "futureDate" });
      }
      return parsed.date;
    }
    return null;
  };
  const appliedDate = dateOf("appliedDate");
  const interviewDate = dateOf("interviewDate");
  const followUpDate = dateOf("followUpDate");

  const urlRaw = text("sourceUrl");
  const sourceUrl = urlRaw.length > 0 ? urlRaw : null;
  if (
    sourceUrl &&
    (sourceUrl.length > MAX_URL_LENGTH || !isHttpUrl(sourceUrl))
  ) {
    issues.push({ field: "sourceUrl", code: "invalidUrl" });
  }

  const status: PreviewRow["status"] = issues.some((issue) =>
    INVALID_CODES.has(issue.code),
  )
    ? "invalid"
    : issues.length > 0
      ? "ambiguous"
      : "valid";

  return {
    key: importKey(company, role),
    row: {
      rowNumber,
      status,
      role,
      company,
      stage,
      appliedDate,
      interviewDate,
      followUpDate,
      timeZone,
      sourceUrl,
      issues,
    },
  };
};

const existingKeys = (userId: string): Set<string> =>
  new Set(
    getUserStore(userId).applications.map((app) =>
      importKey(app.company, app.roleTitle),
    ),
  );

/**
 * Reads a spreadsheet of past applications without changing anything.
 * Rows are numbered as in the file (the header is row 1). Each row is
 * valid, ambiguous (a date needs the candidate's reading), a duplicate
 * (earlier in the file or already in the workspace) or invalid.
 */
export const previewApplicationImport = (
  userId: string,
  csv: string,
): ImportPreview => {
  const records = parseCsv(csv);
  const [header = [], ...body] = records;
  const columns = header.map((cell) => COLUMN_BY_HEADER.get(headerKey(cell)));
  const missing = REQUIRED_COLUMNS.filter((field) => !columns.includes(field));
  if (missing.length > 0) {
    return {
      rows: [],
      fileIssues: missing.map((field) => ({ field, code: "missingColumn" })),
    };
  }

  const dataRows = body
    .map((cells, index) => ({ cells, rowNumber: index + 2 }))
    .filter(({ cells }) => cells.some((cell) => cell.trim().length > 0));
  if (dataRows.length > APPLICATION_IMPORT_MAX_ROWS) {
    return { rows: [], fileIssues: [{ field: "file", code: "tooManyRows" }] };
  }

  const seen = existingKeys(userId);
  const inFile = new Set<string>();
  const rows = dataRows.map(({ cells, rowNumber }) => {
    const mapped: Partial<Record<ColumnField, string>> = {};
    columns.forEach((field, index) => {
      if (field && mapped[field] === undefined) mapped[field] = cells[index];
    });
    const { row, key } = buildRow(rowNumber, mapped);
    if (row.status === "invalid") return row;
    if (seen.has(key)) {
      row.issues.push({ field: "role", code: "alreadyImported" });
      return { ...row, status: "duplicate" as const };
    }
    if (inFile.has(key)) {
      row.issues.push({ field: "role", code: "duplicateInFile" });
      return { ...row, status: "duplicate" as const };
    }
    inFile.add(key);
    return row;
  });
  return { rows, fileIssues: [] };
};

const toApplication = (
  userId: string,
  row: PreviewRow,
  stage: ImportStage,
  importId: string,
  now: string,
): { application: ApplicationItem; listing: RawJobListing } => {
  const digest = computeSha256(
    `${userId}\n${importKey(row.company, row.role)}`,
  ).slice(0, 32);
  const jobId = `job-imp-${digest}`;
  const applicationId = `app-imp-${digest}`;
  const zone = row.timeZone ?? "UTC";
  const internalState = STAGE_STATE[stage];

  const listing: RawJobListing = {
    id: jobId,
    // Never the source URL: the same posting the candidate captured stays
    // its own listing.
    externalId: `import:${digest}`,
    sourceName: "spreadsheet-import",
    sourceUrl: row.sourceUrl ?? "",
    title: row.role,
    company: row.company,
    location: "",
    workMode: "any",
    employmentType: "unknown",
    seniorityLevel: null,
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: null,
    description: "",
    requiredSkills: [],
    preferredSkills: [],
    requiredExperienceYears: null,
    requiredEducation: null,
    sponsorshipAvailable: null,
    allowedCountries: [],
    // History, not a live opening: kept out of job discovery.
    status: "unlisted",
    postedAt: null,
    capturedByUserId: userId,
  };

  const application: ApplicationItem = {
    id: applicationId,
    userId,
    jobId,
    tailoredDocumentId: null,
    company: row.company,
    roleTitle: row.role,
    sourceUrl: row.sourceUrl ?? "",
    uiStatus: stage,
    internalState,
    approvedPayloadHash: null,
    approvedAt: null,
    approvedByUserId: null,
    submittedAt:
      stage !== "Saved" && row.appliedDate
        ? zonedDateTimeIso(row.appliedDate, zone, 12)
        : null,
    uncertaintyReason:
      stage === "Submission Uncertain" ? SELF_REPORTED_REASON : null,
    // A personal reminder below, never an automatic follow-up draft.
    followUpDueAt: null,
    interviewScheduledAt: row.interviewDate
      ? zonedDateTimeIso(row.interviewDate, zone, 9)
      : null,
    offerDetails: null,
    notes: null,
    receipt: null,
    events: [
      {
        // Deterministic: a raced repeat import upserts this same event.
        id: `${IMPORTED_HISTORY_EVENT_PREFIX}${digest}`,
        applicationId,
        fromState: null,
        toState: internalState,
        actor: userId,
        reason: `Imported from a spreadsheet (row ${row.rowNumber}). Self-reported history; not confirmed by the employer.`,
        createdAt: now,
      },
    ],
    ...(row.followUpDate && {
      replyTracking: {
        entries: [],
        personalReminder: {
          at: zonedDateTimeIso(row.followUpDate, zone, 9),
          timeZone: zone,
        },
        association: null,
        pilotOptIn: false,
      },
    }),
    importProvenance: {
      source: "spreadsheet",
      importId,
      rowNumber: row.rowNumber,
      importedAt: now,
      selfReported: true,
      retrospective: true,
      originalDates: {
        applied: row.appliedDate,
        interview: row.interviewDate,
        followUp: row.followUpDate,
      },
      timeZone: row.timeZone,
    },
    updatedAt: now,
  };
  return { application, listing };
};

/**
 * Adds the selected rows of a previewed spreadsheet to the candidate's
 * workspace. The file is read again here, so only rows that are still
 * valid are added; rows already in the workspace are skipped, which makes
 * a repeat (or retried) import add nothing twice.
 */
export const commitApplicationImport = (
  userId: string,
  payload: ImportCommitPayload,
): ImportResult => {
  const preview = previewApplicationImport(userId, payload.csv);
  const byNumber = new Map(preview.rows.map((row) => [row.rowNumber, row]));
  const importId = createId("imp");
  const now = new Date().toISOString();
  const skipped: ImportResult["skipped"] = [];
  const created: { application: ApplicationItem; listing: RawJobListing }[] =
    [];

  for (const rowNumber of [...new Set(payload.rowNumbers)].sort(
    (a, b) => a - b,
  )) {
    const row = byNumber.get(rowNumber);
    if (!row) {
      skipped.push({ rowNumber, status: "missing" });
    } else if (row.status !== "valid" || !isImportStage(row.stage)) {
      skipped.push({
        rowNumber,
        status: row.status === "valid" ? "invalid" : row.status,
      });
    } else {
      created.push(toApplication(userId, row, row.stage, importId, now));
    }
  }

  if (created.length > 0) {
    upsertGlobalJobListings(created.map(({ listing }) => listing));
    getUserStore(userId).applications.unshift(
      ...created.map(({ application }) => application),
    );
  }

  return {
    importId,
    importedCount: created.length,
    skipped,
    applicationIds: created.map(({ application }) => application.id),
  };
};
