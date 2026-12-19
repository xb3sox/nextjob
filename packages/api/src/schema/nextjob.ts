import * as z from "zod";

export const claimCategorySchema = z.enum([
  "summary",
  "experience",
  "education",
  "skill",
  "project",
  "certification",
  "achievement",
  "recommendation",
  "portfolio",
  "language",
]);

export const verificationStatusSchema = z.enum([
  "unverified",
  "pending_review",
  "verified",
  "disputed",
  "rejected",
  "archived",
]);

export const workModeSchema = z.enum(["remote", "hybrid", "on-site", "any"]);

export const eligibilityStatusSchema = z.enum([
  "eligible",
  "ineligible",
  "unknown",
]);

export const applicationUiStatusSchema = z.enum([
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
]);

export const applicationInternalStateSchema = z.enum([
  "DISCOVERED",
  "ELIGIBLE",
  "INELIGIBLE",
  "ELIGIBILITY_UNKNOWN",
  "SAVED",
  "TAILORING",
  "READY_FOR_REVIEW",
  "APPROVED_TO_SUBMIT",
  "SUBMITTING",
  "SUBMITTED_UNVERIFIED",
  "SUBMITTED_VERIFIED",
  "RECRUITER_RESPONSE",
  "ASSESSMENT",
  "INTERVIEW",
  "OFFER",
  "REJECTED",
  "WITHDRAWN",
  "ARCHIVED",
  "FAILED",
]);

export const careerConflictDiffSchema = z.object({
  field: z.string(),
  existingValue: z.string(),
  proposedValue: z.string(),
});

export const careerClaimItemSchema = z.object({
  id: z.string(),
  userId: z.string(),
  profileId: z.string(),
  evidenceId: z.string().nullable(),
  category: claimCategorySchema,
  title: z.string(),
  organization: z.string().nullable(),
  location: z.string().nullable(),
  startDate: z.string().nullable(),
  endDate: z.string().nullable(),
  isCurrent: z.boolean(),
  description: z.string(),
  skills: z.array(z.string()),
  metrics: z.array(z.string()),
  verificationStatus: verificationStatusSchema,
  confidence: z.number(),
  conflictWithClaimId: z.string().nullable(),
  conflictDetails: z
    .object({
      existingClaimId: z.string(),
      reason: z.string(),
      differences: z.array(careerConflictDiffSchema),
    })
    .nullable(),
  updatedAt: z.string(),
});

export const careerEvidenceItemSchema = z.object({
  id: z.string(),
  userId: z.string(),
  type: z.enum([
    "resume_pdf",
    "resume_docx",
    "resume_text",
    "json_resume",
    "portfolio_url",
    "certificate",
    "manual_entry",
    "conversational_update",
  ]),
  title: z.string(),
  fileName: z.string().nullable(),
  contentHash: z.string(),
  extractedFactCount: z.number(),
  conflictCount: z.number(),
  importedAt: z.string(),
});

export const careerRevisionItemSchema = z.object({
  id: z.string(),
  userId: z.string(),
  claimId: z.string().nullable(),
  action: z.string(),
  actor: z.string(),
  reason: z.string().nullable(),
  previousValue: z.record(z.string(), z.unknown()).nullable(),
  newValue: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
});

export const careerPreferencesSchema = z.object({
  targetRoles: z.array(z.string()),
  locations: z.array(z.string()),
  workModes: z.array(workModeSchema),
  minSalary: z.number().min(0).nullable(),
  maxSalary: z.number().min(0).nullable(),
  currency: z.string(),
  seniorityLevels: z.array(z.string()),
  employmentTypes: z.array(z.string()),
  excludedCompanies: z.array(z.string()),
  excludedKeywords: z.array(z.string()),
  requireApprovalBeforeSubmit: z.boolean(),
  requireApprovalForProfileChanges: z.boolean(),
  workAuthorizationCountries: z.array(z.string()),
  requiresSponsorship: z.boolean(),
  automationMode: z
    .enum(["review_first", "auto_apply"])
    .default("review_first"),
  autoApplyMinMatchScore: z.number().default(85),
  dailyApplicationCap: z.number().default(15),
  autoApplyKeywords: z.array(z.string()).default([]),
});

export const automationSettingsSchema = careerPreferencesSchema
  .pick({ automationMode: true, dailyApplicationCap: true })
  .extend({ automationPaused: z.boolean() });

export const automationPreferencesInputSchema = z.strictObject({
  automationMode: z.enum(["review_first", "auto_apply"]),
  dailyApplicationCap: z.int32().nonnegative(),
});

/** The web form caps tags at 30 of 80 characters; the server enforces the same. */
export const MAX_PREFERENCE_ITEMS = 30;
export const MAX_PREFERENCE_ITEM_LENGTH = 80;

const preferenceList = z
  .array(z.string().max(MAX_PREFERENCE_ITEM_LENGTH))
  .max(MAX_PREFERENCE_ITEMS);

/**
 * What the save route accepts. Bounds apply to input only, so data stored
 * before the bounds existed still loads and is returned unchanged.
 */
export const careerPreferencesInputSchema = careerPreferencesSchema.extend({
  targetRoles: preferenceList,
  locations: preferenceList,
  seniorityLevels: preferenceList,
  employmentTypes: preferenceList,
  excludedCompanies: preferenceList,
  excludedKeywords: preferenceList,
  workAuthorizationCountries: preferenceList,
  autoApplyKeywords: preferenceList.default([]),
});

export const reusableAnswerItemSchema = z.object({
  id: z.string(),
  userId: z.string(),
  questionCategory: z.string(),
  questionPattern: z.string(),
  verifiedAnswer: z.string(),
  isApprovedForReuse: z.boolean(),
  updatedAt: z.string(),
  /**
   * How the extension may use this answer, from the autofill policy:
   * `automatic` fills it; `confirm` suggests it for the candidate to
   * confirm (high-impact questions such as salary or notice period);
   * `never` leaves the question to the candidate (protected status:
   * disability, gender, demographics) or the answer is not approved for
   * reuse. Present on workspace responses only; not stored.
   */
  autoFillMode: z.enum(["automatic", "confirm", "never"]).optional(),
});

/**
 * Upper bound on pasted CV / JSON Resume text. A long multi-page CV is well
 * under 30k characters; the cap stops one request from forcing an unbounded
 * parse and persistence pass.
 */
export const MAX_CAREER_IMPORT_CHARS = 100_000;

export const importCareerPayloadSchema = z.object({
  format: z.enum(["text", "pdf", "docx", "json_resume"]),
  fileName: z.string().max(255).optional(),
  content: z.string().min(1).max(MAX_CAREER_IMPORT_CHARS),
});

export const verifyClaimPayloadSchema = z.object({
  claimId: z.string().min(1),
  action: z.enum([
    "confirm",
    "edit",
    "reject",
    "mark_unverified",
    "archive",
    "resolve_conflict_keep_existing",
    "resolve_conflict_accept_proposed",
  ]),
  reason: z.string().optional(),
  updates: z
    .object({
      title: z.string().trim().min(1).optional(),
      organization: z.string().nullable().optional(),
      location: z.string().nullable().optional(),
      startDate: z.string().nullable().optional(),
      endDate: z.string().nullable().optional(),
      isCurrent: z.boolean().optional(),
      description: z.string().trim().min(1).optional(),
      skills: z.array(z.string()).optional(),
      metrics: z.array(z.string()).optional(),
    })
    .optional(),
});

export const createManualClaimPayloadSchema = z.object({
  category: claimCategorySchema,
  title: z.string().min(1),
  organization: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  isCurrent: z.boolean().optional(),
  description: z.string().min(1),
  skills: z.array(z.string()).optional(),
  metrics: z.array(z.string()).optional(),
});

export const conversationalUpdatePayloadSchema = z.object({
  message: z.string().trim().min(3).max(2000),
});

/** An http(s) link, or "" for none. */
const optionalProfileUrl = z.union([
  z.literal(""),
  z.url({ protocol: /^https?$/, normalize: true }).max(300),
]);

/**
 * Contact details the candidate shares with application forms. Each is
 * optional ("" when not given); the extension fills only what is set.
 */
export const candidateContactSchema = z.object({
  phone: z
    .string()
    .trim()
    .max(40)
    .regex(/^[+\d\s().-]*$/, "Digits, spaces and + ( ) . - only."),
  linkedinUrl: optionalProfileUrl,
  githubUrl: optionalProfileUrl,
  portfolioUrl: optionalProfileUrl,
});

/** Bounds for one reusable application answer. */
export const REUSABLE_ANSWER_LIMITS = {
  questionCategory: 80,
  questionPattern: 500,
  verifiedAnswer: 4000,
} as const;

export const upsertReusableAnswerPayloadSchema = z.object({
  id: z.string().max(120).optional(),
  questionCategory: z
    .string()
    .trim()
    .min(1)
    .max(REUSABLE_ANSWER_LIMITS.questionCategory),
  questionPattern: z
    .string()
    .trim()
    .min(1)
    .max(REUSABLE_ANSWER_LIMITS.questionPattern),
  verifiedAnswer: z
    .string()
    .trim()
    .min(1)
    .max(REUSABLE_ANSWER_LIMITS.verifiedAnswer),
  isApprovedForReuse: z.boolean().default(true),
});

export const jobKeywordGapSchema = z.object({
  matched: z.array(z.string()),
  missing: z.array(z.string()),
});

/**
 * Deterministic posting trust score (0-100) computed by `computeTrustScore`
 * in jobs-service from tampering flags, freshness, salary transparency, and
 * source attribution. Rendered alongside the fit credibility analysis.
 */
export const trustScoreSchema = z.object({
  score: z.number().min(0).max(100),
  label: z.enum(["trusted", "review", "flagged"]),
  reasons: z.array(z.string()),
});

export const jobFitQuestionAnalysisSchema = z.object({
  whyMatches: z.array(z.string()),
  requirementsMet: z.array(z.string()),
  missingRequired: z.array(z.string()),
  missingPreferred: z.array(z.string()),
  keywordGap: jobKeywordGapSchema,
  credibility: z.object({
    isCredible: z.boolean(),
    sourceName: z.string(),
    sourceAttributionUrl: z.string(),
    freshnessScore: z.number(),
    status: z.enum(["active", "expired", "unlisted"]),
    hasSalaryTransparency: z.boolean(),
    signals: z.array(z.string()),
    trustScore: trustScoreSchema,
  }),
  applicationProcess: z.object({
    eligibilityStatus: eligibilityStatusSchema,
    blockingReasons: z.array(z.string()),
    unknownReasons: z.array(z.string()),
    executionMode: z.enum(["manual_review_required", "assisted_with_approval"]),
    steps: z.array(z.string()),
  }),
});

/**
 * Prompt-injection / posting-tampering flag produced by the posting guard
 * (modules/nextjob/posting-guard.ts). Flags inform the human reviewer; they
 * never block or reject a posting on their own.
 */
export const postingFlagSchema = z.object({
  kind: z.string(),
  excerpt: z.string(),
  severity: z.enum(["info", "warning"]),
});

export const jobWithFitSchema = z.object({
  id: z.string(),
  externalId: z.string(),
  sourceName: z.string(),
  sourceUrl: z.string(),
  title: z.string(),
  company: z.string(),
  location: z.string(),
  workMode: workModeSchema,
  employmentType: z.string(),
  seniorityLevel: z.string().nullable(),
  salaryMin: z.number().nullable(),
  salaryMax: z.number().nullable(),
  salaryCurrency: z.string().nullable(),
  description: z.string(),
  requiredSkills: z.array(z.string()),
  preferredSkills: z.array(z.string()),
  requiredExperienceYears: z.number().nullable(),
  requiredEducation: z.string().nullable(),
  sponsorshipAvailable: z.boolean().nullable(),
  allowedCountries: z.array(z.string()),
  fingerprint: z.string(),
  canonicalJobId: z.string().nullable(),
  duplicateOfIds: z.array(z.string()),
  postingFlags: z.array(postingFlagSchema).optional(),
  status: z.enum(["active", "expired", "unlisted"]),
  freshnessScore: z.number(),
  postedAt: z.string().nullable(),
  lastVerifiedAt: z.string().optional(),
  firstSeenAt: z.string().optional(),
  sourceLocationMatched: z.boolean().optional(),
  isSaved: z.boolean(),
  overallScore: z.number(),
  recommendation: z.enum([
    "strong_match",
    "good_match",
    "stretch_match",
    "low_match",
    "ineligible",
  ]),
  eligibilityStatus: eligibilityStatusSchema,
  fitAnalysis: jobFitQuestionAnalysisSchema,
});

export const tailoredStatementSchema = z.object({
  id: z.string(),
  section: z.enum(["summary", "experience", "skills", "projects", "education"]),
  originalText: z.string(),
  proposedText: z.string(),
  sourceClaimIds: z.array(z.string()),
  confidence: z.number(),
  status: z.enum(["accepted", "edited", "rejected", "pending"]),
  relevanceReason: z.string(),
  keywordsAdded: z.array(z.string()).optional(),
});

export const tailoredDocumentItemSchema = z.object({
  id: z.string(),
  userId: z.string(),
  jobId: z.string(),
  title: z.string(),
  language: z.enum(["en", "ar", "es"]),
  targetRole: z.string(),
  targetCompany: z.string(),
  documentType: z.enum(["resume", "cover_letter"]).optional(),
  summary: z.string(),
  statements: z.array(tailoredStatementSchema),
  coverLetter: z.string().nullable(),
  sourceClaimIds: z.array(z.string()),
  matchedKeywords: z.array(z.string()).optional(),
  missingKeywords: z.array(z.string()).optional(),
  unsupportedClaimCount: z.number(),
  validationPassed: z.boolean(),
  payloadHash: z.string(),
  status: z.enum(["draft", "pending_review", "approved", "exported"]),
  approvedAt: z.string().nullable(),
  updatedAt: z.string(),
  /** Statement phrasing was refined by an LLM (claims kept verbatim-cited). */
  aiRefined: z.boolean().optional(),
});

export const generateTailoredDocumentPayloadSchema = z.object({
  jobId: z.string().min(1),
  language: z.enum(["en", "ar", "es"]).default("en"),
  includeCoverLetter: z.boolean().default(true),
  documentType: z.enum(["resume", "cover_letter"]).optional(),
});

/** Longest single statement a candidate can write when editing a document. */
export const MAX_TAILORED_STATEMENT_CHARS = 4000;

export const updateTailoredStatementPayloadSchema = z.object({
  documentId: z.string().min(1),
  statementId: z.string().min(1),
  action: z.enum(["accept", "edit", "reject"]),
  editedText: z.string().max(MAX_TAILORED_STATEMENT_CHARS).optional(),
});

export const submissionReceiptSchema = z.object({
  id: z.string(),
  applicationId: z.string(),
  userId: z.string(),
  jobId: z.string(),
  tailoredDocumentId: z.string().nullable(),
  verificationStatus: z.enum(["SUBMITTED_VERIFIED", "SUBMITTED_UNVERIFIED"]),
  confirmationCode: z.string().nullable(),
  confirmationText: z.string().nullable(),
  submittedUrl: z.string().nullable(),
  payloadHash: z.string(),
  receiptHash: z.string(),
  /** "sha256": legacy, unkeyed. "hmac-sha256": signed with `keyId`. */
  hashAlgorithm: z.enum(["sha256", "hmac-sha256"]).default("sha256"),
  keyId: z.string().nullable().default(null),
  submittedAt: z.string(),
});

export const applicationEventItemSchema = z.object({
  id: z.string(),
  applicationId: z.string(),
  fromState: z.string().nullable(),
  toState: z.string(),
  actor: z.string(),
  reason: z.string(),
  createdAt: z.string(),
  /** Identity of the external delivery (ATS webhook) that added the event. */
  idempotencyKey: z.string().optional(),
});

export const isValidTimeZone = (value: string): boolean => {
  try {
    // Throws RangeError for a zone the runtime does not know.
    const { timeZone } = new Intl.DateTimeFormat("en-US", {
      timeZone: value,
    }).resolvedOptions();
    return timeZone.length > 0;
  } catch {
    return false;
  }
};

const replyTimeZone = z.string().max(100).refine(isValidTimeZone);
const replyDeadlineSchema = z.object({
  at: z.iso.datetime({ offset: true }),
  timeZone: replyTimeZone,
});
export const pilotReplyCommitmentSchema = replyDeadlineSchema.extend({
  source: z.string().trim().min(1).max(160),
});
const replyFields = z.object({
  kind: z.enum(["receipt", "reply", "invitation", "rejection"]),
  source: z.string().trim().min(1).max(160),
  occurredAt: z.iso.datetime({ offset: true }),
  deadline: replyDeadlineSchema.nullable(),
});
const replyEntry = replyFields.extend({
  id: z.string(),
  origin: z.enum(["candidate", "greenhouse", "lever"]),
  revision: z.number().int().positive(),
});
const atsAssociation = z.object({
  provider: z.enum(["greenhouse", "lever"]),
  externalId: z.string().trim().min(1).max(160),
});
export const pendingReplySchema = replyEntry.extend({
  origin: z.literal("greenhouse"),
  externalId: z.string().max(160),
  organizationId: z.string().max(160).optional(),
  role: z.string().max(300).nullable(),
});
export const replyTrackingSchema = z.object({
  entries: z.array(replyEntry),
  personalReminder: replyDeadlineSchema.nullable(),
  association: atsAssociation
    .extend({ verifiedOrganizationId: z.string().max(160).optional() })
    .nullable(),
  pilotOptIn: z.boolean(),
});
const selectedApplication = z.object({ applicationId: z.string().min(1) });
export const applicationReplyPayloadSchema = z.discriminatedUnion("action", [
  selectedApplication.extend({
    action: z.literal("claim"),
    deliveryId: z.string().max(64),
  }),
  selectedApplication.extend({
    action: z.literal("add"),
    id: z.uuid(),
    ...replyFields.shape,
  }),
  selectedApplication.extend({
    action: z.literal("correct"),
    id: z.uuid(),
    revision: z.number().int().positive(),
    ...replyFields.shape,
  }),
  selectedApplication.extend({
    action: z.literal("remind"),
    reminder: replyDeadlineSchema.nullable(),
  }),
  selectedApplication.extend({
    action: z.literal("associate"),
    association: atsAssociation.nullable(),
  }),
  selectedApplication.extend({
    action: z.literal("pilotConsent"),
    optedIn: z.boolean(),
  }),
]);

/**
 * Where an application imported from a spreadsheet came from. Its history
 * is self-reported: never employer-confirmed, never approved or sent by
 * NextJob, and retrospective (it does not count as interest shown before
 * an invitation). Dates are kept exactly as written; a missing one is null.
 */
export const applicationImportProvenanceSchema = z.object({
  source: z.literal("spreadsheet"),
  importId: z.string(),
  rowNumber: z.number().int().positive(),
  importedAt: z.string(),
  selfReported: z.literal(true),
  retrospective: z.literal(true),
  originalDates: z.object({
    applied: z.string().nullable(),
    interview: z.string().nullable(),
    followUp: z.string().nullable(),
  }),
  timeZone: z.string().nullable(),
});

/** Most rows one spreadsheet import may hold. */
export const APPLICATION_IMPORT_MAX_ROWS = 300;

/** The downloadable example: every column, a missing date, Arabic text. */
export const APPLICATION_IMPORT_EXAMPLE_CSV = [
  "role,company,stage,applied_date,interview_date,follow_up_date,time_zone,source_url",
  "Senior Data Analyst,Example Analytics,applied,2026-03-02,,2026-03-16,Asia/Riyadh,https://example.com/jobs/data-analyst",
  "مهندس برمجيات,شركة مثال,interview,2026-02-20,2026-03-05,,Asia/Dubai,",
  "Product Designer,Example Studio,saved,,,,Europe/London,",
].join("\n");

const applicationImportCsv = z.string().min(1).max(262_144);

export const applicationImportPreviewPayloadSchema = z.object({
  csv: applicationImportCsv,
});

export const applicationImportCommitPayloadSchema = z.object({
  csv: applicationImportCsv,
  rowNumbers: z
    .array(z.number().int().positive())
    .min(1)
    .max(APPLICATION_IMPORT_MAX_ROWS),
});

export const applicationImportIssueSchema = z.object({
  field: z.enum([
    "file",
    "role",
    "company",
    "stage",
    "appliedDate",
    "interviewDate",
    "followUpDate",
    "timeZone",
    "sourceUrl",
  ]),
  code: z.enum([
    "missingColumn",
    "tooManyRows",
    "required",
    "unknownStage",
    "invalidDate",
    "ambiguousDate",
    "futureDate",
    "invalidTimeZone",
    "invalidUrl",
    "tooLong",
    "duplicateInFile",
    "alreadyImported",
  ]),
});

export const applicationImportPreviewRowSchema = z.object({
  rowNumber: z.number().int().positive(),
  status: z.enum(["valid", "ambiguous", "duplicate", "invalid"]),
  role: z.string(),
  company: z.string(),
  stage: applicationUiStatusSchema.nullable(),
  appliedDate: z.string().nullable(),
  interviewDate: z.string().nullable(),
  followUpDate: z.string().nullable(),
  timeZone: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  issues: z.array(applicationImportIssueSchema),
});

export const applicationImportPreviewSchema = z.object({
  rows: z.array(applicationImportPreviewRowSchema),
  fileIssues: z.array(applicationImportIssueSchema),
});

export const applicationImportResultSchema = z.object({
  importId: z.string(),
  importedCount: z.number().int().nonnegative(),
  skipped: z.array(
    z.object({
      rowNumber: z.number().int().positive(),
      status: z.enum(["ambiguous", "duplicate", "invalid", "missing"]),
    }),
  ),
  applicationIds: z.array(z.string()),
});

export const applicationItemSchema = z.object({
  id: z.string(),
  userId: z.string(),
  jobId: z.string(),
  tailoredDocumentId: z.string().nullable(),
  company: z.string(),
  roleTitle: z.string(),
  sourceUrl: z.string(),
  uiStatus: applicationUiStatusSchema,
  internalState: applicationInternalStateSchema,
  approvedPayloadHash: z.string().nullable(),
  approvedAt: z.string().nullable(),
  approvedByUserId: z.string().nullable(),
  submittedAt: z.string().nullable(),
  uncertaintyReason: z.string().nullable(),
  followUpDueAt: z.string().nullable(),
  interviewScheduledAt: z.string().nullable(),
  offerDetails: z
    .object({
      baseSalary: z.number().optional(),
      currency: z.string().optional(),
      equity: z.string().optional(),
      bonus: z.number().optional(),
      notes: z.string().optional(),
    })
    .nullable(),
  notes: z.string().nullable(),
  receipt: submissionReceiptSchema.nullable(),
  events: z.array(applicationEventItemSchema),
  replyTracking: replyTrackingSchema.optional(),
  importProvenance: applicationImportProvenanceSchema.optional(),
  pilotReply: z
    .object({
      commitment: pilotReplyCommitmentSchema.nullable(),
    })
    .optional(),
  updatedAt: z.string(),
});

export const applicationFunnelStageSchema = z.object({
  id: z.enum(["captured", "prepared", "submitted", "interview", "offer"]),
  count: z.number().int().nonnegative(),
});

export const applicationAnalyticsResponseSchema = z.object({
  funnel: z.array(applicationFunnelStageSchema),
  avgResponseDays: z.number().nullable(),
  responseCount: z.number().int().nonnegative(),
  replyCounts: z.object({
    acknowledgement: z.number().int().nonnegative(),
    substantive: z.number().int().nonnegative(),
    interview: z.number().int().nonnegative(),
    confirmedRejection: z.number().int().nonnegative(),
  }),
  noReply: z.object({
    count: z.number().int().nonnegative(),
    eligibleCount: z.number().int().nonnegative(),
    pendingCount: z.number().int().nonnegative(),
    missingDateCount: z.number().int().nonnegative(),
    windowDays: z.number().int().positive(),
    ratePct: z.number().int().nonnegative().max(100).nullable(),
  }),
  totalSubmitted: z.number().int().nonnegative(),
});

export const createApplicationPayloadSchema = z.object({
  jobId: z.string().min(1),
  language: z.enum(["en", "ar", "es"]).default("en"),
});

export const approveApplicationPayloadSchema = z.object({
  applicationId: z.string().min(1),
});

/** Employer evidence for a submission recorded earlier as unverified. */
export const confirmSubmissionEvidencePayloadSchema = z.object({
  applicationId: z.string().min(1),
  confirmationCode: z.string().max(200).optional(),
  confirmationText: z.string().max(2000).optional(),
});

export const submitApplicationPayloadSchema = z.object({
  applicationId: z.string().min(1),
  hasConfirmationSignal: z.boolean(),
  confirmationCode: z.string().max(200).optional(),
  confirmationText: z.string().max(2000).optional(),
  submittedUrl: z.string().max(2048).optional(),
  uncertaintyReason: z.string().max(2000).optional(),
});

/**
 * The browser extension saw the candidate submit an application form on
 * `pageUrl`. Only the URL is sent; the extension cannot see whether the
 * employer accepted the application.
 */
export const extensionSubmissionPayloadSchema = z.object({
  pageUrl: z.url({ protocol: /^https?$/ }).max(2048),
});

export const transitionApplicationPayloadSchema = z.object({
  applicationId: z.string().min(1),
  targetUiStatus: applicationUiStatusSchema,
  reason: z.string().min(1),
  interviewScheduledAt: z.string().optional(),
  offerDetails: z
    .object({
      baseSalary: z.number().optional(),
      currency: z.string().optional(),
      equity: z.string().optional(),
      bonus: z.number().optional(),
      notes: z.string().optional(),
    })
    .optional(),
});

export const todayDashboardResponseSchema = z.object({
  metrics: z.object({
    suitableJobsCount: z.number(),
    applicationsReadyForApprovalCount: z.number(),
    claimsNeedingVerificationCount: z.number(),
    uncertainSubmissionsCount: z.number(),
    upcomingInterviewsCount: z.number(),
    followUpRemindersCount: z.number(),
    appliedTodayCount: z.number(),
  }),
  recommendedJobs: z.array(jobWithFitSchema),
  applicationsNeedingAction: z.array(applicationItemSchema),
  applications: z.array(applicationItemSchema),
  documents: z.array(tailoredDocumentItemSchema),
  preferences: careerPreferencesSchema,
  pendingClaims: z.array(careerClaimItemSchema),
  recentActivity: z.array(
    z.object({
      id: z.string(),
      action: z.string(),
      description: z.string(),
      createdAt: z.string(),
    }),
  ),
});

export const careerWorkspaceResponseSchema = z.object({
  profile: z.object({
    id: z.string(),
    userId: z.string(),
    headline: z.string(),
    summary: z.string(),
    location: z.string(),
    yearsOfExperience: z.number(),
    completenessScore: z.number(),
    contact: candidateContactSchema,
  }),
  claims: z.array(careerClaimItemSchema),
  evidence: z.array(careerEvidenceItemSchema),
  revisions: z.array(careerRevisionItemSchema),
  preferences: careerPreferencesSchema,
  reusableAnswers: z.array(reusableAnswerItemSchema),
});

export const evaluateFieldPolicyPayloadSchema = z.object({
  fields: z.array(
    z.object({
      key: z.string().min(1),
      label: z.string().optional(),
      name: z.string().optional(),
      type: z.string().optional(),
      category: z.string().optional(),
      contextQuestion: z.string().optional(),
      proposedAnswer: z.string().optional(),
    }),
  ),
});

export const atsProviderSchema = z.enum(["greenhouse", "lever"]);

export const atsWebhookPayloadSchema = z.object({
  action: z.string().optional(),
  event: z.string().optional(),
  applicationId: z.string().optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  triggeredAt: z.union([z.number(), z.string()]).optional(),
  signature: z.string().optional(),
});

export const captureJobPayloadSchema = z.object({
  url: z.string().url(),
  title: z.string().min(3).max(300),
  text: z.string().min(50).max(20000),
});

// ---------------------------------------------------------------------------
// Interview Prep (P1 wave)
// ---------------------------------------------------------------------------

export const interviewStoryItemSchema = z.object({
  id: z.string(),
  userId: z.string(),
  title: z.string(),
  situation: z.string(),
  task: z.string(),
  action: z.string(),
  result: z.string(),
  sourceClaimIds: z.array(z.string()),
  updatedAt: z.string(),
  createdAt: z.string(),
});

export const interviewRubricScoresSchema = z.object({
  starCompleteness: z.number().min(0).max(100),
  specificity: z.number().min(0).max(100),
  structure: z.number().min(0).max(100),
});

export const interviewSessionItemSchema = z.object({
  id: z.string(),
  userId: z.string(),
  applicationId: z.string().nullable(),
  jobTitle: z.string().nullable(),
  questions: z.array(z.string()),
  answers: z.array(z.object({ question: z.string(), answer: z.string() })),
  rubricScores: interviewRubricScoresSchema,
  aiFeedback: z.string().nullable(),
  completedAt: z.string().nullable(),
  createdAt: z.string(),
});

export const upsertInterviewStoryPayloadSchema = z.object({
  id: z.string().optional(),
  title: z.string().min(1).max(200),
  situation: z.string().min(1).max(8000),
  task: z.string().min(1).max(8000),
  action: z.string().min(1).max(8000),
  result: z.string().min(1).max(8000),
  sourceClaimIds: z.array(z.string()).max(50).default([]),
});

export const generateInterviewQuestionsPayloadSchema = z.object({
  applicationId: z.string().optional(),
  useAi: z.boolean().default(false),
  locale: z.enum(["en", "ar", "es"]).optional(),
});

export const mockInterviewAnswerPayloadSchema = z.object({
  sessionId: z.string().min(1),
  question: z.string().min(1).max(500),
  answer: z.string().min(1).max(8000),
  locale: z.enum(["en", "ar", "es"]).optional(),
});

// ---------------------------------------------------------------------------
// Networking CRM (P1 wave)
// ---------------------------------------------------------------------------

export const referralStatusSchema = z.enum([
  "draft",
  "sent",
  "replied",
  "accepted",
  "declined",
]);

export const networkContactItemSchema = z.object({
  id: z.string(),
  userId: z.string(),
  name: z.string(),
  company: z.string().nullable(),
  role: z.string().nullable(),
  email: z.string().nullable(),
  relationship: z.string(),
  notes: z.string().nullable(),
  linkedApplicationIds: z.array(z.string()),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const referralRequestItemSchema = z.object({
  id: z.string(),
  userId: z.string(),
  contactId: z.string(),
  applicationId: z.string().nullable(),
  status: referralStatusSchema,
  outreachDraft: z.string().nullable(),
  jobTitle: z.string().nullable(),
  company: z.string().nullable(),
  sentAt: z.string().nullable(),
  respondedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const upsertNetworkContactPayloadSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1).max(120),
  company: z.string().max(160).optional(),
  role: z.string().max(160).optional(),
  email: z.string().email().optional(),
  relationship: z.string().max(60).default("connection"),
  notes: z.string().max(2000).optional(),
  linkedApplicationIds: z.array(z.string().max(64)).max(100).default([]),
});

export const createReferralRequestPayloadSchema = z.object({
  contactId: z.string().min(1),
  applicationId: z.string().optional(),
  jobTitle: z.string().max(200).optional(),
  company: z.string().max(160).optional(),
});

export const transitionReferralPayloadSchema = z.object({
  referralId: z.string().min(1),
  status: referralStatusSchema,
});

export const generateOutreachDraftPayloadSchema = z.object({
  referralId: z.string().min(1),
  language: z.enum(["en", "ar", "es"]).default("en"),
  tone: z.enum(["warm", "direct", "formal"]).default("warm"),
});

// ---------------------------------------------------------------------------
// Notifications (P1 wave)
// ---------------------------------------------------------------------------

/** Languages notifications are written in. */
export const NOTIFICATION_LOCALES = ["en", "ar", "es"] as const;

/** Whether `value` is an IANA time zone this runtime knows. */

export const notificationStateSchema = z.object({
  userId: z.string(),
  /** The daily digest at all; push and email are its channels. */
  digestEnabled: z.boolean(),
  pushEnabled: z.boolean(),
  /** The digest by email to the verified account address (opt-in). */
  emailEnabled: z.boolean(),
  quietHoursStart: z.string(),
  quietHoursEnd: z.string(),
  /** Zone chosen in settings; null if never chosen. */
  timeZone: z.string().nullable(),
  /** Language chosen in settings; null if never chosen. */
  locale: z.enum(NOTIFICATION_LOCALES).nullable(),
  lastDigestSentAt: z.string().nullable(),
});

export const updateNotificationPreferencesPayloadSchema = z.object({
  digestEnabled: z.boolean().optional(),
  pushEnabled: z.boolean().optional(),
  emailEnabled: z.boolean().optional(),
  quietHoursStart: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional(),
  quietHoursEnd: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional(),
  timeZone: z
    .string()
    .max(64)
    .refine(isValidTimeZone, "Unknown time zone.")
    .optional(),
  locale: z.enum(NOTIFICATION_LOCALES).optional(),
});

export const registerPushDevicePayloadSchema = z.object({
  expoToken: z.string().min(10).max(160),
  platform: z.string().max(30).default("mobile"),
  /** The device's zone and language: where and how the digest arrives. */
  timeZone: z
    .string()
    .max(64)
    .refine(isValidTimeZone, "Unknown time zone.")
    .optional(),
  locale: z.enum(NOTIFICATION_LOCALES).optional(),
});

export const pushDeviceItemSchema = z.object({
  id: z.string(),
  userId: z.string(),
  expoToken: z.string(),
  platform: z.string(),
  /** Zone and language this phone last reported; null if never. */
  timeZone: z.string().nullable(),
  locale: z.enum(NOTIFICATION_LOCALES).nullable(),
  /** When this phone last got a digest; written only by the digest run. */
  lastDigestSentAt: z.string().nullable(),
  lastSeenAt: z.string(),
});

export const followUpReminderItemSchema = z.object({
  applicationId: z.string(),
  company: z.string(),
  roleTitle: z.string(),
  dueAt: z.string().nullable(),
  daysWaiting: z.number().nullable(),
  stage: z.enum(["confirmed", "interview", "uncertain"]),
});

export const upcomingInterviewItemSchema = z.object({
  applicationId: z.string(),
  company: z.string(),
  roleTitle: z.string(),
  scheduledAt: z.string().nullable(),
});

export const salaryCompAnalysisSchema = z.object({
  postingsAnalyzed: z.number(),
  postingsSkippedNoSalary: z.number(),
  currency: z.string().nullable(),
  overall: z
    .object({
      min: z.number(),
      median: z.number(),
      max: z.number(),
    })
    .nullable(),
  byRole: z.array(
    z.object({
      roleTitle: z.string(),
      count: z.number(),
      min: z.number(),
      median: z.number(),
      max: z.number(),
    }),
  ),
  leveragePoints: z.array(z.string()).max(5),
  preferenceVsMarket: z.enum(["below", "within", "above", "unknown"]),
});

export type SalaryCompAnalysis = z.infer<typeof salaryCompAnalysisSchema>;
