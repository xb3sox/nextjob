import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";

import { generateId } from "@workspace/shared/utils";

import {
  createInsertSchema,
  createSelectSchema,
  createUpdateSchema,
} from "../lib/zod";
import { user } from "./auth";

import type * as z from "zod";

export const careerClaimTypes = [
  "experience",
  "education",
  "skill",
  "project",
  "certification",
  "achievement",
  "language",
  "summary",
] as const;

export type CareerClaimType = (typeof careerClaimTypes)[number];

export const verificationStatuses = [
  "unverified",
  "verified",
  "rejected",
  "pending_review",
] as const;

export type ClaimVerificationStatus = (typeof verificationStatuses)[number];

export const careerProfile = pgTable(
  "career_profile",
  {
    id: text().primaryKey().$defaultFn(generateId),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "cascade" }),
    headline: text(),
    summary: text(),
    locationCountry: text("location_country"),
    locationCity: text("location_city"),
    locationState: text("location_state"),
    willingToRelocate: boolean("willing_to_relocate").notNull().default(false),
    pendingEmployerReplies: jsonb("pending_employer_replies")
      .$type<unknown[]>()
      .notNull()
      .default([]),
    workAuthorizations: jsonb("work_authorizations")
      .$type<string[]>()
      .notNull()
      .default([]),
    needsSponsorship: boolean("needs_sponsorship").notNull().default(false),
    securityClearance: text("security_clearance"),
    // Contact details the extension fills into application forms. Nullable:
    // a candidate shares only what they choose.
    phone: text(),
    linkedinUrl: text("linkedin_url"),
    githubUrl: text("github_url"),
    portfolioUrl: text("portfolio_url"),
    automationMode: text("automation_mode")
      .$type<"assist" | "approve_and_apply" | "bounded_autopilot">()
      .notNull()
      .default("assist"),
    version: integer().notNull().default(1),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("career_profile_userId_idx").on(t.userId)],
);

export const careerEvidence = pgTable(
  "career_evidence",
  {
    id: text().primaryKey().$defaultFn(generateId),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    sourceType: text("source_type")
      .$type<"pdf" | "docx" | "json_resume" | "manual" | "conversational">()
      .notNull(),
    fileName: text("file_name"),
    mimeType: text("mime_type"),
    contentHash: text("content_hash").notNull(),
    rawText: text("raw_text"),
    extractedData: jsonb("extracted_data").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("career_evidence_userId_idx").on(t.userId)],
);

export const careerClaim = pgTable(
  "career_claim",
  {
    id: text().primaryKey().$defaultFn(generateId),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: text().$type<CareerClaimType>().notNull(),
    title: text().notNull(),
    description: text(),
    content: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    evidenceId: text("evidence_id").references(() => careerEvidence.id, {
      onDelete: "set null",
    }),
    evidenceSource: text("evidence_source"),
    confidence: real().notNull().default(0.85),
    verificationStatus: text("verification_status")
      .$type<ClaimVerificationStatus>()
      .notNull()
      .default("unverified"),
    verificationNotes: text("verification_notes"),
    verifiedAt: timestamp("verified_at"),
    previousVersionId: text("previous_version_id"),
    version: integer().notNull().default(1),
    archived: boolean().notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("career_claim_userId_idx").on(t.userId),
    index("career_claim_type_idx").on(t.type),
    index("career_claim_status_idx").on(t.verificationStatus),
    index("career_claim_evidenceId_idx").on(t.evidenceId),
  ],
);

export const careerRevision = pgTable(
  "career_revision",
  {
    id: text().primaryKey().$defaultFn(generateId),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    claimId: text("claim_id").notNull(),
    version: integer().notNull(),
    action: text()
      .$type<
        | "imported"
        | "created"
        | "updated"
        | "verified"
        | "rejected"
        | "archived"
        | "conversational_approved"
      >()
      .notNull(),
    previousSnapshot:
      jsonb("previous_snapshot").$type<Record<string, unknown>>(),
    newSnapshot: jsonb("new_snapshot")
      .$type<Record<string, unknown>>()
      .notNull(),
    actor: text().notNull().default("user"),
    reason: text(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("career_revision_userId_idx").on(t.userId),
    index("career_revision_claimId_idx").on(t.claimId),
  ],
);

export const careerPreference = pgTable(
  "career_preference",
  {
    id: text().primaryKey().$defaultFn(generateId),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "cascade" }),
    targetRoles: jsonb("target_roles").$type<string[]>().notNull().default([]),
    locations: jsonb("locations").$type<string[]>().notNull().default([]),
    workMode: text("work_mode")
      .$type<"remote" | "hybrid" | "on-site" | "any">()
      .notNull()
      .default("any"),
    salaryMin: integer("salary_min"),
    salaryMax: integer("salary_max"),
    salaryCurrency: text("salary_currency").notNull().default("USD"),
    seniorityLevels: jsonb("seniority_levels")
      .$type<string[]>()
      .notNull()
      .default([]),
    employmentTypes: jsonb("employment_types")
      .$type<string[]>()
      .notNull()
      .default(["full-time"]),
    excludedCompanies: jsonb("excluded_companies")
      .$type<string[]>()
      .notNull()
      .default([]),
    excludedKeywords: jsonb("excluded_keywords")
      .$type<string[]>()
      .notNull()
      .default([]),
    mustHaveSkills: jsonb("must_have_skills")
      .$type<string[]>()
      .notNull()
      .default([]),
    // Every selected work mode. `work_mode` keeps the first one for older
    // readers; an empty array means "use work_mode" (rows written before
    // this column existed).
    workModes: jsonb("work_modes")
      .$type<("remote" | "hybrid" | "on-site" | "any")[]>()
      .notNull()
      .default([]),
    requireApprovalBeforeSubmit: boolean("require_approval_before_submit")
      .notNull()
      .default(true),
    requireApprovalForProfileChanges: boolean(
      "require_approval_for_profile_changes",
    )
      .notNull()
      .default(true),
    autopilotMode: text("autopilot_mode")
      .$type<"review_first" | "auto_apply">()
      .notNull()
      .default("review_first"),
    autoApplyMinMatchScore: integer("auto_apply_min_match_score")
      .notNull()
      .default(85),
    dailyApplicationCap: integer("daily_application_cap").notNull().default(15),
    autoApplyKeywords: jsonb("auto_apply_keywords")
      .$type<string[]>()
      .notNull()
      .default([]),
    /** Extension automation pause; never rewrites the daily cap. */
    automationPaused: boolean("automation_paused").notNull().default(false),
    version: integer().notNull().default(1),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("career_preference_userId_idx").on(t.userId)],
);

export const jobSource = pgTable("job_source", {
  id: text().primaryKey().$defaultFn(generateId),
  name: text().notNull(),
  adapterType: text("adapter_type")
    .$type<"remotive" | "greenhouse" | "lever" | "ashby" | "curated">()
    .notNull(),
  baseUrl: text("base_url").notNull(),
  enabled: boolean().notNull().default(true),
  lastSyncedAt: timestamp("last_synced_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// One durable refresh per authorized board per UTC day. A lease permits recovery
// after worker termination without overlapping a newer worker's writes.
export const jobBoardRefresh = pgTable("job_board_refresh", {
  id: text().primaryKey(),
  boardKey: text("board_key").notNull(),
  day: text().notNull(),
  leaseUntil: timestamp("lease_until"),
  completedAt: timestamp("completed_at"),
});

export const jobListing = pgTable(
  "job_listing",
  {
    id: text().primaryKey().$defaultFn(generateId),
    sourceId: text("source_id").references(() => jobSource.id, {
      onDelete: "set null",
    }),
    sourceName: text("source_name").notNull(),
    externalId: text("external_id"),
    fingerprint: text().notNull(),
    canonicalJobId: text("canonical_job_id"),
    title: text().notNull(),
    companyName: text("company_name").notNull(),
    locationCountry: text("location_country").notNull().default("Remote"),
    locationCity: text("location_city"),
    locationState: text("location_state"),
    remote: boolean().notNull().default(false),
    workMode: text("work_mode")
      .$type<"remote" | "hybrid" | "on-site" | "any">()
      .notNull()
      .default("remote"),
    seniorityLevel: text("seniority_level"),
    employmentType: text("employment_type").notNull().default("full-time"),
    roleFamily: text("role_family"),
    salaryMin: integer("salary_min"),
    salaryMax: integer("salary_max"),
    salaryCurrency: text("salary_currency"),
    description: text().notNull(),
    requiredSkills: jsonb("required_skills")
      .$type<string[]>()
      .notNull()
      .default([]),
    preferredSkills: jsonb("preferred_skills")
      .$type<string[]>()
      .notNull()
      .default([]),
    minimumYearsExperience: integer("minimum_years_experience"),
    minimumDegree: text("minimum_degree"),
    visaSponsorship: boolean("visa_sponsorship"),
    allowedCountries: jsonb("allowed_countries").$type<string[]>(),
    feedBoard: text("feed_board"),
    lastVerifiedAt: timestamp("last_verified_at"),
    postingFlags:
      jsonb("posting_flags").$type<
        { kind: string; excerpt: string; severity: "info" | "warning" }[]
      >(),
    sourceUrl: text("source_url").notNull(),
    status: text()
      .$type<"active" | "expired" | "unlisted" | "unknown">()
      .notNull()
      .default("active"),
    freshnessScore: real("freshness_score").notNull().default(1.0),
    postedAt: timestamp("posted_at"),
    expiresAt: timestamp("expires_at"),
    // Set for a listing a user captured from a job page: private to that
    // user. Null for public catalog listings.
    capturedByUserId: text("captured_by_user_id").references(() => user.id, {
      onDelete: "cascade",
    }),
    // Lower-cased "title company location requiredSkills", written by the API
    // (`computeJobSearchKey`) so SQL and the in-memory filter match the same
    // text. Null until written; such rows are always SQL search candidates.
    searchKey: text("search_key"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("job_listing_fingerprint_idx").on(t.fingerprint),
    index("job_listing_status_idx").on(t.status),
    index("job_listing_status_posted_at_idx").on(t.status, t.postedAt),
    index("job_listing_search_key_trgm_idx").using(
      "gin",
      t.searchKey.op("gin_trgm_ops"),
    ),
    index("job_listing_captured_by_user_id_idx").on(t.capturedByUserId),
    index("job_listing_sourceId_idx").on(t.sourceId),
  ],
);

export const savedJob = pgTable(
  "saved_job",
  {
    id: text().primaryKey().$defaultFn(generateId),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    jobId: text("job_id")
      .notNull()
      .references(() => jobListing.id, { onDelete: "cascade" }),
    notes: text(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("saved_job_user_job_unique").on(t.userId, t.jobId),
    index("saved_job_userId_idx").on(t.userId),
    index("saved_job_jobId_idx").on(t.jobId),
  ],
);

export const matchEvaluation = pgTable(
  "match_evaluation",
  {
    id: text().primaryKey().$defaultFn(generateId),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    jobId: text("job_id")
      .notNull()
      .references(() => jobListing.id, { onDelete: "cascade" }),
    eligibilityStatus: text("eligibility_status")
      .$type<"eligible" | "ineligible" | "unknown">()
      .notNull(),
    eligibilityChecks: jsonb("eligibility_checks")
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default([]),
    matchScore: integer("match_score").notNull(),
    matchStatus: text("match_status")
      .$type<"excellent" | "good" | "weak" | "none">()
      .notNull(),
    confidence: real().notNull(),
    matchedClaimIds: jsonb("matched_claim_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    strengths: jsonb().$type<string[]>().notNull().default([]),
    missingRequired: jsonb("missing_required")
      .$type<string[]>()
      .notNull()
      .default([]),
    missingPreferred: jsonb("missing_preferred")
      .$type<string[]>()
      .notNull()
      .default([]),
    explanation: text().notNull(),
    profileVersion: integer("profile_version").notNull().default(1),
    evaluatedAt: timestamp("evaluated_at").notNull().defaultNow(),
  },
  (t) => [
    unique("match_evaluation_user_job_unique").on(t.userId, t.jobId),
    index("match_evaluation_userId_idx").on(t.userId),
    index("match_evaluation_jobId_idx").on(t.jobId),
  ],
);

export const tailoredDocument = pgTable(
  "tailored_document",
  {
    id: text().primaryKey().$defaultFn(generateId),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    jobId: text("job_id").references(() => jobListing.id, {
      onDelete: "set null",
    }),
    kind: text().$type<"cv" | "resume" | "cover_letter">().notNull(),
    title: text().notNull(),
    locale: text().notNull().default("en"),
    content: text().notNull(),
    sections: jsonb()
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default([]),
    evidenceTraceability: jsonb("evidence_traceability")
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default([]),
    sourceSnapshotHash: text("source_snapshot_hash").notNull(),
    version: integer().notNull().default(1),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("tailored_document_userId_idx").on(t.userId),
    index("tailored_document_jobId_idx").on(t.jobId),
  ],
);

export const applicationTrackerStatuses = [
  "Saved",
  "Preparing",
  "Needs Approval",
  "Ready",
  "Submitting",
  "Submission Uncertain",
  "Confirmed",
  "Interview",
  "Offer",
  "Rejected",
  "Withdrawn",
  "Failed",
] as const;

export type ApplicationTrackerStatus =
  (typeof applicationTrackerStatuses)[number];

export const jobApplication = pgTable(
  "job_application",
  {
    id: text().primaryKey().$defaultFn(generateId),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    jobId: text("job_id")
      .notNull()
      .references(() => jobListing.id, { onDelete: "cascade" }),
    documentId: text("document_id").references(() => tailoredDocument.id, {
      onDelete: "set null",
    }),
    status: text().$type<ApplicationTrackerStatus>().notNull().default("Saved"),
    machineState: text("machine_state").notNull().default("DISCOVERED"),
    submissionMode: text("submission_mode")
      .$type<"manual" | "assisted" | "automated">()
      .notNull()
      .default("manual"),
    sourceSnapshot: jsonb("source_snapshot")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    // Webhook match words for the company and role title (`toMatchTokens`
    // in the API). Null until a sync or the backfill writes them; such rows
    // take the bounded legacy lookup path.
    replyTracking: jsonb("reply_tracking").$type<Record<string, unknown>>(),
    companyTokens: text("company_tokens").array(),
    roleTitleTokens: text("role_title_tokens").array(),
    answers: jsonb().$type<Record<string, string>>().notNull().default({}),
    notes: text(),
    submittedAt: timestamp("submitted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique("job_application_user_job_unique").on(t.userId, t.jobId),
    index("job_application_userId_idx").on(t.userId),
    index("job_application_status_idx").on(t.status),
    index("job_application_userId_status_idx").on(t.userId, t.status),
    index("job_application_userId_updatedAt_idx").on(t.userId, t.updatedAt),
    index("job_application_jobId_idx").on(t.jobId),
    index("job_application_verified_greenhouse_idx")
      .on(
        sql`(${t.replyTracking}->'association'->>'verifiedOrganizationId')`,
        sql`(${t.replyTracking}->'association'->>'externalId')`,
      )
      .where(
        sql`${t.replyTracking}->'association'->>'provider' = 'greenhouse'`,
      ),
    index("job_application_company_tokens_idx").using("gin", t.companyTokens),
    index("job_application_role_title_tokens_idx").using(
      "gin",
      t.roleTitleTokens,
    ),
    index("job_application_documentId_idx").on(t.documentId),
  ],
);

export const applicationEvent = pgTable(
  "application_event",
  {
    id: text().primaryKey().$defaultFn(generateId),
    applicationId: text("application_id")
      .notNull()
      .references(() => jobApplication.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    fromStatus: text("from_status").notNull(),
    toStatus: text("to_status").notNull(),
    actor: text().notNull().default("user"),
    reason: text(),
    metadata: jsonb().$type<Record<string, unknown>>(),
    /** Position in the application's timeline, oldest event first (0). */
    sequence: integer().notNull().default(0),
    /**
     * Stable identity of an externally triggered event (for example an ATS
     * webhook delivery), so a replay cannot append the same event twice.
     */
    idempotencyKey: text("idempotency_key"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("application_event_applicationId_idx").on(t.applicationId),
    index("application_event_userId_idx").on(t.userId),
    unique("application_event_idempotency_unique").on(
      t.applicationId,
      t.idempotencyKey,
    ),
  ],
);

export const submissionReceiptTable = pgTable(
  "submission_receipt",
  {
    id: text().primaryKey().$defaultFn(generateId),
    receiptId: text("receipt_id").notNull().unique(),
    applicationId: text("application_id")
      .notNull()
      .references(() => jobApplication.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    jobVersion: text("job_version").notNull(),
    fieldHashes: jsonb("field_hashes")
      .$type<Record<string, string>>()
      .notNull(),
    answerHashes: jsonb("answer_hashes").$type<string[]>().notNull(),
    confirmationEvidenceId: text("confirmation_evidence_id"),
    verificationStatus: text("verification_status")
      .$type<"unverified" | "verified">()
      .notNull(),
    contentHash: text("content_hash").notNull(),
    // How content_hash was made: "sha256" (legacy, unkeyed) or
    // "hmac-sha256" with the signing key named by key_id.
    hashAlgorithm: text("hash_algorithm")
      .$type<"sha256" | "hmac-sha256">()
      .notNull()
      .default("sha256"),
    keyId: text("key_id"),
    // Receipt evidence kept verbatim (and signed, for keyed receipts).
    confirmationText: text("confirmation_text"),
    submittedUrl: text("submitted_url"),
    submittedAt: timestamp("submitted_at").notNull().defaultNow(),
  },
  (t) => [
    index("submission_receipt_applicationId_idx").on(t.applicationId),
    check(
      "submission_receipt_hash_algorithm_check",
      sql`${t.hashAlgorithm} in ('sha256', 'hmac-sha256')`,
    ),
    index("submission_receipt_userId_idx").on(t.userId),
  ],
);

export const reusableAnswer = pgTable(
  "reusable_answer",
  {
    id: text().primaryKey().$defaultFn(generateId),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    questionPattern: text("question_pattern").notNull(),
    category: text().notNull().default("general"),
    answer: text().notNull(),
    evidenceClaimIds: jsonb("evidence_claim_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    /** Only approved answers are offered outside the approval flow. */
    isApprovedForReuse: boolean("is_approved_for_reuse")
      .notNull()
      .default(false),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("reusable_answer_userId_idx").on(t.userId)],
);

export const approvalCheckpoint = pgTable(
  "approval_checkpoint",
  {
    id: text().primaryKey().$defaultFn(generateId),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    applicationId: text("application_id").references(() => jobApplication.id, {
      onDelete: "cascade",
    }),
    targetType: text("target_type")
      .$type<
        "application_submission" | "career_claim_update" | "high_risk_field"
      >()
      .notNull(),
    questionOrSummary: text("question_or_summary").notNull(),
    proposedPayload: jsonb("proposed_payload")
      .$type<Record<string, unknown>>()
      .notNull(),
    payloadHash: text("payload_hash").notNull(),
    decision: text()
      .$type<"pending" | "approved" | "edited" | "rejected">()
      .notNull()
      .default("pending"),
    decidedAt: timestamp("decided_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("approval_checkpoint_userId_idx").on(t.userId),
    index("approval_checkpoint_applicationId_idx").on(t.applicationId),
  ],
);

export const auditEvent = pgTable(
  "audit_event",
  {
    id: text().primaryKey().$defaultFn(generateId),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    action: text().notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    details: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("audit_event_userId_idx").on(t.userId)],
);

export const privacyConsent = pgTable("privacy_consent", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  dataProcessingConsent: boolean("data_processing_consent")
    .notNull()
    .default(true),
  aiAnalysisConsent: boolean("ai_analysis_consent").notNull().default(true),
  autoApplyConsent: boolean("auto_apply_consent").notNull().default(false),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const interviewStory = pgTable(
  "interview_story",
  {
    id: text().primaryKey().$defaultFn(generateId),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text().notNull(),
    situation: text().notNull(),
    task: text().notNull(),
    action: text().notNull(),
    result: text().notNull(),
    sourceClaimIds: jsonb("source_claim_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("interview_story_userId_idx").on(t.userId)],
);

export const interviewSession = pgTable(
  "interview_session",
  {
    id: text().primaryKey().$defaultFn(generateId),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    applicationId: text("application_id").references(() => jobApplication.id, {
      onDelete: "set null",
    }),
    jobTitle: text("job_title"),
    questions: jsonb().$type<string[]>().notNull().default([]),
    answers: jsonb()
      .$type<{ question: string; answer: string }[]>()
      .notNull()
      .default([]),
    rubricScores: jsonb()
      .$type<{
        starCompleteness: number;
        specificity: number;
        structure: number;
      }>()
      .notNull()
      .default({ starCompleteness: 0, specificity: 0, structure: 0 }),
    aiFeedback: text("ai_feedback"),
    completedAt: timestamp("completed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("interview_session_userId_idx").on(t.userId),
    index("interview_session_applicationId_idx").on(t.applicationId),
  ],
);

export const networkContact = pgTable(
  "network_contact",
  {
    id: text().primaryKey().$defaultFn(generateId),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text().notNull(),
    company: text(),
    role: text(),
    email: text(),
    relationship: text().notNull().default("connection"),
    notes: text(),
    linkedApplicationIds: jsonb("linked_application_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("network_contact_userId_idx").on(t.userId)],
);

export const referralRequest = pgTable(
  "referral_request",
  {
    id: text().primaryKey().$defaultFn(generateId),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    contactId: text("contact_id")
      .notNull()
      .references(() => networkContact.id, { onDelete: "cascade" }),
    applicationId: text("application_id").references(() => jobApplication.id, {
      onDelete: "set null",
    }),
    status: text()
      .$type<"draft" | "sent" | "replied" | "accepted" | "declined">()
      .notNull()
      .default("draft"),
    outreachDraft: text("outreach_draft"),
    jobTitle: text("job_title"),
    company: text(),
    sentAt: timestamp("sent_at"),
    respondedAt: timestamp("responded_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("referral_request_userId_idx").on(t.userId),
    index("referral_request_contactId_idx").on(t.contactId),
    index("referral_request_applicationId_idx").on(t.applicationId),
  ],
);

export const pushDevice = pgTable(
  "push_device",
  {
    id: text().primaryKey().$defaultFn(generateId),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    expoToken: text("expo_token").notNull().unique(),
    platform: text().notNull().default("mobile"),
    /**
     * Zone and language this phone last reported. The digest uses them for
     * this device when the candidate made no choice in settings.
     */
    timeZone: text("time_zone"),
    locale: text(),
    /**
     * When this phone last got a digest (or one whose delivery is unknown).
     * Written only by the digest run, one claim per phone, so phones in
     * different zones each get theirs outside their own quiet hours.
     */
    lastDigestSentAt: timestamp("last_digest_sent_at"),
    lastSeenAt: timestamp("last_seen_at").notNull().defaultNow(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("push_device_userId_idx").on(t.userId)],
);

export const notificationState = pgTable(
  "notification_state",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    digestEnabled: boolean("digest_enabled").notNull().default(true),
    pushEnabled: boolean("push_enabled").notNull().default(true),
    /** The digest by email, to the account's verified address. Opt-in. */
    emailEnabled: boolean("email_enabled").notNull().default(false),
    quietHoursStart: text("quiet_hours_start").notNull().default("22:00"),
    quietHoursEnd: text("quiet_hours_end").notNull().default("07:00"),
    /** Zone the candidate chose for quiet hours in settings; NULL if never. */
    timeZone: text("time_zone"),
    /** Notification language chosen in settings (en, ar, es); NULL if never. */
    locale: text(),
    lastDigestSentAt: timestamp("last_digest_sent_at"),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  // The digest run reads only the users who keep the digest on.
  (t) => [
    index("notification_state_digest_enabled_idx")
      .on(t.userId)
      .where(sql`${t.digestEnabled} = true`),
  ],
);

export const insertInterviewStorySchema = createInsertSchema(interviewStory);
export const selectInterviewStorySchema = createSelectSchema(interviewStory);
export const insertNetworkContactSchema = createInsertSchema(networkContact);
export const selectNetworkContactSchema = createSelectSchema(networkContact);
export const insertReferralRequestSchema = createInsertSchema(referralRequest);
export const selectReferralRequestSchema = createSelectSchema(referralRequest);

export const careerProfileRelations = relations(careerProfile, ({ one }) => ({
  user: one(user, {
    fields: [careerProfile.userId],
    references: [user.id],
  }),
}));

export const insertCareerClaimSchema = createInsertSchema(careerClaim);
export const selectCareerClaimSchema = createSelectSchema(careerClaim);
export const updateCareerClaimSchema = createUpdateSchema(careerClaim);

export const insertCareerPreferenceSchema =
  createInsertSchema(careerPreference);
export const selectCareerPreferenceSchema =
  createSelectSchema(careerPreference);
export const updateCareerPreferenceSchema =
  createUpdateSchema(careerPreference);

export const insertJobListingSchema = createInsertSchema(jobListing);
export const selectJobListingSchema = createSelectSchema(jobListing);

export const insertJobApplicationSchema = createInsertSchema(jobApplication);
export const selectJobApplicationSchema = createSelectSchema(jobApplication);
export const updateJobApplicationSchema = createUpdateSchema(jobApplication);

export type SelectCareerClaim = z.infer<typeof selectCareerClaimSchema>;
export type InsertCareerClaim = z.infer<typeof insertCareerClaimSchema>;
export type SelectCareerPreference = z.infer<
  typeof selectCareerPreferenceSchema
>;
export type SelectJobListing = z.infer<typeof selectJobListingSchema>;
export type SelectJobApplication = z.infer<typeof selectJobApplicationSchema>;
