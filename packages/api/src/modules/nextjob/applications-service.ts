import { createHmac, timingSafeEqual } from "node:crypto";

import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { HttpException } from "@workspace/shared/utils";

import { getPilotReply } from "./application-replies";
import { listJobsWithFitForUser } from "./jobs-service";
import {
  assertResourceOwnership,
  computeSha256,
  createId,
  findVisibleJob,
  getUserStore,
} from "./store";
import { generateTailoredDocumentForJob } from "./tailoring-service";

import type {
  applicationInternalStateSchema,
  applicationUiStatusSchema,
  approveApplicationPayloadSchema,
  approveApplicationsBatchPayloadSchema,
  batchApprovalResultSchema,
  createApplicationPayloadSchema,
  confirmSubmissionEvidencePayloadSchema,
  extensionSubmissionPayloadSchema,
  submitApplicationPayloadSchema,
  transitionApplicationPayloadSchema,
} from "../../schema/nextjob";
import type { ApplicationItem, SubmissionReceiptItem } from "./store";
import type * as z from "zod";

type ApplicationUiStatus = z.infer<typeof applicationUiStatusSchema>;
type ApplicationInternalState = z.infer<typeof applicationInternalStateSchema>;

const UI_STATUS_TO_INTERNAL: Record<
  ApplicationUiStatus,
  ApplicationInternalState
> = {
  Saved: "SAVED",
  Preparing: "TAILORING",
  "Needs Approval": "READY_FOR_REVIEW",
  Ready: "APPROVED_TO_SUBMIT",
  Submitting: "SUBMITTING",
  "Submission Uncertain": "SUBMITTED_UNVERIFIED",
  Confirmed: "SUBMITTED_VERIFIED",
  Interview: "INTERVIEW",
  Offer: "OFFER",
  Rejected: "REJECTED",
  Withdrawn: "WITHDRAWN",
  Failed: "FAILED",
};

interface ReceiptFields {
  applicationId: string;
  userId: string;
  jobId: string;
  tailoredDocumentId: string | null;
  verificationStatus: "SUBMITTED_VERIFIED" | "SUBMITTED_UNVERIFIED";
  confirmationCode: string | null;
  confirmationText: string | null;
  submittedUrl: string | null;
  payloadHash: string;
  submittedAt: string;
}

/**
 * What a legacy (unkeyed) receipt hash covers. Kept only to check receipts
 * issued before signing: fields are joined with "|", which is ambiguous
 * when a field contains one, so it is never used for new receipts.
 */
const legacyReceiptContent = (fields: ReceiptFields): string =>
  `${fields.applicationId}|${fields.userId}|${fields.jobId}|${fields.tailoredDocumentId ?? ""}|${fields.verificationStatus}|${fields.confirmationCode ?? ""}|${fields.payloadHash}|${fields.submittedAt}`;

/**
 * What a signed receipt covers: every field it presents as evidence, as a
 * JSON array in fixed order, so no field can bleed into its neighbour.
 */
const signedReceiptContent = (fields: ReceiptFields): string =>
  JSON.stringify([
    "nextjob-receipt-v1",
    fields.applicationId,
    fields.userId,
    fields.jobId,
    fields.tailoredDocumentId,
    fields.verificationStatus,
    fields.confirmationCode,
    fields.confirmationText,
    fields.submittedUrl,
    fields.payloadHash,
    fields.submittedAt,
  ]);

/** Short public id of a signing secret, stored with each receipt. */
const receiptKeyId = (secret: string): string =>
  computeSha256(`nextjob-receipt-key\n${secret}`).slice(0, 16);

interface ReceiptSigningKeys {
  active: { id: string; secret: string } | null;
  /** Every key that may verify, the active one included, by id. */
  verifying: ReadonlyMap<string, string>;
}

/**
 * Keys from the environment: `RECEIPT_HMAC_SECRET` signs; retired secrets in
 * `RECEIPT_HMAC_PREVIOUS_SECRETS` (comma-separated) still verify, so a key
 * can rotate without invalidating the receipts it signed.
 */
const readReceiptSigningKeys = (): ReceiptSigningKeys => {
  // Typed explicitly: some consumers (the web app) type process.env as any.
  const rawActive: string = process.env.RECEIPT_HMAC_SECRET ?? "";
  const rawPrevious: string = process.env.RECEIPT_HMAC_PREVIOUS_SECRETS ?? "";
  const activeSecret = rawActive.trim();
  const previous = rawPrevious
    .split(",")
    .map((secret: string) => secret.trim())
    .filter((secret: string) => secret.length > 0);
  const verifying = new Map<string, string>();
  for (const secret of [activeSecret, ...previous]) {
    if (secret.length > 0) {
      verifying.set(receiptKeyId(secret), secret);
    }
  }
  return {
    active:
      activeSecret.length > 0
        ? { id: receiptKeyId(activeSecret), secret: activeSecret }
        : null,
    verifying,
  };
};

const hmacSha256 = (secret: string, content: string): string =>
  createHmac("sha256", secret).update(content).digest("hex");

const sameHex = (a: string, b: string): boolean => {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
};

let warnedUnkeyedReceipts = false;

/**
 * Signs a new receipt with the active key. Without one it falls back to the
 * legacy unkeyed hash, labelled as such, so a missing secret degrades the
 * receipt's strength (to what it was before keys existed) rather than
 * blocking submissions; production logs it as an error.
 */
const signReceipt = (
  fields: ReceiptFields,
): Pick<SubmissionReceiptItem, "receiptHash" | "hashAlgorithm" | "keyId"> => {
  const { active } = readReceiptSigningKeys();
  if (active) {
    return {
      receiptHash: hmacSha256(active.secret, signedReceiptContent(fields)),
      hashAlgorithm: "hmac-sha256",
      keyId: active.id,
    };
  }
  if (process.env.NODE_ENV === "production" && !warnedUnkeyedReceipts) {
    warnedUnkeyedReceipts = true;
    logger.error(
      "RECEIPT_HMAC_SECRET is not set: issuing unkeyed (legacy) submission receipts",
    );
  }
  return {
    receiptHash: computeSha256(legacyReceiptContent(fields)),
    hashAlgorithm: "sha256",
    keyId: null,
  };
};

/**
 * - `keyed`: a valid signature by a known key.
 * - `legacy_unkeyed`: an unkeyed receipt. Anyone able to write the
 *   database can make one, so once a signing key is configured it no longer
 *   counts as verified (a keyed receipt rewritten as legacy must not pass);
 *   without any key it is checked as an integrity hash only.
 * - `tampered`: the content does not match.
 * - `unknown_key`: signed by a key this deployment no longer has.
 */
export type ReceiptIntegrity =
  | "keyed"
  | "legacy_unkeyed"
  | "tampered"
  | "unknown_key";

export const verifySubmissionReceipt = (
  receipt: SubmissionReceiptItem,
): { verified: boolean; integrity: ReceiptIntegrity } => {
  const keys = readReceiptSigningKeys();
  if (receipt.hashAlgorithm === "hmac-sha256") {
    const secret = receipt.keyId
      ? keys.verifying.get(receipt.keyId)
      : undefined;
    if (!secret) {
      return { verified: false, integrity: "unknown_key" };
    }
    return sameHex(
      hmacSha256(secret, signedReceiptContent(receipt)),
      receipt.receiptHash,
    )
      ? { verified: true, integrity: "keyed" }
      : { verified: false, integrity: "tampered" };
  }
  if (receipt.hashAlgorithm !== "sha256") {
    // Fail closed on anything this code does not know.
    return { verified: false, integrity: "tampered" };
  }
  if (
    !sameHex(computeSha256(legacyReceiptContent(receipt)), receipt.receiptHash)
  ) {
    return { verified: false, integrity: "tampered" };
  }
  return { verified: keys.verifying.size === 0, integrity: "legacy_unkeyed" };
};

export const verifySubmissionReceiptIntegrity = (
  receipt: SubmissionReceiptItem,
): boolean => verifySubmissionReceipt(receipt).verified;

export const listApplicationsForUser = (userId: string): ApplicationItem[] => {
  const store = getUserStore(userId);
  return store.applications.map((app) => ({
    ...app,
    pilotReply: getPilotReply(app),
  }));
};

/**
 * Section 9 P0-08 & Section 10 Acceptance Scenario #5:
 * Preparing an application creates or updates a tracked application record with job snapshot,
 * tailored document, and initial 'Needs Approval' (`READY_FOR_REVIEW`) state.
 * Prevents duplicate applications for the same user + job.
 */
export const createOrPrepareApplication = (
  userId: string,
  payload: z.infer<typeof createApplicationPayloadSchema>,
): {
  application: ApplicationItem;
  isDuplicate: boolean;
} => {
  const store = getUserStore(userId);
  const job = findVisibleJob(userId, payload.jobId);

  if (!job) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Job listing not found.",
    });
  }

  const existing = store.applications.find(
    (app) => app.jobId === payload.jobId,
  );
  if (existing) {
    assertResourceOwnership(userId, existing.userId, "application");
    return {
      application: existing,
      isDuplicate: true,
    };
  }

  const tailoredDoc = generateTailoredDocumentForJob(userId, {
    jobId: payload.jobId,
    language: payload.language,
    includeCoverLetter: true,
  });

  const now = new Date().toISOString();
  const appId = createId("app");

  const application: ApplicationItem = {
    id: appId,
    userId,
    jobId: job.id,
    tailoredDocumentId: tailoredDoc.id,
    company: job.company,
    roleTitle: job.title,
    sourceUrl: job.sourceUrl,
    uiStatus: "Needs Approval",
    internalState: "READY_FOR_REVIEW",
    approvedPayloadHash: null,
    approvedAt: null,
    approvedByUserId: null,
    submittedAt: null,
    uncertaintyReason: null,
    followUpDueAt: null,
    interviewScheduledAt: null,
    offerDetails: null,
    notes: `Prepared evidence-constrained tailored resume (${tailoredDoc.language.toUpperCase()}) from ${tailoredDoc.sourceClaimIds.length} verified claims.`,
    receipt: null,
    events: [
      {
        id: createId("evt"),
        applicationId: appId,
        fromState: "SAVED",
        toState: "READY_FOR_REVIEW",
        actor: userId,
        reason: `Application prepared with tailored document ${tailoredDoc.id} (payload SHA-256: ${tailoredDoc.payloadHash.slice(0, 12)}).`,
        createdAt: now,
      },
    ],
    updatedAt: now,
  };

  store.applications.unshift(application);
  store.savedJobIds.add(job.id);

  return {
    application,
    isDuplicate: false,
  };
};

/**
 * Explicit Human Approval Gate (Section 15 & Section 16):
 * Binds user approval to the exact SHA-256 payloadHash of the tailored document.
 * Transitions application from `Needs Approval` (`READY_FOR_REVIEW`) to `Ready` (`APPROVED_TO_SUBMIT`).
 */
export const approveApplicationForSubmission = (
  userId: string,
  payload: z.infer<typeof approveApplicationPayloadSchema>,
): ApplicationItem => {
  const store = getUserStore(userId);
  const app = store.applications.find((a) => a.id === payload.applicationId);

  if (!app) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Application not found.",
    });
  }

  assertResourceOwnership(userId, app.userId, "application");

  const doc = store.tailoredDocuments.find(
    (d) => d.id === app.tailoredDocumentId,
  );
  if (!doc) {
    throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
      code: "error.invalid",
      message: "Cannot approve application without a tailored document.",
    });
  }

  const now = new Date().toISOString();
  doc.status = "approved";
  doc.approvedAt = now;

  const previousState = app.internalState;
  app.uiStatus = "Ready";
  app.internalState = "APPROVED_TO_SUBMIT";
  app.approvedPayloadHash = doc.payloadHash;
  app.approvedAt = now;
  app.approvedByUserId = userId;
  app.updatedAt = now;

  app.events.unshift({
    id: createId("evt"),
    applicationId: app.id,
    fromState: previousState,
    toState: "APPROVED_TO_SUBMIT",
    actor: userId,
    reason: `User explicitly approved application payload hash ${doc.payloadHash.slice(0, 16)}.`,
    createdAt: now,
  });

  return app;
};

type BatchApprovalResult = z.infer<typeof batchApprovalResultSchema>;

/**
 * Approves several applications in one pass. Each item is checked on its
 * own: it must await approval and its document must still hash to what the
 * candidate reviewed. A failing item is reported and leaves the others
 * untouched; each approved item keeps its own payload hash and event.
 */
export const approveApplicationsBatch = (
  userId: string,
  payload: z.infer<typeof approveApplicationsBatchPayloadSchema>,
): { results: BatchApprovalResult[] } => {
  const store = getUserStore(userId);

  const results = payload.items.map((item): BatchApprovalResult => {
    const rejected = (
      reason: NonNullable<BatchApprovalResult["reason"]>,
    ): BatchApprovalResult => ({
      applicationId: item.applicationId,
      status: "rejected",
      reason,
      receipt: null,
    });

    const app = store.applications.find(
      (a) => a.id === item.applicationId && a.userId === userId,
    );
    if (!app) return rejected("not_found");
    if (app.internalState !== "READY_FOR_REVIEW") {
      return rejected("not_awaiting");
    }
    const doc = store.tailoredDocuments.find(
      (d) => d.id === app.tailoredDocumentId,
    );
    if (!doc) return rejected("no_document");
    if (!sameHex(doc.payloadHash, item.payloadHash)) {
      return rejected("payload_changed");
    }

    const approved = approveApplicationForSubmission(userId, {
      applicationId: app.id,
    });
    const event = approved.events[0];
    // The app is already mutated here; never report it as rejected. Throwing
    // aborts the whole commit instead.
    if (!event || !approved.approvedPayloadHash || !approved.approvedAt) {
      throw new HttpException(HttpStatusCode.INTERNAL_SERVER_ERROR, {
        code: "error.general",
        message: "Approval did not record its payload hash.",
      });
    }
    return {
      applicationId: app.id,
      status: "approved",
      reason: null,
      receipt: {
        payloadHash: approved.approvedPayloadHash,
        eventId: event.id,
        approvedAt: approved.approvedAt,
      },
    };
  });

  return { results };
};

/**
 * Section 10 Acceptance Scenario #6 (Submission Uncertainty) & Section 16 (No Unconfirmed Submission Claim):
 * - Requires prior explicit user approval bound to the current tailored document payload hash.
 * - Blocks automatic retry if the application is already in `Submission Uncertain` (`SUBMITTED_UNVERIFIED`) or `Confirmed` (`SUBMITTED_VERIFIED`).
 * - When `hasConfirmationSignal` is false, records `Submission Uncertain` (`SUBMITTED_UNVERIFIED`) and never marks it as Confirmed.
 * - When `hasConfirmationSignal` is true, records `Confirmed` (`SUBMITTED_VERIFIED`) and issues a cryptographic SHA-256 `SubmissionReceipt`.
 */
/** Host and path of a URL for comparison; null when it does not parse. */
const urlParts = (
  raw: string,
): { host: string; path: string; params: URLSearchParams } | null => {
  try {
    const url = new URL(raw);
    return {
      // Hosts are case-insensitive; paths are not (ATS job ids can differ
      // only by case), so the path keeps its case.
      host: url.host.toLowerCase(),
      path: url.pathname.replace(/\/+$/, ""),
      params: url.searchParams,
    };
  } catch {
    return null;
  }
};

/**
 * Whether `pageUrl` is the job posting at `jobUrl` or a page under it
 * (an ATS "/apply" step): same host; the same path or a deeper one,
 * compared case-sensitively; and every query parameter of the job URL
 * present on the page with the same value, since some ATSs carry the job
 * id in the query. Extra page parameters (tracking, steps) and fragments
 * are ignored; a site root never matches. When in doubt this returns
 * false, and nothing is recorded.
 */
export const isApplicationPageFor = (
  pageUrl: string,
  jobUrl: string,
): boolean => {
  const page = urlParts(pageUrl);
  const job = urlParts(jobUrl);
  if (!page || !job || job.path.length === 0 || page.host !== job.host) {
    return false;
  }
  const samePage =
    page.path === job.path || page.path.startsWith(`${job.path}/`);
  if (!samePage) return false;
  for (const [key, value] of job.params) {
    if (!page.params.getAll(key).includes(value)) return false;
  }
  return true;
};

const EXTENSION_SUBMISSION_REASON =
  "The browser extension saw the application form submitted. The employer's confirmation has not been captured yet.";
const UNVERIFIED_SUBMISSION_EVENT =
  "Submission attempt lacked confirmation evidence:";

export type ExtensionSubmissionOutcome =
  | { outcome: "recorded"; applicationId: string }
  | { outcome: "already_recorded"; applicationId: string }
  | { outcome: "ambiguous" }
  | { outcome: "no_match" };

/**
 * Records a form submission the extension observed, against the one
 * application that was approved for this job page. It is recorded as
 * submitted but unverified: the employer's confirmation can be added later
 * as evidence. Nothing is recorded when no approved application matches
 * the page, or when several do.
 */
export const recordExtensionSubmission = (
  userId: string,
  payload: z.infer<typeof extensionSubmissionPayloadSchema>,
): ExtensionSubmissionOutcome => {
  const store = getUserStore(userId);
  const matching = store.applications.filter(
    (app) =>
      app.userId === userId &&
      Boolean(app.sourceUrl) &&
      isApplicationPageFor(payload.pageUrl, app.sourceUrl),
  );

  const awaiting = matching.filter(
    (app) => app.internalState === "APPROVED_TO_SUBMIT",
  );
  if (awaiting.length > 1) {
    return { outcome: "ambiguous" };
  }
  const [target] = awaiting;
  if (target) {
    recordApplicationSubmission(userId, {
      applicationId: target.id,
      hasConfirmationSignal: false,
      submittedUrl: payload.pageUrl,
      uncertaintyReason: EXTENSION_SUBMISSION_REASON,
    });
    return { outcome: "recorded", applicationId: target.id };
  }

  const submitted = matching.find((app) => app.receipt);
  return submitted
    ? { outcome: "already_recorded", applicationId: submitted.id }
    : { outcome: "no_match" };
};

export const recordApplicationSubmission = (
  userId: string,
  payload: z.infer<typeof submitApplicationPayloadSchema>,
): ApplicationItem => {
  const store = getUserStore(userId);
  const app = store.applications.find((a) => a.id === payload.applicationId);

  if (!app) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Application not found.",
    });
  }

  assertResourceOwnership(userId, app.userId, "application");

  // Guard: Never automatically retry an uncertain or already confirmed submission
  if (
    app.internalState === "SUBMITTED_UNVERIFIED" ||
    app.uiStatus === "Submission Uncertain"
  ) {
    throw new HttpException(HttpStatusCode.CONFLICT, {
      code: "error.invalid",
      message:
        "Submission is in 'Submission Uncertain' state. Automatic retry is blocked to prevent duplicate applications; manual verification is required.",
    });
  }

  if (
    app.internalState === "SUBMITTED_VERIFIED" ||
    app.uiStatus === "Confirmed"
  ) {
    throw new HttpException(HttpStatusCode.CONFLICT, {
      code: "error.invalid",
      message: "Application has already been confirmed as submitted.",
    });
  }

  const doc = store.tailoredDocuments.find(
    (d) => d.id === app.tailoredDocumentId,
  );
  // Approval is always of a document. Without the document (never linked,
  // its link cleared when it was deleted, erased, or a sample-data document
  // no longer served) the approval cannot be checked: never submit.
  if (!doc) {
    throw new HttpException(HttpStatusCode.CONFLICT, {
      code: "error.invalid",
      message:
        "The approved document is no longer available. Tailor and approve a document again before submitting.",
    });
  }
  const currentPayloadHash = doc.payloadHash;

  // Guard: Must be explicitly approved for the exact current payload hash
  if (
    app.internalState !== "APPROVED_TO_SUBMIT" ||
    !app.approvedPayloadHash ||
    app.approvedPayloadHash !== currentPayloadHash
  ) {
    throw new HttpException(HttpStatusCode.FORBIDDEN, {
      code: "error.forbidden",
      message:
        "Explicit user approval for the current document payload hash is required before submission.",
    });
  }

  const now = new Date().toISOString();
  const previousState = app.internalState;

  const hasValidConfirmation = Boolean(
    payload.hasConfirmationSignal &&
    ((payload.confirmationCode && payload.confirmationCode.trim().length > 0) ||
      (payload.confirmationText && payload.confirmationText.trim().length > 0)),
  );

  const verificationStatus = hasValidConfirmation
    ? "SUBMITTED_VERIFIED"
    : "SUBMITTED_UNVERIFIED";

  const signature = signReceipt({
    applicationId: app.id,
    userId,
    jobId: app.jobId,
    tailoredDocumentId: app.tailoredDocumentId,
    verificationStatus,
    confirmationCode: payload.confirmationCode ?? null,
    confirmationText: payload.confirmationText ?? null,
    submittedUrl: payload.submittedUrl ?? app.sourceUrl,
    payloadHash: app.approvedPayloadHash,
    submittedAt: now,
  });

  const receipt: SubmissionReceiptItem = Object.freeze({
    id: createId("rcpt"),
    applicationId: app.id,
    userId,
    jobId: app.jobId,
    tailoredDocumentId: app.tailoredDocumentId,
    verificationStatus,
    confirmationCode: payload.confirmationCode ?? null,
    confirmationText: payload.confirmationText ?? null,
    submittedUrl: payload.submittedUrl ?? app.sourceUrl,
    payloadHash: app.approvedPayloadHash,
    ...signature,
    submittedAt: now,
  });

  store.receipts.unshift(receipt);
  app.receipt = receipt;
  app.submittedAt = now;
  app.updatedAt = now;

  if (hasValidConfirmation) {
    app.uiStatus = "Confirmed";
    app.internalState = "SUBMITTED_VERIFIED";
    app.uncertaintyReason = null;
    app.events.unshift({
      id: createId("evt"),
      applicationId: app.id,
      fromState: previousState,
      toState: "SUBMITTED_VERIFIED",
      actor: userId,
      reason: `Confirmed submission with cryptographic receipt ${receipt.id} (${receipt.hashAlgorithm === "hmac-sha256" ? "HMAC-SHA256" : "SHA-256"}: ${receipt.receiptHash.slice(0, 16)}).`,
      createdAt: now,
    });
  } else {
    app.uiStatus = "Submission Uncertain";
    app.internalState = "SUBMITTED_UNVERIFIED";
    app.uncertaintyReason =
      payload.uncertaintyReason ??
      "No confirmation banner, reference code, or receipt signal was returned by the employer portal. Automatic retry is blocked.";
    app.events.unshift({
      id: createId("evt"),
      applicationId: app.id,
      fromState: previousState,
      toState: "SUBMITTED_UNVERIFIED",
      actor: userId,
      reason: `${UNVERIFIED_SUBMISSION_EVENT} ${app.uncertaintyReason}`,
      createdAt: now,
    });
  }

  scheduleFollowUpForStage(app);

  return app;
};

/**
 * Confirms a submission recorded as unverified, with the evidence the
 * employer sent afterwards. The receipt is re-issued (same id, signed
 * again) as verified with that evidence; nothing else can move an
 * unverified submission to Confirmed.
 */
export const confirmSubmissionWithEvidence = (
  userId: string,
  payload: z.infer<typeof confirmSubmissionEvidencePayloadSchema>,
): ApplicationItem => {
  const store = getUserStore(userId);
  const app = store.applications.find((a) => a.id === payload.applicationId);
  if (!app) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Application not found.",
    });
  }
  assertResourceOwnership(userId, app.userId, "application");

  const previous = app.receipt;
  if (!previous) {
    throw new HttpException(HttpStatusCode.CONFLICT, {
      code: "error.invalid",
      message: "There is no recorded submission to confirm.",
    });
  }
  if (previous.verificationStatus === "SUBMITTED_VERIFIED") {
    throw new HttpException(HttpStatusCode.CONFLICT, {
      code: "error.invalid",
      message: "Application has already been confirmed as submitted.",
    });
  }
  const confirmationCode = payload.confirmationCode?.trim() || null;
  const confirmationText = payload.confirmationText?.trim() || null;
  if (!confirmationCode && !confirmationText) {
    throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
      code: "error.evidenceRequired",
      message: "Add the employer's confirmation code or message.",
    });
  }

  const fields = {
    applicationId: previous.applicationId,
    userId: previous.userId,
    jobId: previous.jobId,
    tailoredDocumentId: previous.tailoredDocumentId,
    verificationStatus: "SUBMITTED_VERIFIED" as const,
    confirmationCode,
    confirmationText,
    submittedUrl: previous.submittedUrl,
    payloadHash: previous.payloadHash,
    submittedAt: previous.submittedAt,
  };
  const receipt: SubmissionReceiptItem = Object.freeze({
    ...previous,
    ...fields,
    ...signReceipt(fields),
  });
  const now = new Date().toISOString();
  const previousState = app.internalState;

  store.receipts = store.receipts.map((item) =>
    item.id === receipt.id ? receipt : item,
  );
  app.receipt = receipt;
  app.uiStatus = "Confirmed";
  app.internalState = "SUBMITTED_VERIFIED";
  app.uncertaintyReason = null;
  app.updatedAt = now;
  app.events.unshift({
    id: createId("evt"),
    applicationId: app.id,
    fromState: previousState,
    toState: "SUBMITTED_VERIFIED",
    actor: userId,
    reason: `Confirmed with employer evidence; receipt ${receipt.id} re-issued.`,
    createdAt: now,
  });
  scheduleFollowUpForStage(app);
  return app;
};

export const transitionApplicationStatus = (
  userId: string,
  payload: z.infer<typeof transitionApplicationPayloadSchema>,
): ApplicationItem => {
  const store = getUserStore(userId);
  const app = store.applications.find((a) => a.id === payload.applicationId);

  if (!app) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Application not found.",
    });
  }

  assertResourceOwnership(userId, app.userId, "application");

  if (payload.targetUiStatus === "Ready") {
    throw new HttpException(HttpStatusCode.FORBIDDEN, {
      code: "error.forbidden",
      message:
        "Use the approval endpoint to bind the document payload hash before marking Ready.",
    });
  }

  // "Confirmed" means the employer confirmed it. A plain transition may
  // only return to it when the receipt already carries that evidence (for
  // example moving back from Interview); otherwise the evidence goes
  // through confirmSubmissionWithEvidence.
  if (
    payload.targetUiStatus === "Confirmed" &&
    app.receipt?.verificationStatus !== "SUBMITTED_VERIFIED"
  ) {
    throw new HttpException(HttpStatusCode.FORBIDDEN, {
      code: "error.evidenceRequired",
      message:
        "Add the employer's confirmation code or message to mark this application as confirmed.",
    });
  }

  const previousState = app.internalState;
  const targetInternal = UI_STATUS_TO_INTERNAL[payload.targetUiStatus];
  const now = new Date().toISOString();

  app.uiStatus = payload.targetUiStatus;
  app.internalState = targetInternal;
  if (payload.interviewScheduledAt) {
    app.interviewScheduledAt = payload.interviewScheduledAt;
  }
  if (payload.offerDetails) {
    app.offerDetails = payload.offerDetails;
  }
  if (payload.targetUiStatus === "Confirmed") {
    app.uncertaintyReason = null;
  }
  scheduleFollowUpForStage(app);
  app.updatedAt = now;

  app.events.unshift({
    id: createId("evt"),
    applicationId: app.id,
    fromState: previousState,
    toState: targetInternal,
    actor: userId,
    reason: payload.reason,
    createdAt: now,
  });

  return app;
};

/**
 * Builds the Today daily action dashboard (Section 5.1):
 * Prioritizes actions over analytics:
 * - "X suitable jobs found."
 * - "Y applications ready for approval."
 * - "Z claims need your verification."
 */
export const getTodayDashboardForUser = (userId: string) => {
  const store = getUserStore(userId);
  const allJobs = listJobsWithFitForUser(userId);
  const suitableJobs = allJobs.filter(
    (j) =>
      j.eligibilityStatus === "eligible" &&
      (j.recommendation === "strong_match" ||
        j.recommendation === "good_match"),
  );

  const applicationsNeedingApproval = store.applications.filter(
    (a) => a.uiStatus === "Needs Approval" || a.uiStatus === "Preparing",
  );
  const uncertainSubmissions = store.applications.filter(
    (a) => a.uiStatus === "Submission Uncertain",
  );
  const upcomingInterviews = store.applications.filter(
    (a) => a.uiStatus === "Interview",
  );
  const followUpReminders = store.applications.filter(
    (a) =>
      Boolean(a.followUpDueAt) &&
      (a.uiStatus === "Confirmed" || a.uiStatus === "Submission Uncertain"),
  );
  const pendingClaims = store.claims.filter(
    (c) =>
      c.verificationStatus === "pending_review" ||
      c.verificationStatus === "disputed" ||
      c.verificationStatus === "unverified",
  );

  const recentActivity = [
    ...store.applications.flatMap((a) =>
      a.events.slice(0, 2).map((e) => ({
        id: e.id,
        action: `${a.company} (${a.uiStatus})`,
        description: e.reason,
        createdAt: e.createdAt,
      })),
    ),
    ...store.revisions.slice(0, 4).map((r) => ({
      id: r.id,
      action: `Career Profile (${r.action})`,
      description: r.reason ?? "Updated career record.",
      createdAt: r.createdAt,
    })),
  ]
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
    .slice(0, 6);

  // Server metric: applications submitted today, using the server-local date.
  // An application counts when its submission timestamp or a submission-state
  // event (SUBMITTING / SUBMITTED_UNVERIFIED / SUBMITTED_VERIFIED) falls on
  // the current server day.
  const todayServerDate = new Date().toDateString();
  const submissionEventStates = new Set([
    "SUBMITTING",
    "SUBMITTED_UNVERIFIED",
    "SUBMITTED_VERIFIED",
  ]);
  const appliedTodayCount = store.applications.filter((app) => {
    if (
      app.submittedAt &&
      new Date(app.submittedAt).toDateString() === todayServerDate
    ) {
      return true;
    }
    return app.events.some(
      (event) =>
        submissionEventStates.has(event.toState) &&
        new Date(event.createdAt).toDateString() === todayServerDate,
    );
  }).length;

  return {
    metrics: {
      suitableJobsCount: suitableJobs.length,
      applicationsReadyForApprovalCount: applicationsNeedingApproval.length,
      claimsNeedingVerificationCount: pendingClaims.length,
      uncertainSubmissionsCount: uncertainSubmissions.length,
      upcomingInterviewsCount: upcomingInterviews.length,
      followUpRemindersCount: followUpReminders.length,
      appliedTodayCount,
    },
    recommendedJobs: suitableJobs.slice(0, 4),
    applicationsNeedingAction: [
      ...uncertainSubmissions,
      ...applicationsNeedingApproval,
      ...upcomingInterviews,
    ].slice(0, 5),
    applications: store.applications,
    documents: store.tailoredDocuments,
    preferences: store.preferences,
    pendingClaims: pendingClaims.slice(0, 5),
    recentActivity,
  };
};

// ---------------------------------------------------------------------------
// Follow-up automation (AUDIT 3 P2-8): stage-aware 2/5/7-day heuristics and
// deterministic localized outreach drafts. The system never sends anything
// itself - it schedules the reminder and hands the candidate a draft to
// copy, consistent with the human-gate product truth.
// ---------------------------------------------------------------------------

export const FOLLOW_UP_CONFIRMED_DAYS = 7;
export const FOLLOW_UP_INTERVIEW_DAYS = 5;
export const FOLLOW_UP_INTERVIEW_PLUS_DAYS = 2;
export const FOLLOW_UP_UNCERTAIN_DAYS = 2;
export const FOLLOW_UP_REARM_DAYS = 7;

const DAY_MS_FOLLOW_UP = 24 * 60 * 60 * 1000;

export type FollowUpStage = "confirmed" | "interview" | "uncertain";

const daysFromNow = (days: number): string =>
  new Date(Date.now() + days * DAY_MS_FOLLOW_UP).toISOString();

/**
 * (Re)schedules followUpDueAt from the application's current stage:
 * - Confirmed -> +7 days (status inquiry)
 * - Interview -> interview date +2 days when scheduled, else +5 days
 * - Submission Uncertain -> +2 days (verify soon)
 * - Terminal stages (Offer/Rejected/Withdrawn/Failed) clear the reminder.
 */
export const scheduleFollowUpForStage = (app: ApplicationItem): void => {
  switch (app.uiStatus) {
    case "Confirmed":
      app.followUpDueAt = daysFromNow(FOLLOW_UP_CONFIRMED_DAYS);
      break;
    case "Interview":
      app.followUpDueAt =
        app.interviewScheduledAt &&
        Number.isFinite(new Date(app.interviewScheduledAt).getTime())
          ? new Date(
              new Date(app.interviewScheduledAt).getTime() +
                FOLLOW_UP_INTERVIEW_PLUS_DAYS * DAY_MS_FOLLOW_UP,
            ).toISOString()
          : daysFromNow(FOLLOW_UP_INTERVIEW_DAYS);
      break;
    case "Submission Uncertain":
      app.followUpDueAt = daysFromNow(FOLLOW_UP_UNCERTAIN_DAYS);
      break;
    case "Offer":
    case "Rejected":
    case "Withdrawn":
    case "Failed":
      app.followUpDueAt = null;
      break;
    default:
      break;
  }
};

export const followUpStageOf = (
  uiStatus: ApplicationItem["uiStatus"],
): FollowUpStage | null => {
  if (uiStatus === "Confirmed") return "confirmed";
  if (uiStatus === "Interview") return "interview";
  if (uiStatus === "Submission Uncertain") return "uncertain";
  return null;
};

const FOLLOW_UP_TEMPLATES: Record<
  FollowUpStage,
  Record<"en" | "ar" | "es", { subject: string; body: string }>
> = {
  confirmed: {
    en: {
      subject: "Following up on my {role} application",
      body: "Hello {company} team,\n\nI submitted my application for the {role} role on {date} and wanted to kindly check where things stand. I remain very interested in the position and would be glad to provide anything else that helps.\n\nThank you for your time,\n{signature}",
    },
    ar: {
      subject: "متابعة بخصوص طلبي لوظيفة {role}",
      body: "مرحباً فريق {company}،\n\nقدَّمت طلب تعيين لوظيفة {role} بتاريخ {date}، وأودّ بمجاملة الاطلاع على آخر المستجدات. ما زلت مهتماً بالوظيفة جداً، ويسعدني تزويدكم بأي إضافي يساعد.\n\nشاكراً لكم وقتكم،\n{signature}",
    },
    es: {
      subject: "Seguimiento de mi solicitud de {role}",
      body: "Hola equipo de {company}:\n\nEnvié mi solicitud para el puesto de {role} el {date} y quería consultar amablemente cómo va el proceso. Sigo muy interesado en la posición y con gusto aportaré cualquier información adicional.\n\nGracias por su tiempo,\n{signature}",
    },
  },
  interview: {
    en: {
      subject: "Thank you — {role} conversation at {company}",
      body: "Hello {company} team,\n\nThank you for the conversation about the {role} role. It reinforced my interest, and I would love to hear about the next steps whenever convenient.\n\nBest regards,\n{signature}",
    },
    ar: {
      subject: "شكراً — محادثة {role} في {company}",
      body: "مرحباً فريق {company}،\n\nشكراً على المحادثة بخصوص وظيفة {role}. عزّزت اهتمامي بالفرصة، ويتشرفني معرفة الخطوات التالية متى ناسكم.\n\nمع أفضل التحيات،\n{signature}",
    },
    es: {
      subject: "Gracias — conversación sobre {role} en {company}",
      body: "Hola equipo de {company}:\n\nGracias por la conversación sobre el puesto de {role}. Reforzó mi interés y me encantaría conocer los próximos pasos cuando les resulte conveniente.\n\nUn saludo,\n{signature}",
    },
  },
  uncertain: {
    en: {
      subject: "Confirming receipt of my {role} application",
      body: "Hello {company} team,\n\nI recently submitted my application for the {role} role but have not yet received a confirmation. Could you confirm it arrived? Happy to resend anything if needed.\n\nThank you,\n{signature}",
    },
    ar: {
      subject: "تأكيد استلام طلب {role}",
      body: "مرحباً فريق {company}،\n\nقدَّمت مؤخراً طلب تعيين لوظيفة {role} لكنني لم أتلقَّ تأكيد استلام بعد. هل يمكنكم تأكيد وصوله؟ يسعدني إعادة إرسال أي شيء إن لزم.\n\nشاكراً لكم،\n{signature}",
    },
    es: {
      subject: "Confirmación de recepción de mi solicitud de {role}",
      body: "Hola equipo de {company}:\n\nEnvié recientemente mi solicitud para el puesto de {role} pero aún no he recibido confirmación. ¿Podrían confirmar que llegó? Con gusto reenvío lo necesario.\n\nGracias,\n{signature}",
    },
  },
};

const formatDateForTemplate = (
  isoDate: string,
  locale: "en" | "ar" | "es",
): string => {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  try {
    return new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(date);
  } catch {
    return isoDate;
  }
};

/**
 * Deterministic localized follow-up draft for one application. The draft is
 * copy-ready text the candidate sends themselves — the system never sends.
 */
export const buildFollowUpDraft = (
  userId: string,
  applicationId: string,
  locale: "en" | "ar" | "es",
): {
  stage: FollowUpStage;
  subject: string;
  body: string;
} => {
  const store = getUserStore(userId);
  const app = store.applications.find((a) => a.id === applicationId);
  if (!app) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Application not found.",
    });
  }
  assertResourceOwnership(userId, app.userId, "application");

  const stage = followUpStageOf(app.uiStatus);
  if (stage === null) {
    throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
      code: "error.invalid",
      message: "This application stage has no follow-up draft.",
    });
  }

  const template = FOLLOW_UP_TEMPLATES[stage][locale];
  const dateText = app.submittedAt
    ? formatDateForTemplate(app.submittedAt, locale)
    : formatDateForTemplate(app.updatedAt, locale);
  // Single pass: sequential replaceAll would let a role/company containing
  // "{date}"-style literals get re-interpolated by a later pass.
  const interpolate = (text: string): string =>
    text.replace(
      /\{(role|company|date|signature)\}/g,
      (_match, token: string) =>
        token === "role"
          ? app.roleTitle
          : token === "company"
            ? app.company
            : token === "date"
              ? dateText
              : "[Your name]",
    );

  return {
    stage,
    subject: interpolate(template.subject),
    body: interpolate(template.body),
  };
};

export const NO_REPLY_WINDOW_DAYS = 14;

const DAY_MS = 86_400_000;
const PREPARED_STATES = new Set([
  "READY_FOR_REVIEW",
  "APPROVED_TO_SUBMIT",
  "SUBMITTING",
]);
const SUBSTANTIVE_REPLY_STATES = new Set([
  "INTERVIEW",
  "OFFER",
  "REJECTED",
  "ASSESSMENT",
]);
const LINKED_REPLY_STATES = {
  receipt: "RECEIPT",
  reply: "REPLY",
  invitation: "INTERVIEW",
  rejection: "REJECTED",
};

export const getApplicationAnalytics = (userId: string) => {
  const { applications } = getUserStore(userId);
  const now = Date.now();
  const replyCounts = {
    acknowledgement: 0,
    substantive: 0,
    interview: 0,
    confirmedRejection: 0,
  };
  const noReplyStats = {
    count: 0,
    eligibleCount: 0,
    pendingCount: 0,
    missingDateCount: 0,
    windowDays: NO_REPLY_WINDOW_DAYS,
  };
  let prepared = 0;
  let totalSubmitted = 0;
  let offers = 0;
  const responseDays: number[] = [];

  for (const app of applications) {
    const evidence = getSubmissionEvidence(app, now);
    if (
      evidence ||
      PREPARED_STATES.has(app.internalState) ||
      app.events.some((event) => PREPARED_STATES.has(event.toState))
    ) {
      prepared++;
    }
    if (!evidence) continue;

    const { submittedAt } = evidence;
    const reply = getRecordedReplies(app, submittedAt, now);
    const acknowledged = evidence.acknowledged || reply.acknowledged;
    const hasReply = acknowledged || reply.substantive;
    totalSubmitted++;
    if (acknowledged) replyCounts.acknowledgement++;
    if (reply.substantive) replyCounts.substantive++;
    if (reply.interview) replyCounts.interview++;
    if (reply.rejected) replyCounts.confirmedRejection++;
    if (reply.offer) offers++;

    if (submittedAt === null) {
      noReplyStats.missingDateCount++;
      continue;
    }
    if (reply.respondedAt !== null) {
      responseDays.push((reply.respondedAt - submittedAt) / DAY_MS);
    }
    if (now - submittedAt >= noReplyStats.windowDays * DAY_MS) {
      noReplyStats.eligibleCount++;
      if (!hasReply) noReplyStats.count++;
    } else if (!hasReply) {
      noReplyStats.pendingCount++;
    }
  }

  const { count, eligibleCount } = noReplyStats;
  return {
    funnel: [
      { id: "captured" as const, count: applications.length },
      { id: "prepared" as const, count: prepared },
      { id: "submitted" as const, count: totalSubmitted },
      { id: "interview" as const, count: replyCounts.interview },
      { id: "offer" as const, count: offers },
    ],
    avgResponseDays: responseDays.length
      ? responseDays.reduce((sum, days) => sum + days, 0) / responseDays.length
      : null,
    responseCount: replyCounts.substantive,
    replyCounts,
    noReply: {
      ...noReplyStats,
      ratePct: eligibleCount ? Math.round((count / eligibleCount) * 100) : null,
    },
    totalSubmitted,
  };
};

interface SubmissionEvidence {
  submittedAt: number | null;
  acknowledged: boolean;
}

const getSubmissionEvidence = (
  app: ApplicationItem,
  now: number,
): SubmissionEvidence | null => {
  const verifiedEvents = app.events.filter(
    (event) => event.toState === "SUBMITTED_VERIFIED",
  );
  const unverifiedAttempts = app.events.filter(
    (event) =>
      event.toState === "SUBMITTED_UNVERIFIED" &&
      event.fromState === "APPROVED_TO_SUBMIT" &&
      event.reason.startsWith(UNVERIFIED_SUBMISSION_EVENT),
  );
  // Candidate reports and observed form submissions write a receipt and
  // submittedAt before confirmation. An uncertain status alone is not proof.
  if (
    !app.receipt &&
    !app.submittedAt &&
    !verifiedEvents.length &&
    !unverifiedAttempts.length
  ) {
    return null;
  }

  const dates = [
    app.submittedAt,
    app.receipt?.submittedAt,
    ...unverifiedAttempts.map((event) => event.createdAt),
    ...verifiedEvents
      .filter(
        (event) =>
          event.fromState === "APPROVED_TO_SUBMIT" ||
          event.fromState === "SUBMITTING",
      )
      .map((event) => event.createdAt),
  ];
  let submittedAt: number | null = null;
  for (const date of dates) {
    const time = Date.parse(date ?? "");
    if (time <= now && (submittedAt === null || time < submittedAt)) {
      submittedAt = time;
    }
  }
  return {
    submittedAt,
    acknowledged:
      app.receipt?.verificationStatus === "SUBMITTED_VERIFIED" ||
      verifiedEvents.length > 0,
  };
};

/** Normalize linked and legacy replies before rolling them up per application. */
const getRecordedReplies = (
  app: ApplicationItem,
  submittedAt: number | null,
  now: number,
) => {
  const linked = app.replyTracking?.entries ?? [];
  const linkedIds = new Set(linked.map(({ id }) => id));
  // Structured replies carry the occurrence date. A matching legacy event
  // is the same delivery recorded at ingestion time.
  const legacy = app.events.filter(
    (event) =>
      SUBSTANTIVE_REPLY_STATES.has(event.toState) &&
      event.toState !== event.fromState &&
      !(event.idempotencyKey && linkedIds.has(event.idempotencyKey)),
  );
  const replies = [
    ...linked.map((entry) => ({
      state: LINKED_REPLY_STATES[entry.kind],
      time: Date.parse(entry.occurredAt),
    })),
    ...legacy.map((event) => ({
      state: event.toState,
      time: Date.parse(event.createdAt),
    })),
  ];
  const states = new Set<string>();
  let respondedAt: number | null = null;
  for (const { state, time } of replies) {
    if (time > now || (submittedAt !== null && time < submittedAt)) continue;
    states.add(state);
    if (
      state !== "RECEIPT" &&
      Number.isFinite(time) &&
      (respondedAt === null || time < respondedAt)
    ) {
      respondedAt = time;
    }
  }
  const acknowledged = states.delete("RECEIPT");
  return {
    respondedAt,
    acknowledged,
    substantive: states.size > 0,
    interview: states.has("INTERVIEW"),
    offer: states.has("OFFER"),
    rejected: states.has("REJECTED"),
  };
};
