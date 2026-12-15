import { eq, sql } from "@workspace/db";
import {
  applicationEvent,
  approvalCheckpoint,
  auditEvent,
  careerClaim,
  careerEvidence,
  careerPreference,
  careerProfile,
  careerRevision,
  interviewSession,
  interviewStory,
  jobApplication,
  matchEvaluation,
  networkContact,
  notificationState,
  privacyConsent,
  rateLimitCounter,
  captureClaim,
  jobListing,
  pushDevice,
  referralRequest,
  reusableAnswer,
  savedJob,
  submissionReceiptTable,
  tailoredDocument,
} from "@workspace/db/schema";
import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { HttpException } from "@workspace/shared/utils";

import { isDurableMode } from "./persistence-mode";
import {
  computeSha256,
  createId,
  deleteUserCaptureBudget,
  dropCapturedListingsFromProcess,
  deleteUserStore,
  discardActiveWorkspace,
  getActiveWorkspaceScope,
  getUserConsentStore,
  getUserStore,
} from "./store";

import type { ConsentRecord, UserCareerStore } from "./store";

export type { ConsentRecord };

export interface GdprExportBundle {
  exportMetadata: {
    formatVersion: string;
    subjectId: string;
    exportedAt: string;
    exportId: string;
    recordsCount: number;
    sha256Checksum: string;
  };
  profile: UserCareerStore["profile"];
  claims: UserCareerStore["claims"];
  evidence: UserCareerStore["evidence"];
  revisions: UserCareerStore["revisions"];
  preferences: UserCareerStore["preferences"];
  reusableAnswers: UserCareerStore["reusableAnswers"];
  tailoredDocuments: UserCareerStore["tailoredDocuments"];
  applications: UserCareerStore["applications"];
  pendingEmployerReplies: UserCareerStore["pendingEmployerReplies"];
  receipts: UserCareerStore["receipts"];
  interviewStories: UserCareerStore["interviewStories"];
  interviewSessions: UserCareerStore["interviewSessions"];
  contacts: UserCareerStore["contacts"];
  referrals: UserCareerStore["referrals"];
  notificationState: UserCareerStore["notificationState"];
}

export interface ErasureResult {
  erased: boolean;
  subjectId: string;
  erasedAt: string;
  clearedCollections: string[];
  dbRecordsRemoved?: boolean;
}

/**
 * Consent gate map (see `ConsentRecord` in ./store for what each flag gates):
 * - `dataProcessingConsent` (default true, TOS basis) — lawful basis for
 *   processing the candidate's career data.
 * - `aiAnalysisConsent` (default true) — when false, `importCareerDocumentWithAi`
 *   and `generateTailoredDocumentWithAi` skip the LLM entirely and use the
 *   deterministic parser/refinement path.
 * - `autoApplyConsent` (default false) — when false, `runAutopilotTick` in
 *   bounded autopilot mode is skipped with `auto_apply_consent_required`.
 *
 * With `DATABASE_URL` set, consents live in PostgreSQL (`privacy_consent`)
 * and are cached for one workspace scope (one request) at most: a revocation
 * made on any instance takes effect on the next request everywhere. Without
 * a database (tests only, see `isDurableMode`) the process map below is the
 * only copy.
 */
const userConsents = getUserConsentStore();

/**
 * GDPR Article 20 - Right to Data Portability
 * Exports all candidate career facts, verified claims, tailored documents,
 * and immutable submission receipts in structured, machine-readable JSON format.
 */
export const exportCandidateData = (userId: string): GdprExportBundle => {
  const store = getUserStore(userId);
  const exportedAt = new Date().toISOString();
  const exportId = createId("dsr-exp");

  const recordsCount =
    store.claims.length +
    store.evidence.length +
    store.revisions.length +
    store.reusableAnswers.length +
    store.tailoredDocuments.length +
    store.applications.length +
    store.pendingEmployerReplies.length +
    store.receipts.length +
    store.interviewStories.length +
    store.interviewSessions.length +
    store.contacts.length +
    store.referrals.length;

  const rawPayload = JSON.stringify({
    profile: store.profile,
    claims: store.claims,
    evidence: store.evidence,
    revisions: store.revisions,
    preferences: store.preferences,
    reusableAnswers: store.reusableAnswers,
    tailoredDocuments: store.tailoredDocuments,
    applications: store.applications,
    pendingEmployerReplies: store.pendingEmployerReplies,
    receipts: store.receipts,
    interviewStories: store.interviewStories,
    interviewSessions: store.interviewSessions,
    contacts: store.contacts,
    referrals: store.referrals,
    notificationState: store.notificationState,
  });

  const sha256Checksum = computeSha256(rawPayload);

  return {
    exportMetadata: {
      formatVersion: "1.0.0",
      subjectId: userId,
      exportedAt,
      exportId,
      recordsCount,
      sha256Checksum,
    },
    profile: store.profile,
    claims: store.claims,
    evidence: store.evidence,
    revisions: store.revisions,
    preferences: store.preferences,
    reusableAnswers: store.reusableAnswers,
    tailoredDocuments: store.tailoredDocuments,
    applications: store.applications,
    pendingEmployerReplies: store.pendingEmployerReplies,
    receipts: store.receipts,
    interviewStories: store.interviewStories,
    interviewSessions: store.interviewSessions,
    contacts: store.contacts,
    referrals: store.referrals,
    notificationState: store.notificationState,
  };
};

/**
 * GDPR Article 17 - Right to Erasure ("Right to be Forgotten")
 * Irrevocably removes candidate career graphs, tailoring artifacts,
 * applications, and audit records from in-memory stores and PostgreSQL.
 */
export const eraseCandidateData = async (
  userId: string,
): Promise<ErasureResult> => {
  const erasedAt = new Date().toISOString();
  let dbRecordsRemoved = false;

  // 1. Clear in-memory state (including the userId-keyed capture budget and
  // this request's hydrated workspace, so nothing later in the request can
  // persist the erased data again).
  deleteUserStore(userId);
  userConsents.delete(userId);
  deleteUserCaptureBudget(userId);
  dropCapturedListingsFromProcess(userId);
  discardActiveWorkspace(userId);

  // 2. Cascade delete from PostgreSQL atomically if connected
  if (isDurableMode()) {
    try {
      const { db } = await import("@workspace/db/server");
      await db.transaction(async (tx) => {
        // Fence: a request that hydrated this workspace before the erasure
        // (on any instance) holds the old version, so its version claim
        // fails (409) and it cannot write erased data back. The profile row
        // is replaced by an empty one at the next version instead of just
        // deleted: a missing row would let a writer expecting version 0
        // create it again.
        // Upsert first: it takes the row lock whether or not the row exists
        // (waiting out a concurrent first insert, then bumping it), so no
        // writer can slip a profile in while the rest is deleted.
        const [fence] = await tx
          .insert(careerProfile)
          .values({ userId, version: 1 })
          .onConflictDoUpdate({
            target: careerProfile.userId,
            set: { version: sql`${careerProfile.version} + 1` },
          })
          .returning({ version: careerProfile.version });
        await tx.delete(careerProfile).where(eq(careerProfile.userId, userId));
        await tx
          .insert(careerProfile)
          .values({ userId, version: fence?.version ?? 1 });
        await tx.delete(careerClaim).where(eq(careerClaim.userId, userId));
        await tx
          .delete(careerEvidence)
          .where(eq(careerEvidence.userId, userId));
        await tx
          .delete(careerRevision)
          .where(eq(careerRevision.userId, userId));
        await tx
          .delete(careerPreference)
          .where(eq(careerPreference.userId, userId));
        await tx
          .delete(reusableAnswer)
          .where(eq(reusableAnswer.userId, userId));
        await tx
          .delete(tailoredDocument)
          .where(eq(tailoredDocument.userId, userId));
        await tx.delete(savedJob).where(eq(savedJob.userId, userId));
        await tx
          .delete(matchEvaluation)
          .where(eq(matchEvaluation.userId, userId));
        await tx
          .delete(submissionReceiptTable)
          .where(eq(submissionReceiptTable.userId, userId));
        await tx
          .delete(applicationEvent)
          .where(eq(applicationEvent.userId, userId));
        await tx
          .delete(jobApplication)
          .where(eq(jobApplication.userId, userId));
        await tx
          .delete(approvalCheckpoint)
          .where(eq(approvalCheckpoint.userId, userId));
        await tx.delete(auditEvent).where(eq(auditEvent.userId, userId));
        await tx
          .delete(privacyConsent)
          .where(eq(privacyConsent.userId, userId));
        await tx
          .delete(interviewStory)
          .where(eq(interviewStory.userId, userId));
        await tx
          .delete(interviewSession)
          .where(eq(interviewSession.userId, userId));
        await tx
          .delete(referralRequest)
          .where(eq(referralRequest.userId, userId));
        await tx
          .delete(networkContact)
          .where(eq(networkContact.userId, userId));
        await tx.delete(pushDevice).where(eq(pushDevice.userId, userId));
        await tx
          .delete(notificationState)
          .where(eq(notificationState.userId, userId));
        // The user's rate-limit and capture counters (no userId-keyed
        // residue, as for the in-memory budget above).
        await tx
          .delete(rateLimitCounter)
          .where(eq(rateLimitCounter.userId, userId));
        await tx.delete(captureClaim).where(eq(captureClaim.userId, userId));
        // Pages the user captured are their data too (private listings).
        await tx
          .delete(jobListing)
          .where(eq(jobListing.capturedByUserId, userId));
      });
      dbRecordsRemoved = true;
    } catch (error) {
      logger.error("GDPR Article 17 erasure failed on database deletion", {
        userId,
        error,
      });
      return {
        erased: false,
        subjectId: userId,
        erasedAt,
        clearedCollections: [],
        dbRecordsRemoved: false,
      };
    }
  }

  return {
    erased: true,
    subjectId: userId,
    erasedAt,
    clearedCollections: [
      "profile",
      "careerClaims",
      "careerEvidence",
      "careerRevisions",
      "careerPreferences",
      "reusableAnswers",
      "tailoredDocuments",
      "savedJobs",
      "matchEvaluations",
      "submissionReceipts",
      "applicationEvents",
      "pendingEmployerReplies",
      "jobApplications",
      "approvalCheckpoints",
      "auditEvents",
      "interviewStories",
      "interviewSessions",
      "networkContacts",
      "referralRequests",
      "pushDevices",
      "notificationState",
    ],
    dbRecordsRemoved,
  };
};

/**
 * No choice made yet: nothing is consented. Processing a candidate's data,
 * and sending it to the model provider, needs an explicit opt-in (#326);
 * the dashboard asks once (`hasChosen: false`).
 */
const DEFAULT_CONSENT = (userId: string): ConsentRecord => ({
  userId,
  dataProcessingConsent: false,
  aiAnalysisConsent: false,
  autoApplyConsent: false,
  hasChosen: false,
  updatedAt: new Date().toISOString(),
});

/**
 * Fail-closed record used when the persisted consent state is UNKNOWN (the
 * consent database read failed). Every feature gate denies rather than
 * trusting permissive defaults: a GDPR revocation must never be silently
 * re-enabled by a transient database outage.
 */
const UNKNOWN_CONSENT_FAIL_CLOSED = (userId: string): ConsentRecord => ({
  userId,
  dataProcessingConsent: false,
  aiAnalysisConsent: false,
  autoApplyConsent: false,
  // Not a request to choose: the stored choice is unknown, not missing.
  hasChosen: true,
  updatedAt: new Date().toISOString(),
});

const loadConsentFromDb = async (
  userId: string,
): Promise<ConsentRecord | null> => {
  if (!isDurableMode()) {
    return null;
  }
  // No swallow-and-continue here: the caller must distinguish "no row"
  // (defaults) from "database failed" (fail closed).
  const { db } = await import("@workspace/db/server");
  const rows = await db
    .select()
    .from(privacyConsent)
    .where(eq(privacyConsent.userId, userId))
    .limit(1);
  const row = rows[0];
  if (!row) {
    return null;
  }
  return {
    userId,
    dataProcessingConsent: row.dataProcessingConsent,
    aiAnalysisConsent: row.aiAnalysisConsent,
    autoApplyConsent: row.autoApplyConsent,
    hasChosen: true,
    updatedAt: row.updatedAt.toISOString(),
  };
};

const saveConsentToDb = async (
  record: ConsentRecord,
  provided: {
    dataProcessingConsent?: boolean;
    aiAnalysisConsent?: boolean;
    autoApplyConsent?: boolean;
  },
): Promise<boolean> => {
  if (!isDurableMode()) {
    return true;
  }
  try {
    const { db } = await import("@workspace/db/server");
    const updatedAt = new Date(record.updatedAt);
    await db
      .insert(privacyConsent)
      .values({
        userId: record.userId,
        dataProcessingConsent: record.dataProcessingConsent,
        aiAnalysisConsent: record.aiAnalysisConsent,
        autoApplyConsent: record.autoApplyConsent,
        updatedAt,
      })
      .onConflictDoUpdate({
        target: privacyConsent.userId,
        // Field-level merge: concurrent updates touching different flags
        // must not overwrite each other with stale whole-row snapshots.
        set: {
          ...(provided.dataProcessingConsent !== undefined && {
            dataProcessingConsent: provided.dataProcessingConsent,
          }),
          ...(provided.aiAnalysisConsent !== undefined && {
            aiAnalysisConsent: provided.aiAnalysisConsent,
          }),
          ...(provided.autoApplyConsent !== undefined && {
            autoApplyConsent: provided.autoApplyConsent,
          }),
          updatedAt,
        },
      });
    return true;
  } catch (error) {
    logger.error("Consent database write failed", {
      userId: record.userId,
      error,
    });
    return false;
  }
};

/**
 * Updates candidate consent preferences for processing, AI tailoring, and
 * automated submissions. Writes through to PostgreSQL and fails closed with
 * 503 when the durable write cannot be persisted (compliance data must not
 * silently stay memory-only).
 */
export const updateCandidateConsent = async (
  userId: string,
  consents: {
    dataProcessingConsent?: boolean;
    aiAnalysisConsent?: boolean;
    autoApplyConsent?: boolean;
  },
): Promise<ConsentRecord> => {
  const current = await getCandidateConsent(userId);
  // In-memory mode: re-read the map after the await so a concurrent update
  // that landed meanwhile is merged, not lost. In durable mode the database
  // merges concurrent writers per field (see `saveConsentToDb`).
  const base = isDurableMode()
    ? current
    : (userConsents.get(userId) ?? current);

  const updated: ConsentRecord = {
    userId,
    dataProcessingConsent:
      consents.dataProcessingConsent ?? base.dataProcessingConsent,
    aiAnalysisConsent: consents.aiAnalysisConsent ?? base.aiAnalysisConsent,
    autoApplyConsent: consents.autoApplyConsent ?? base.autoApplyConsent,
    // Saving any choice, even "no" to everything, is the explicit decision.
    hasChosen: true,
    updatedAt: new Date().toISOString(),
  };

  if (!isDurableMode()) {
    userConsents.set(userId, updated);
    return updated;
  }

  const persisted = await saveConsentToDb(updated, consents);
  if (!persisted) {
    throw new HttpException(HttpStatusCode.SERVICE_UNAVAILABLE, {
      code: "error.persistenceUnavailable",
      message:
        "Your consent change could not be saved durably. Please try again in a moment.",
    });
  }
  const scope = getActiveWorkspaceScope();
  if (scope?.userId === userId) {
    scope.consent = updated;
  }
  return updated;
};

/**
 * Returns the candidate's effective consent record.
 *
 * Durable mode (`DATABASE_URL` set): read from PostgreSQL and cached for the
 * current workspace scope only. A longer-lived cache would keep serving a
 * consent that another instance has since revoked. When the persisted state
 * cannot be read this fails closed (all features denied) instead of falling
 * back to permissive defaults.
 *
 * In-memory mode: the process map, otherwise defaults.
 */
export const getCandidateConsent = async (
  userId: string,
): Promise<ConsentRecord> => {
  if (!isDurableMode()) {
    return userConsents.get(userId) ?? DEFAULT_CONSENT(userId);
  }

  const scope = getActiveWorkspaceScope();
  const ownScope = scope?.userId === userId ? scope : undefined;
  if (ownScope?.consent) {
    return ownScope.consent;
  }

  try {
    const record = (await loadConsentFromDb(userId)) ?? DEFAULT_CONSENT(userId);
    if (ownScope) {
      ownScope.consent = record;
    }
    return record;
  } catch (error) {
    logger.error(
      "Consent database read failed; failing closed (features denied)",
      { userId, error },
    );
    return UNKNOWN_CONSENT_FAIL_CLOSED(userId);
  }
};

/**
 * Whether a model may be called for this candidate: AI analysis consent,
 * and not an anonymous guest session. Anonymous accounts cost nothing to
 * create, so each one would otherwise be a fresh AI budget. Every AI path
 * falls back to its deterministic result when this is false.
 */
export const canUseAiAnalysis = async (userId: string): Promise<boolean> => {
  const scope = getActiveWorkspaceScope();
  if (scope?.userId === userId && scope.isAnonymous) {
    return false;
  }
  return (await getCandidateConsent(userId)).aiAnalysisConsent;
};

/**
 * Consent as stored at this moment, bypassing the request cache. For the
 * last check right before an irreversible action (sending a push), where a
 * revocation made earlier in the same request must still win. Fails closed
 * like `getCandidateConsent`.
 */
export const readCandidateConsentNow = async (
  userId: string,
): Promise<ConsentRecord> => {
  if (!isDurableMode()) {
    return userConsents.get(userId) ?? DEFAULT_CONSENT(userId);
  }
  try {
    return (await loadConsentFromDb(userId)) ?? DEFAULT_CONSENT(userId);
  } catch (error) {
    logger.error(
      "Consent database read failed; failing closed (features denied)",
      { userId, error },
    );
    return UNKNOWN_CONSENT_FAIL_CLOSED(userId);
  }
};

/**
 * GDPR Article 6 enforcement (§4 launch blocker): throws 403
 * `error.consentRequired` when `dataProcessingConsent` is revoked. Fail
 * closed — processing endpoints call this before touching candidate data.
 */
export const ensureDataProcessingConsent = async (
  userId: string,
): Promise<void> => {
  const consent = await getCandidateConsent(userId);
  if (!consent.dataProcessingConsent) {
    throw new HttpException(HttpStatusCode.FORBIDDEN, {
      code: "error.consentRequired",
      message:
        "Data processing consent is required for this action. Enable it in privacy settings.",
    });
  }
};
