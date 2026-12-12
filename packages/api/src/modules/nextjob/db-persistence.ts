import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNull,
  notInArray,
  sql,
} from "@workspace/db";
import {
  applicationEvent,
  careerClaim,
  careerEvidence,
  careerPreference,
  careerProfile,
  interviewSession,
  interviewStory,
  jobApplication,
  jobListing,
  networkContact,
  notificationState,
  pushDevice,
  referralRequest,
  reusableAnswer,
  savedJob,
  submissionReceiptTable,
  tailoredDocument,
  user,
} from "@workspace/db/schema";
import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { HttpException } from "@workspace/shared/utils";

import {
  applicationInternalStateSchema,
  applicationItemSchema,
  pendingReplySchema,
  applicationUiStatusSchema,
  isValidTimeZone,
  NOTIFICATION_LOCALES,
  tailoredStatementSchema,
  workModeSchema,
} from "../../schema/nextjob";
import { evidenceFromRow, evidenceToRow } from "./evidence-persistence";
import { toJobListingRow, toRawJobListing } from "./job-listing-row";
import {
  getGlobalJobCatalog,
  getUserStore,
  isJobCatalogFresh,
  isJobVisibleTo,
  isPartialWorkspace,
  isSeedDataEnabled,
  listUnpersistedJobListings,
  markJobCatalogRefreshed,
  markJobListingsPersisted,
  mergePersistedJobListings,
  matchTokenSetsOverlapFully,
  normalizeToken,
  SEED_JOB_IDS,
  createFreshUserStore,
  dropCapturedListingsFromProcess,
  seedMarkersFor,
  toMatchTokens,
  WORKSPACE_SLICES,
} from "./store";

import type {
  CandidateContact,
  CareerClaimItem,
  CareerPreferences,
  PersistedWorkspace,
  TailoredDocumentItem,
  UserCareerStore,
  WorkspaceSlice,
} from "./store";
import type { SQL } from "@workspace/db";
import type { CareerClaimType } from "@workspace/db/schema";

/** Contact details as career_profile columns; "" is stored as NULL. */
const contactColumns = (contact: CandidateContact) => ({
  phone: contact.phone || null,
  linkedinUrl: contact.linkedinUrl || null,
  githubUrl: contact.githubUrl || null,
  portfolioUrl: contact.portfolioUrl || null,
});

/** A stored time zone, or null for anything this runtime does not know. */
const readTimeZone = (value: string | null): string | null =>
  value && isValidTimeZone(value) ? value : null;

/** A stored notification language, or null for anything unknown. */
const readNotificationLocale = (
  value: string | null,
): (typeof NOTIFICATION_LOCALES)[number] | null =>
  NOTIFICATION_LOCALES.find((locale) => locale === value) ?? null;

const readStringArray = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];

const readNullableString = (value: unknown): string | null =>
  typeof value === "string" ? value : null;

const parseDocLanguage = (locale: string): TailoredDocumentItem["language"] =>
  locale === "ar" || locale === "es" ? locale : "en";

const parseDocStatus = (value: unknown): TailoredDocumentItem["status"] =>
  value === "draft" || value === "approved" || value === "exported"
    ? value
    : "pending_review";

const WORKSPACE_CONFLICT_ERROR = "WorkspaceConflictError";

/** API error code for a lost optimistic version race (HTTP 409). */
export const WORKSPACE_CONFLICT_CODE = "error.workspaceConflict";

const createWorkspaceConflictError = (): Error =>
  Object.assign(new Error("Workspace changed since it was loaded"), {
    name: WORKSPACE_CONFLICT_ERROR,
  });

const isWorkspaceConflictError = (error: unknown): boolean =>
  error instanceof Error && error.name === WORKSPACE_CONFLICT_ERROR;

/** True for the 409 `requireDurableSync` throws after a lost version race. */
export const isWorkspaceConflict = (error: unknown): boolean =>
  error instanceof HttpException && error.code === WORKSPACE_CONFLICT_CODE;

export interface PostgresSyncSummary {
  connected: boolean;
  /** Another writer persisted this workspace after it was hydrated. */
  conflict?: boolean;
  mode: "postgres_drizzle" | "in_memory_fallback";
  syncedClaimsCount: number;
  syncedJobsCount: number;
  syncedApplicationsCount: number;
  syncedAt: string;
  error?: string;
}

const mapCategoryToDbClaimType = (
  category: CareerClaimItem["category"],
): CareerClaimType => {
  switch (category) {
    case "experience":
    case "education":
    case "skill":
    case "project":
    case "certification":
    case "achievement":
    case "language":
      return category;
    default:
      return "summary";
  }
};

const mapDbTypeToCategory = (
  type: CareerClaimType,
): CareerClaimItem["category"] => {
  switch (type) {
    case "experience":
    case "education":
    case "skill":
    case "project":
    case "certification":
    case "achievement":
    case "language":
      return type;
    default:
      return "summary";
  }
};

/** A stable string for comparing an item with its persisted copy. */
const fingerprint = (value: unknown): string => JSON.stringify(value) ?? "";

/** Timeline events are appended on their own, not with the application. */
const applicationFingerprint = (
  application: UserCareerStore["applications"][number],
): string => fingerprint({ ...application, events: [] });

const byId = (item: { id: string }): string => item.id;

const fingerprintsOf = <T>(
  items: readonly T[],
  key: (item: T) => string,
  print: (item: T) => string = fingerprint,
): Map<string, string> =>
  new Map(items.map((item) => [key(item), print(item)]));

/** The career_profile columns the workspace owns. */
const profileRowOf = (store: UserCareerStore) => ({
  headline: store.profile.headline,
  pendingEmployerReplies: store.pendingEmployerReplies,
  summary: store.profile.summary,
  locationCountry: store.profile.location,
  ...contactColumns(store.profile.contact),
  workAuthorizations: store.preferences.workAuthorizationCountries,
  needsSponsorship: store.preferences.requiresSponsorship,
  automationMode: store.preferences.requireApprovalBeforeSubmit
    ? ("approve_and_apply" as const)
    : ("assist" as const),
});

/** Every setting the store keeps, so a cold instance hydrates the same. */
const preferenceRowOf = (store: UserCareerStore) => ({
  targetRoles: store.preferences.targetRoles,
  locations: store.preferences.locations,
  workMode: store.preferences.workModes[0] ?? "remote",
  workModes: store.preferences.workModes,
  salaryMin: store.preferences.minSalary,
  salaryMax: store.preferences.maxSalary ?? undefined,
  salaryCurrency: store.preferences.currency,
  seniorityLevels: store.preferences.seniorityLevels,
  employmentTypes: store.preferences.employmentTypes,
  excludedCompanies: store.preferences.excludedCompanies,
  excludedKeywords: store.preferences.excludedKeywords,
  requireApprovalBeforeSubmit: store.preferences.requireApprovalBeforeSubmit,
  requireApprovalForProfileChanges:
    store.preferences.requireApprovalForProfileChanges,
  autopilotMode: store.preferences.automationMode,
  autoApplyMinMatchScore: Math.round(store.preferences.autoApplyMinMatchScore),
  dailyApplicationCap: Math.round(store.preferences.dailyApplicationCap),
  autoApplyKeywords: store.preferences.autoApplyKeywords,
  automationPaused: store.automationPaused,
});

/** Fingerprints of everything `store` holds now. */
const snapshotWorkspace = (
  store: UserCareerStore,
  userId: string,
): PersistedWorkspace => ({
  profile: fingerprint(profileRowOf(store)),
  preferences: fingerprint(preferenceRowOf(store)),
  notificationState: fingerprint(store.notificationState),
  claims: fingerprintsOf(store.claims, byId),
  evidenceIds: new Set(
    store.evidence.filter((item) => item.userId === userId).map(byId),
  ),
  documents: fingerprintsOf(store.tailoredDocuments, byId),
  applications: fingerprintsOf(
    store.applications,
    byId,
    applicationFingerprint,
  ),
  eventIds: new Set(
    store.applications.flatMap((application) => application.events.map(byId)),
  ),
  savedJobIds: new Set(store.savedJobIds),
  interviewStories: fingerprintsOf(store.interviewStories, byId),
  interviewSessions: fingerprintsOf(store.interviewSessions, byId),
  contacts: fingerprintsOf(store.contacts, byId),
  referrals: fingerprintsOf(store.referrals, byId),
  pushDevices: fingerprintsOf(store.pushDevices, (device) => device.expoToken),
  reusableAnswers: fingerprintsOf(store.reusableAnswers, byId),
});

/**
 * The persisted copy of one table: every id PostgreSQL returned, with the
 * fingerprint of the item hydration built from it. An item the store already
 * held before hydration may differ from its row, so it is rewritten.
 */
const persistedCopyOf = (
  rowIds: readonly string[],
  loaded: ReadonlyMap<string, string>,
  heldBefore: ReadonlySet<string>,
): Map<string, string> =>
  new Map(
    rowIds.map((id) => [id, heldBefore.has(id) ? "" : (loaded.get(id) ?? "")]),
  );

/** Items whose fingerprint differs from the persisted copy (or is new). */
const changedItems = <T>(
  items: readonly T[],
  persisted: ReadonlyMap<string, string>,
  key: (item: T) => string,
  print: (item: T) => string = fingerprint,
): T[] => items.filter((item) => persisted.get(key(item)) !== print(item));

/** Persisted ids the store no longer holds. */
const removedIds = (
  persisted: ReadonlyMap<string, string> | ReadonlySet<string>,
  current: ReadonlySet<string>,
): string[] => [...persisted.keys()].filter((id) => !current.has(id));

/**
 * Synchronizes the user's in-memory NextJob workspace and global job catalog
 * with PostgreSQL via Drizzle ORM (`@workspace/db/server`) when `DATABASE_URL` is configured.
 * Gracefully falls back to in-memory state in test or offline environments.
 */
export const syncUserWorkspaceWithPostgres = async (
  userId: string,
): Promise<PostgresSyncSummary> => {
  const store = getUserStore(userId);
  // A store with only some slices has no persisted copy of the others to
  // compare against. A write path that gets here was declared as a read
  // route by mistake; fail loudly.
  if (isPartialWorkspace(store)) {
    throw new Error(
      "A partially hydrated workspace cannot be persisted; load all slices for write routes.",
    );
  }
  const catalog = getGlobalJobCatalog();
  const syncedAt = new Date().toISOString();

  if (!process.env.DATABASE_URL) {
    return {
      connected: false,
      mode: "in_memory_fallback",
      syncedClaimsCount: store.claims.length,
      syncedJobsCount: catalog.length,
      syncedApplicationsCount: store.applications.length,
      syncedAt,
    };
  }

  try {
    const { db } = await import("@workspace/db/server");

    // Durability precondition: merge the persisted PostgreSQL state once per
    // process before the first write. Without this, a fresh (empty or seeded)
    // store whose `savedJobIds` is empty would full-replace-wipe the
    // persisted `saved_job` rows on its first durable sync (step 7 deletes
    // every row absent from the in-memory set).
    if (!store.postgresHydrated) {
      await hydrateWorkspaceFromPostgres(userId);
      // Hydrate swallows its own errors; if it failed, refuse to write —
      // proceeding would wipe persisted saved jobs from an unhydrated store.
      // The catch converts this to `in_memory_fallback` and
      // `requireDurableSync` then fails closed with 503.
      if (!store.postgresHydrated) {
        throw new Error("Workspace hydration from PostgreSQL failed");
      }
    }

    // Catalog rows this process has not written or read back yet. Every
    // other listing is already in PostgreSQL, so a write no longer re-inserts
    // the whole catalog one statement per job.
    // Another user's capture held by this process is written by that
    // user's own sync, never under this user's version claim.
    const unpersistedJobs = listUnpersistedJobListings().filter((job) =>
      isJobVisibleTo(job, userId),
    );

    // Only what this request changed is written: each item is compared with
    // the copy PostgreSQL holds (as of hydration or the last sync), and only
    // ids the request removed are deleted, so a row this request never read
    // is never touched.
    const persisted = store.persisted;
    if (!persisted) {
      throw new Error("Workspace has no persisted copy to compare against");
    }
    const profileRow = profileRowOf(store);
    const preferenceRow = preferenceRowOf(store);
    const isProfileChanged = persisted.profile !== fingerprint(profileRow);
    const isPreferenceChanged =
      persisted.preferences !== fingerprint(preferenceRow);
    const isNotificationChanged =
      persisted.notificationState !== fingerprint(store.notificationState);
    const ownEvidence = store.evidence.filter(
      (item) => item.userId === userId && !persisted.evidenceIds.has(item.id),
    );
    const changedClaims = changedItems(store.claims, persisted.claims, byId);
    const changedDocuments = changedItems(
      store.tailoredDocuments,
      persisted.documents,
      byId,
    );
    const changedApplications = changedItems(
      store.applications,
      persisted.applications,
      byId,
      applicationFingerprint,
    );
    // Events are only ever added (newest first in memory), so a sequence
    // counted from the oldest event never changes.
    const eventRows = store.applications.flatMap((application) =>
      application.events.flatMap((event, index) =>
        persisted.eventIds.has(event.id)
          ? []
          : [
              {
                id: event.id,
                applicationId: application.id,
                userId,
                fromStatus: event.fromState ?? "",
                toStatus: event.toState,
                actor: event.actor,
                reason: event.reason,
                sequence: application.events.length - 1 - index,
                idempotencyKey: event.idempotencyKey ?? null,
                createdAt: new Date(event.createdAt),
              },
            ],
      ),
    );
    // A saved id absent from `job_listing` would violate the FK and fail the
    // whole sync (locking the user's mutations); it is left out until known.
    const catalogJobIds = new Set(catalog.map((job) => job.id));
    const savedJobsAdded = [...store.savedJobIds].filter(
      (jobId) => !persisted.savedJobIds.has(jobId) && catalogJobIds.has(jobId),
    );
    const savedJobsRemoved = removedIds(
      persisted.savedJobIds,
      store.savedJobIds,
    );
    const changedStories = changedItems(
      store.interviewStories,
      persisted.interviewStories,
      byId,
    );
    const removedStoryIds = removedIds(
      persisted.interviewStories,
      new Set(store.interviewStories.map(byId)),
    );
    const changedSessions = changedItems(
      store.interviewSessions,
      persisted.interviewSessions,
      byId,
    );
    const removedSessionIds = removedIds(
      persisted.interviewSessions,
      new Set(store.interviewSessions.map(byId)),
    );
    const changedContacts = changedItems(
      store.contacts,
      persisted.contacts,
      byId,
    );
    const removedContactIds = removedIds(
      persisted.contacts,
      new Set(store.contacts.map(byId)),
    );
    const changedReferrals = changedItems(
      store.referrals,
      persisted.referrals,
      byId,
    );
    const removedReferralIds = removedIds(
      persisted.referrals,
      new Set(store.referrals.map(byId)),
    );
    const changedDevices = changedItems(
      store.pushDevices,
      persisted.pushDevices,
      (device) => device.expoToken,
    );
    const changedAnswers = changedItems(
      store.reusableAnswers,
      persisted.reusableAnswers,
      byId,
    );
    const removedAnswerIds = removedIds(
      persisted.reusableAnswers,
      new Set(store.reusableAnswers.map(byId)),
    );

    const hasWorkspaceChanges =
      isProfileChanged ||
      isPreferenceChanged ||
      isNotificationChanged ||
      [
        ownEvidence,
        changedClaims,
        changedDocuments,
        changedApplications,
        eventRows,
        savedJobsAdded,
        savedJobsRemoved,
        changedStories,
        removedStoryIds,
        changedSessions,
        removedSessionIds,
        changedContacts,
        removedContactIds,
        changedReferrals,
        removedReferralIds,
        changedDevices,
        changedAnswers,
        removedAnswerIds,
      ].some((list) => list.length > 0);

    // A no-op neither writes nor claims a version, so it never makes a
    // concurrent writer lose its race.
    if (!hasWorkspaceChanges) {
      if (unpersistedJobs.length > 0) {
        await db
          .insert(jobListing)
          .values(unpersistedJobs.map(toJobListingRow))
          .onConflictDoNothing();
        markJobListingsPersisted(unpersistedJobs.map((job) => job.id));
      }
      return {
        connected: true,
        mode: "postgres_drizzle",
        syncedClaimsCount: store.claims.length,
        syncedJobsCount: catalog.length,
        syncedApplicationsCount: store.applications.length,
        syncedAt,
      };
    }

    // Taken now, from the state diffed above: a change made while the
    // transaction runs must still count as unwritten.
    const written = snapshotWorkspace(store, userId);
    let claimedVersion = 0;

    // Atomic durability: every step commits together or rolls back
    // together — a mid-sync failure must never leave half-persisted state
    // behind (the 503 gate then makes the retry fully idempotent).
    await db.transaction(async (tx) => {
      // 0. Optimistic concurrency guard: claim the next workspace version
      // first. No row back means another writer persisted this workspace
      // after this store was hydrated; writing this snapshot would overwrite
      // that writer's rows with this request's older copy of them.
      // A concurrent claim on the same row waits for the first to commit and
      // then matches nothing, so exactly one of two racing writers wins.
      const expectedVersion = store.workspaceVersion ?? 0;
      const claimed =
        expectedVersion === 0
          ? await tx
              .insert(careerProfile)
              .values({ userId })
              .onConflictDoNothing({ target: careerProfile.userId })
              .returning({ version: careerProfile.version })
          : await tx
              .update(careerProfile)
              .set({ version: sql`${careerProfile.version} + 1` })
              .where(
                and(
                  eq(careerProfile.userId, userId),
                  eq(careerProfile.version, expectedVersion),
                ),
              )
              .returning({ version: careerProfile.version });
      const claimedRow = claimed[0];
      if (!claimedRow) {
        throw createWorkspaceConflictError();
      }
      claimedVersion = claimedRow.version;

      // 1. Upsert career profile
      if (isProfileChanged) {
        await tx
          .insert(careerProfile)
          .values({ userId, ...profileRow })
          .onConflictDoUpdate({
            target: careerProfile.userId,
            set: { ...profileRow, updatedAt: new Date() },
          });
      }

      // 2. Upsert career preferences
      if (isPreferenceChanged) {
        await tx
          .insert(careerPreference)
          .values({ userId, ...preferenceRow })
          .onConflictDoUpdate({
            target: careerPreference.userId,
            set: { ...preferenceRow, updatedAt: new Date() },
          });
      }

      // 2b. New evidence records, before the claims that reference them by
      // foreign key. They are written once and never edited, so an existing
      // row is left alone.
      if (ownEvidence.length > 0) {
        await tx
          .insert(careerEvidence)
          .values(ownEvidence.map(evidenceToRow))
          .onConflictDoNothing();
      }
      // Which evidence the changed claims cite really is this user's: the
      // insert above ignores an id that already exists, so a colliding id
      // owned by another account must not be treated as ours.
      const citedEvidenceIds = [
        ...new Set(
          changedClaims.flatMap((claim) =>
            claim.evidenceId ? [claim.evidenceId] : [],
          ),
        ),
      ];
      const ownedEvidenceRows =
        citedEvidenceIds.length > 0
          ? await tx
              .select({ id: careerEvidence.id })
              .from(careerEvidence)
              .where(
                and(
                  eq(careerEvidence.userId, userId),
                  inArray(careerEvidence.id, citedEvidenceIds),
                ),
              )
          : [];
      const persistedEvidenceIds = new Set(
        ownedEvidenceRows.map((row) => row.id),
      );
      // A claim links only to evidence this user owns: a link to a record that
      // does not exist would fail the foreign key and abort the whole save,
      // and a link to another account's record would cross users.
      const evidenceLinkFor = (evidenceId: string | null | undefined) =>
        evidenceId && persistedEvidenceIds.has(evidenceId) ? evidenceId : null;

      // 3. Upsert changed career claims
      for (const claim of changedClaims) {
        const dbStatus =
          claim.verificationStatus === "verified"
            ? "verified"
            : claim.verificationStatus === "rejected" ||
                claim.verificationStatus === "archived"
              ? "rejected"
              : claim.verificationStatus === "unverified"
                ? "unverified"
                : "pending_review";

        await tx
          .insert(careerClaim)
          .values({
            id: claim.id,
            userId,
            type: mapCategoryToDbClaimType(claim.category),
            title: claim.title,
            description: claim.description,
            content: {
              organization: claim.organization,
              location: claim.location,
              startDate: claim.startDate,
              endDate: claim.endDate,
              isCurrent: claim.isCurrent,
              skills: claim.skills,
              metrics: claim.metrics,
            },
            evidenceId: evidenceLinkFor(claim.evidenceId),
            evidenceSource: claim.evidenceId ?? "PostgreSQL Career Graph",
            confidence: claim.confidence,
            verificationStatus: dbStatus,
            version: 1,
            archived: claim.verificationStatus === "archived",
          })
          .onConflictDoUpdate({
            target: careerClaim.id,
            set: {
              title: claim.title,
              description: claim.description,
              evidenceId: evidenceLinkFor(claim.evidenceId),
              content: {
                organization: claim.organization,
                location: claim.location,
                startDate: claim.startDate,
                endDate: claim.endDate,
                isCurrent: claim.isCurrent,
                skills: claim.skills,
                metrics: claim.metrics,
              },
              verificationStatus: dbStatus,
              archived: claim.verificationStatus === "archived",
              updatedAt: new Date(),
            },
            // Collision-safe: never overwrite another account's row on an id conflict.
            setWhere: eq(careerClaim.userId, userId),
          });
      }

      // 4. Insert catalog listings not yet in PostgreSQL (one statement)
      if (unpersistedJobs.length > 0) {
        await tx
          .insert(jobListing)
          .values(unpersistedJobs.map(toJobListingRow))
          .onConflictDoNothing();
      }

      // 5. Upsert changed tailored documents (resumes and cover letters)
      for (const doc of changedDocuments) {
        const traceabilityEntry: Record<string, unknown> = {
          sourceClaimIds: doc.sourceClaimIds,
          matchedKeywords: doc.matchedKeywords ?? [],
          missingKeywords: doc.missingKeywords ?? [],
          targetRole: doc.targetRole,
          targetCompany: doc.targetCompany,
          summary: doc.summary,
          coverLetter: doc.coverLetter,
          status: doc.status,
          approvedAt: doc.approvedAt,
          aiRefined: doc.aiRefined ?? false,
        };
        const sectionsPayload: Array<Record<string, unknown>> =
          doc.statements.map((s) => ({ ...s }));
        await tx
          .insert(tailoredDocument)
          .values({
            id: doc.id,
            userId,
            jobId: doc.jobId,
            kind: doc.documentType ?? "resume",
            title: doc.title,
            locale: doc.language,
            content: doc.coverLetter ?? doc.summary,
            sections: sectionsPayload,
            evidenceTraceability: [traceabilityEntry],
            sourceSnapshotHash: doc.payloadHash,
          })
          .onConflictDoUpdate({
            target: tailoredDocument.id,
            set: {
              kind: doc.documentType ?? "resume",
              title: doc.title,
              locale: doc.language,
              content: doc.coverLetter ?? doc.summary,
              sections: sectionsPayload,
              evidenceTraceability: [traceabilityEntry],
              sourceSnapshotHash: doc.payloadHash,
            },
            setWhere: eq(tailoredDocument.userId, userId),
          });
      }

      // 6. Upsert changed applications and their receipts
      for (const app of changedApplications) {
        const sourceSnapshot: Record<string, unknown> = {
          company: app.company,
          roleTitle: app.roleTitle,
          // Match keys for inbound webhooks, normalized here in JavaScript
          // so the SQL lookup compares them exactly, independent of the
          // database locale (see findWebhookCandidateOwnersInPostgres).
          companyKey: normalizeToken(app.company),
          roleTitleKey: normalizeToken(app.roleTitle),
          sourceUrl: app.sourceUrl,
          approvedPayloadHash: app.approvedPayloadHash,
          approvedAt: app.approvedAt,
          approvedByUserId: app.approvedByUserId,
          uncertaintyReason: app.uncertaintyReason,
          followUpDueAt: app.followUpDueAt,
          interviewScheduledAt: app.interviewScheduledAt,
          offerDetails: app.offerDetails,
        };
        await tx
          .insert(jobApplication)
          .values({
            id: app.id,
            userId,
            jobId: app.jobId,
            documentId: app.tailoredDocumentId ?? undefined,
            status: app.uiStatus,
            machineState: app.internalState,
            sourceSnapshot,
            replyTracking: app.replyTracking ?? null,
            companyTokens: toMatchTokens(app.company),
            roleTitleTokens: toMatchTokens(app.roleTitle),
            notes: app.notes ?? undefined,
            submittedAt: app.submittedAt
              ? new Date(app.submittedAt)
              : undefined,
          })
          .onConflictDoUpdate({
            target: jobApplication.id,
            set: {
              // Explicit null: Drizzle skips `undefined`, which would resurrect
              // the old value from Postgres instead of persisting the clear.
              documentId: app.tailoredDocumentId ?? null,
              status: app.uiStatus,
              machineState: app.internalState,
              sourceSnapshot,
              replyTracking: app.replyTracking ?? null,
              companyTokens: toMatchTokens(app.company),
              roleTitleTokens: toMatchTokens(app.roleTitle),
              notes: app.notes ?? null,
              submittedAt: app.submittedAt ? new Date(app.submittedAt) : null,
              updatedAt: new Date(),
            },
            setWhere: eq(jobApplication.userId, userId),
          });

        if (app.receipt) {
          await tx
            .insert(submissionReceiptTable)
            .values({
              id: app.receipt.id,
              receiptId: app.receipt.id,
              applicationId: app.id,
              userId,
              jobVersion: "1",
              // The receipt's own copy: the application's document link can
              // later be cleared (ON DELETE SET NULL).
              fieldHashes: {
                payloadHash: app.receipt.payloadHash,
                ...(app.receipt.tailoredDocumentId
                  ? { tailoredDocumentId: app.receipt.tailoredDocumentId }
                  : {}),
              },
              answerHashes: [],
              confirmationEvidenceId: app.receipt.confirmationCode ?? undefined,
              verificationStatus:
                app.receipt.verificationStatus === "SUBMITTED_VERIFIED"
                  ? "verified"
                  : "unverified",
              contentHash: app.receipt.receiptHash,
              hashAlgorithm: app.receipt.hashAlgorithm,
              keyId: app.receipt.keyId,
              confirmationText: app.receipt.confirmationText,
              submittedUrl: app.receipt.submittedUrl,
              submittedAt: new Date(app.receipt.submittedAt),
            })
            // A receipt is re-issued in place when the employer's evidence
            // arrives later (confirmSubmissionWithEvidence).
            .onConflictDoUpdate({
              target: submissionReceiptTable.id,
              set: {
                verificationStatus:
                  app.receipt.verificationStatus === "SUBMITTED_VERIFIED"
                    ? "verified"
                    : "unverified",
                confirmationEvidenceId: app.receipt.confirmationCode ?? null,
                confirmationText: app.receipt.confirmationText,
                contentHash: app.receipt.receiptHash,
                hashAlgorithm: app.receipt.hashAlgorithm,
                keyId: app.receipt.keyId,
              },
              setWhere: eq(submissionReceiptTable.userId, userId),
            });
        }
      }

      // 7. Saved jobs: insert what was saved, delete what was unsaved.
      if (savedJobsAdded.length > 0) {
        await tx
          .insert(savedJob)
          .values(savedJobsAdded.map((jobId) => ({ userId, jobId })))
          .onConflictDoNothing();
      }
      if (savedJobsRemoved.length > 0) {
        await tx
          .delete(savedJob)
          .where(
            and(
              eq(savedJob.userId, userId),
              inArray(savedJob.jobId, savedJobsRemoved),
            ),
          );
      }

      // 8. Interview stories: upsert changed, delete removed (deletions
      // must persist, or removed stories resurrect on rehydrate).
      if (removedStoryIds.length > 0) {
        await tx
          .delete(interviewStory)
          .where(
            and(
              eq(interviewStory.userId, userId),
              inArray(interviewStory.id, removedStoryIds),
            ),
          );
      }
      for (const story of changedStories) {
        await tx
          .insert(interviewStory)
          .values({
            id: story.id,
            userId,
            title: story.title,
            situation: story.situation,
            task: story.task,
            action: story.action,
            result: story.result,
            sourceClaimIds: story.sourceClaimIds,
          })
          .onConflictDoUpdate({
            target: interviewStory.id,
            set: {
              title: story.title,
              situation: story.situation,
              task: story.task,
              action: story.action,
              result: story.result,
              sourceClaimIds: story.sourceClaimIds,
              updatedAt: new Date(),
            },
            setWhere: eq(interviewStory.userId, userId),
          });
      }

      // 9. Interview sessions: deletions and evictions past the cap must
      // persist so evicted sessions do not resurrect on rehydrate.
      if (removedSessionIds.length > 0) {
        await tx
          .delete(interviewSession)
          .where(
            and(
              eq(interviewSession.userId, userId),
              inArray(interviewSession.id, removedSessionIds),
            ),
          );
      }
      for (const session of changedSessions) {
        await tx
          .insert(interviewSession)
          .values({
            id: session.id,
            userId,
            applicationId: session.applicationId ?? undefined,
            jobTitle: session.jobTitle ?? undefined,
            questions: session.questions,
            answers: session.answers,
            rubricScores: session.rubricScores,
            aiFeedback: session.aiFeedback ?? undefined,
            completedAt: session.completedAt
              ? new Date(session.completedAt)
              : undefined,
          })
          .onConflictDoUpdate({
            target: interviewSession.id,
            set: {
              questions: session.questions,
              answers: session.answers,
              rubricScores: session.rubricScores,
              aiFeedback: session.aiFeedback ?? null,
              completedAt: session.completedAt
                ? new Date(session.completedAt)
                : null,
            },
            setWhere: eq(interviewSession.userId, userId),
          });
      }

      // 10. Network contacts: deletions must persist, otherwise removed
      // contacts resurrect from Postgres on rehydrate.
      if (removedContactIds.length > 0) {
        await tx
          .delete(networkContact)
          .where(
            and(
              eq(networkContact.userId, userId),
              inArray(networkContact.id, removedContactIds),
            ),
          );
      }
      for (const contact of changedContacts) {
        await tx
          .insert(networkContact)
          .values({
            id: contact.id,
            userId,
            name: contact.name,
            company: contact.company ?? undefined,
            role: contact.role ?? undefined,
            email: contact.email ?? undefined,
            relationship: contact.relationship,
            notes: contact.notes ?? undefined,
            linkedApplicationIds: contact.linkedApplicationIds,
          })
          .onConflictDoUpdate({
            target: networkContact.id,
            set: {
              name: contact.name,
              company: contact.company ?? null,
              role: contact.role ?? null,
              email: contact.email ?? null,
              relationship: contact.relationship,
              notes: contact.notes ?? null,
              linkedApplicationIds: contact.linkedApplicationIds,
              updatedAt: new Date(),
            },
            setWhere: eq(networkContact.userId, userId),
          });
      }

      // 11. Referral requests: same rationale.
      if (removedReferralIds.length > 0) {
        await tx
          .delete(referralRequest)
          .where(
            and(
              eq(referralRequest.userId, userId),
              inArray(referralRequest.id, removedReferralIds),
            ),
          );
      }
      for (const referral of changedReferrals) {
        await tx
          .insert(referralRequest)
          .values({
            id: referral.id,
            userId,
            contactId: referral.contactId,
            applicationId: referral.applicationId ?? undefined,
            status: referral.status,
            outreachDraft: referral.outreachDraft ?? undefined,
            jobTitle: referral.jobTitle ?? undefined,
            company: referral.company ?? undefined,
            sentAt: referral.sentAt ? new Date(referral.sentAt) : undefined,
            respondedAt: referral.respondedAt
              ? new Date(referral.respondedAt)
              : undefined,
          })
          .onConflictDoUpdate({
            target: referralRequest.id,
            set: {
              applicationId: referral.applicationId ?? null,
              status: referral.status,
              outreachDraft: referral.outreachDraft ?? null,
              jobTitle: referral.jobTitle ?? null,
              company: referral.company ?? null,
              sentAt: referral.sentAt ? new Date(referral.sentAt) : null,
              respondedAt: referral.respondedAt
                ? new Date(referral.respondedAt)
                : null,
              updatedAt: new Date(),
            },
            setWhere: eq(referralRequest.userId, userId),
          });
      }

      // 12. Upsert changed push devices (upsert by unique expoToken keeps one row
      // per physical device even when the local id regenerates).
      // Scope the conflict update to matching userId so a stale or racing
      // write can never reassign another account's token. last_digest_sent_at
      // is never written here: only the digest run's per-phone claim moves
      // it, so a stale workspace cannot undo a claim.
      for (const device of changedDevices) {
        await tx
          .insert(pushDevice)
          .values({
            id: device.id,
            userId,
            expoToken: device.expoToken,
            platform: device.platform,
            timeZone: device.timeZone,
            locale: device.locale,
            lastSeenAt: new Date(device.lastSeenAt),
          })
          .onConflictDoUpdate({
            target: pushDevice.expoToken,
            set: {
              platform: device.platform,
              timeZone: device.timeZone,
              locale: device.locale,
              lastSeenAt: new Date(device.lastSeenAt),
            },
            setWhere: eq(pushDevice.userId, userId),
          });
      }

      // 13. Reusable answers (they can be edited and removed): one
      // multi-row upsert of the changed ones, then delete the removed ones.
      if (changedAnswers.length > 0) {
        await tx
          .insert(reusableAnswer)
          .values(
            changedAnswers.map((answer) => ({
              id: answer.id,
              userId,
              questionPattern: answer.questionPattern,
              category: answer.questionCategory,
              answer: answer.verifiedAnswer,
              isApprovedForReuse: answer.isApprovedForReuse,
            })),
          )
          .onConflictDoUpdate({
            target: reusableAnswer.id,
            set: {
              questionPattern: sql`excluded.question_pattern`,
              category: sql`excluded.category`,
              answer: sql`excluded.answer`,
              isApprovedForReuse: sql`excluded.is_approved_for_reuse`,
              updatedAt: new Date(),
            },
            // Collision-safe: never overwrite another account's row.
            setWhere: eq(reusableAnswer.userId, userId),
          });
      }
      if (removedAnswerIds.length > 0) {
        await tx
          .delete(reusableAnswer)
          .where(
            and(
              eq(reusableAnswer.userId, userId),
              inArray(reusableAnswer.id, removedAnswerIds),
            ),
          );
      }

      // 14. Append new application timeline events; re-sending an event
      // inserts nothing.
      if (eventRows.length > 0) {
        await tx
          .insert(applicationEvent)
          .values(eventRows)
          // No target: a replayed delivery (same idempotency key under a new
          // event id) is skipped as well as a re-sent event.
          .onConflictDoNothing();
      }

      // 15. Upsert notification state (single row per user)
      if (!isNotificationChanged) {
        return;
      }
      await tx
        .insert(notificationState)
        .values({
          userId,
          digestEnabled: store.notificationState.digestEnabled,
          pushEnabled: store.notificationState.pushEnabled,
          emailEnabled: store.notificationState.emailEnabled,
          quietHoursStart: store.notificationState.quietHoursStart,
          quietHoursEnd: store.notificationState.quietHoursEnd,
          timeZone: store.notificationState.timeZone,
          locale: store.notificationState.locale,
          lastDigestSentAt: store.notificationState.lastDigestSentAt
            ? new Date(store.notificationState.lastDigestSentAt)
            : undefined,
        })
        .onConflictDoUpdate({
          target: notificationState.userId,
          set: {
            digestEnabled: store.notificationState.digestEnabled,
            pushEnabled: store.notificationState.pushEnabled,
            emailEnabled: store.notificationState.emailEnabled,
            quietHoursStart: store.notificationState.quietHoursStart,
            quietHoursEnd: store.notificationState.quietHoursEnd,
            timeZone: store.notificationState.timeZone,
            locale: store.notificationState.locale,
            // Never move the digest timestamp backwards: the digest cron
            // claims it directly in the row (outside the workspace version),
            // so a writer whose snapshot predates that claim must not undo it.
            lastDigestSentAt: store.notificationState.lastDigestSentAt
              ? sql`greatest(${notificationState.lastDigestSentAt}, excluded.last_digest_sent_at)`
              : undefined,
            updatedAt: new Date(),
          },
        });
    });
    // Only after commit: a rolled-back insert must be retried next time.
    markJobListingsPersisted(unpersistedJobs.map((job) => job.id));
    // The next write in this request builds on the version just claimed,
    // and compares against what was just written.
    store.workspaceVersion = claimedVersion;
    store.persisted = {
      ...written,
      // A saved id left out for an unknown listing stays pending.
      savedJobIds: new Set([
        ...[...persisted.savedJobIds].filter(
          (jobId) => !savedJobsRemoved.includes(jobId),
        ),
        ...savedJobsAdded,
      ]),
    };

    return {
      connected: true,
      mode: "postgres_drizzle",
      syncedClaimsCount: store.claims.length,
      syncedJobsCount: catalog.length,
      syncedApplicationsCount: store.applications.length,
      syncedAt,
    };
  } catch (err) {
    if (isWorkspaceConflictError(err)) {
      logger.warn("Workspace sync lost an optimistic version race", {
        userId,
      });
      return {
        connected: false,
        conflict: true,
        mode: "postgres_drizzle",
        syncedClaimsCount: store.claims.length,
        syncedJobsCount: catalog.length,
        syncedApplicationsCount: store.applications.length,
        syncedAt,
      };
    }
    logger.error("PostgreSQL workspace sync failed", { userId, error: err });
    return {
      connected: false,
      mode: "in_memory_fallback",
      syncedClaimsCount: store.claims.length,
      syncedJobsCount: catalog.length,
      syncedApplicationsCount: store.applications.length,
      syncedAt,
      error:
        err instanceof Error
          ? err.message
          : "PostgreSQL connection unavailable",
    };
  }
};

const SEEDED_PROFILE_FIELDS = [
  "headline",
  "summary",
  "location",
] as const satisfies readonly (keyof UserCareerStore["profile"])[];

const SEEDED_PREFERENCE_FIELDS = [
  "targetRoles",
  "locations",
  "workModes",
  "minSalary",
  "maxSalary",
  "currency",
  "seniorityLevels",
  "employmentTypes",
  "excludedCompanies",
  "excludedKeywords",
  "requireApprovalBeforeSubmit",
  "requireApprovalForProfileChanges",
  "workAuthorizationCountries",
  "requiresSponsorship",
  "automationMode",
  "autoApplyMinMatchScore",
  "dailyApplicationCap",
  "autoApplyKeywords",
] as const satisfies readonly (keyof CareerPreferences)[];

const isSameSeedValue = (value: unknown, seeded: unknown): boolean =>
  Array.isArray(value) && Array.isArray(seeded)
    ? sameStrings(value.map(String), seeded.map(String))
    : value === seeded;

/** Puts `blank`'s value back in every listed field that still equals `seeded`. */
const resetSeededFields = <T extends object, K extends keyof T>(
  target: T,
  seeded: T,
  blank: T,
  fields: readonly K[],
): void => {
  for (const field of fields) {
    if (isSameSeedValue(target[field], seeded[field])) {
      target[field] = blank[field];
    }
  }
};

/** Same members, ignoring order and duplicates. */
const sameStrings = (a: readonly string[], b: readonly string[]): boolean => {
  const left = new Set(a);
  const right = new Set(b);
  return left.size === right.size && [...left].every((item) => right.has(item));
};

export interface HydrateWorkspaceOptions {
  /** Slices to read; all of them when omitted. */
  slices?: readonly WorkspaceSlice[];
}

/** Stands in for the read of a slice nobody asked for. */
const skip = <T>(): Promise<T[]> => Promise.resolve([]);

/** Public listings, without the fictional samples outside dev and test. */
const publicCatalogConditions = (): (SQL | undefined)[] => [
  isNull(jobListing.capturedByUserId),
  isSeedDataEnabled()
    ? undefined
    : notInArray(jobListing.id, [...SEED_JOB_IDS]),
];

/**
 * Hydrates in-memory store from PostgreSQL when a database connection is
 * active. `slices` limits what is read (see `WORKSPACE_SLICES`); a store
 * hydrated with fewer than all slices is read-only.
 */
export const hydrateWorkspaceFromPostgres = async (
  userId: string,
  { slices: requestedSlices }: HydrateWorkspaceOptions = {},
): Promise<{ hydratedClaims: number; hydratedJobs: number }> => {
  const slices: ReadonlySet<WorkspaceSlice> = new Set(
    requestedSlices ?? WORKSPACE_SLICES,
  );
  if (!process.env.DATABASE_URL) {
    return { hydratedClaims: 0, hydratedJobs: 0 };
  }

  try {
    const { db } = await import("@workspace/db/server");
    const store = getUserStore(userId);

    // The workspace version is read first, on its own. Each query below runs
    // in its own snapshot, so if the version were read in the same batch, a
    // commit by a concurrent request could land after a data read but before
    // the version read: the version would count that commit while the data
    // lacks its rows, the save that follows would claim the version
    // successfully, and its delete-by-absence would remove those rows. Read
    // first, any later commit changes the version and the guarded save loses
    // the race (409) instead of deleting.
    const dbProfiles = await db
      .select()
      .from(careerProfile)
      .where(eq(careerProfile.userId, userId));

    // The remaining user-scoped reads run in parallel: this runs once per
    // request, so its latency is the slowest query rather than the sum. A
    // slice the caller did not ask for is not read at all.
    const want = (slice: WorkspaceSlice) => slices.has(slice);
    // Read once: whether this process's catalog copy is within its refresh
    // window decides both the catalog query and which cached listings count.
    const catalogFresh = isJobCatalogFresh();
    // Any slice that shows listings needs the user's own captures as
    // PostgreSQL has them and every listing the user references, exactly as
    // a full hydration loads them.
    const readsListings =
      want("catalog") ||
      want("applications") ||
      want("documents") ||
      want("savedJobs");
    /** Job ids `table` references for this user, when its slice is skipped. */
    const referencedIds = (
      slice: WorkspaceSlice,
      read: () => Promise<{ jobId: string | null }[]>,
    ): Promise<{ jobId: string | null }[]> =>
      readsListings && !want(slice) ? read() : skip();
    const [
      dbPrefs,
      dbClaims,
      dbEvidence,
      dbDocs,
      dbReceipts,
      dbApps,
      dbSavedJobs,
      dbStories,
      dbSessions,
      dbContacts,
      dbReferrals,
      dbDevices,
      dbNotificationState,
      dbReusableAnswers,
      dbApplicationEvents,
      dbCatalogJobs,
      dbOwnCapturedJobs,
      savedJobRefs,
      applicationRefs,
      documentRefs,
    ] = await Promise.all([
      db
        .select()
        .from(careerPreference)
        .where(eq(careerPreference.userId, userId)),
      want("claims")
        ? db.select().from(careerClaim).where(eq(careerClaim.userId, userId))
        : skip<typeof careerClaim.$inferSelect>(),
      want("claims")
        ? db
            .select()
            .from(careerEvidence)
            .where(eq(careerEvidence.userId, userId))
        : skip<typeof careerEvidence.$inferSelect>(),
      want("documents")
        ? db
            .select()
            .from(tailoredDocument)
            .where(eq(tailoredDocument.userId, userId))
        : skip<typeof tailoredDocument.$inferSelect>(),
      want("receipts")
        ? db
            .select()
            .from(submissionReceiptTable)
            .where(eq(submissionReceiptTable.userId, userId))
        : skip<typeof submissionReceiptTable.$inferSelect>(),
      want("applications")
        ? db
            .select()
            .from(jobApplication)
            .where(eq(jobApplication.userId, userId))
        : skip<typeof jobApplication.$inferSelect>(),
      want("savedJobs")
        ? db.select().from(savedJob).where(eq(savedJob.userId, userId))
        : skip<typeof savedJob.$inferSelect>(),
      want("interview")
        ? db
            .select()
            .from(interviewStory)
            .where(eq(interviewStory.userId, userId))
        : skip<typeof interviewStory.$inferSelect>(),
      want("interview")
        ? db
            .select()
            .from(interviewSession)
            .where(eq(interviewSession.userId, userId))
        : skip<typeof interviewSession.$inferSelect>(),
      want("network")
        ? db
            .select()
            .from(networkContact)
            .where(eq(networkContact.userId, userId))
        : skip<typeof networkContact.$inferSelect>(),
      want("network")
        ? db
            .select()
            .from(referralRequest)
            .where(eq(referralRequest.userId, userId))
        : skip<typeof referralRequest.$inferSelect>(),
      want("devices")
        ? db.select().from(pushDevice).where(eq(pushDevice.userId, userId))
        : skip<typeof pushDevice.$inferSelect>(),
      want("notifications")
        ? db
            .select()
            .from(notificationState)
            .where(eq(notificationState.userId, userId))
        : skip<typeof notificationState.$inferSelect>(),
      want("answers")
        ? db
            .select()
            .from(reusableAnswer)
            .where(eq(reusableAnswer.userId, userId))
        : skip<typeof reusableAnswer.$inferSelect>(),
      want("applications")
        ? db
            .select()
            .from(applicationEvent)
            .where(eq(applicationEvent.userId, userId))
            // created_at and id break ties deterministically.
            .orderBy(
              asc(applicationEvent.sequence),
              asc(applicationEvent.createdAt),
              asc(applicationEvent.id),
            )
        : skip<typeof applicationEvent.$inferSelect>(),
      // Full public catalog at most once per refresh window per process, and
      // only for a route that reads the catalog. Other users' captures are
      // private and never loaded.
      !want("catalog") || catalogFresh
        ? null
        : db
            .select()
            .from(jobListing)
            .where(and(...publicCatalogConditions())),
      // This user's own captures, saved or not, whenever listings are shown.
      readsListings
        ? db
            .select()
            .from(jobListing)
            .where(eq(jobListing.capturedByUserId, userId))
        : null,
      referencedIds("savedJobs", () =>
        db
          .select({ jobId: savedJob.jobId })
          .from(savedJob)
          .where(eq(savedJob.userId, userId)),
      ),
      referencedIds("applications", () =>
        db
          .select({ jobId: jobApplication.jobId })
          .from(jobApplication)
          .where(eq(jobApplication.userId, userId)),
      ),
      referencedIds("documents", () =>
        db
          .select({ jobId: tailoredDocument.jobId })
          .from(tailoredDocument)
          .where(eq(tailoredDocument.userId, userId)),
      ),
    ]);

    // Outside dev and test, what an earlier build seeded for this user is
    // not their data: recognized by fixed ids and verbatim sample text.
    const seedMarkers = isSeedDataEnabled() ? null : seedMarkersFor(userId);
    const seedRecordIds = seedMarkers?.recordIds ?? new Set<string>();
    const citesSeedRecord = (ids: readonly string[]) =>
      ids.some((id) => seedRecordIds.has(id));

    const dbProfile = dbProfiles[0];
    store.workspaceVersion = dbProfile?.version ?? 0;
    const isSeededProfile =
      seedMarkers !== null &&
      dbProfile?.headline === seedMarkers.headline &&
      dbProfile.summary === seedMarkers.summary;
    if (dbProfile) {
      store.pendingEmployerReplies = pendingReplySchema
        .array()
        .parse(dbProfile.pendingEmployerReplies ?? []);
      store.profile.headline = dbProfile.headline ?? store.profile.headline;
      store.profile.summary = dbProfile.summary ?? store.profile.summary;
      store.profile.location =
        dbProfile.locationCountry ?? store.profile.location;
      store.profile.contact = {
        phone: dbProfile.phone ?? "",
        linkedinUrl: dbProfile.linkedinUrl ?? "",
        githubUrl: dbProfile.githubUrl ?? "",
        portfolioUrl: dbProfile.portfolioUrl ?? "",
      };
      store.preferences.workAuthorizationCountries =
        dbProfile.workAuthorizations;
      store.preferences.requiresSponsorship = dbProfile.needsSponsorship;
    }

    const dbPref = dbPrefs[0];
    const isSeededPreference =
      seedMarkers !== null &&
      dbPref !== undefined &&
      sameStrings(dbPref.targetRoles, seedMarkers.targetRoles) &&
      sameStrings(dbPref.excludedCompanies, seedMarkers.excludedCompanies);
    if (dbPref) {
      store.preferences.targetRoles = dbPref.targetRoles;
      store.preferences.locations = dbPref.locations;
      // Every stored mode; rows written before `work_modes` existed fall
      // back to the single legacy `work_mode` (which never stored "any").
      const storedModes = dbPref.workModes.filter(
        (mode) => workModeSchema.safeParse(mode).success,
      );
      if (storedModes.length > 0) {
        store.preferences.workModes = storedModes;
      } else if (
        dbPref.workMode === "remote" ||
        dbPref.workMode === "hybrid" ||
        dbPref.workMode === "on-site"
      ) {
        store.preferences.workModes = [dbPref.workMode];
      }
      store.preferences.minSalary = dbPref.salaryMin ?? null;
      store.preferences.maxSalary = dbPref.salaryMax ?? null;
      store.preferences.currency = dbPref.salaryCurrency;
      store.preferences.seniorityLevels = dbPref.seniorityLevels;
      store.preferences.employmentTypes = dbPref.employmentTypes;
      store.preferences.excludedCompanies = dbPref.excludedCompanies;
      store.preferences.excludedKeywords = dbPref.excludedKeywords;
      store.preferences.requireApprovalBeforeSubmit =
        dbPref.requireApprovalBeforeSubmit;
      store.preferences.requireApprovalForProfileChanges =
        dbPref.requireApprovalForProfileChanges;
      store.preferences.automationMode = dbPref.autopilotMode;
      store.preferences.autoApplyMinMatchScore = dbPref.autoApplyMinMatchScore;
      store.preferences.dailyApplicationCap = dbPref.dailyApplicationCap;
      store.preferences.autoApplyKeywords = dbPref.autoApplyKeywords;
      store.automationPaused = dbPref.automationPaused;
    }

    if (dbClaims.length > 0) {
      store.claims = store.claims.filter((c) => !c.id.endsWith(`-${userId}`));
    }

    // Stored evidence replaces the seeded sample (same rule as the claims
    // above); anything else held in memory is kept. Newest first, as the
    // service keeps it.
    if (dbEvidence.length > 0) {
      const storedEvidence = dbEvidence
        .filter((row) => !seedRecordIds.has(row.id))
        .map(evidenceFromRow);
      const storedEvidenceIds = new Set(storedEvidence.map((item) => item.id));
      store.evidence = [
        ...storedEvidence,
        ...store.evidence.filter(
          (item) =>
            !storedEvidenceIds.has(item.id) && !item.id.endsWith(`-${userId}`),
        ),
      ].sort((a, b) => b.importedAt.localeCompare(a.importedAt));
    }

    // A seeded row the user later edited keeps their edits: only fields
    // still holding the seeded value fall back to the empty default, so a
    // later sync rewrites the invented values and nothing else.
    if (seedMarkers && (isSeededProfile || isSeededPreference)) {
      const blank = createFreshUserStore(userId);
      if (isSeededProfile) {
        resetSeededFields(
          store.profile,
          seedMarkers.profile,
          blank.profile,
          SEEDED_PROFILE_FIELDS,
        );
      }
      resetSeededFields(
        store.preferences,
        seedMarkers.preferences,
        blank.preferences,
        SEEDED_PREFERENCE_FIELDS,
      );
    }

    const existingClaimIds = new Set(store.claims.map((c) => c.id));
    let hydratedClaims = 0;
    for (const row of dbClaims) {
      if (
        seedRecordIds.has(row.id) ||
        (row.evidenceId !== null && seedRecordIds.has(row.evidenceId))
      ) {
        continue;
      }
      if (!existingClaimIds.has(row.id)) {
        const contentObj = row.content ?? {};
        store.claims.push({
          id: row.id,
          userId,
          profileId: store.profile.id,
          evidenceId: row.evidenceId ?? null,
          category: mapDbTypeToCategory(row.type),
          title: row.title,
          organization:
            typeof contentObj.organization === "string"
              ? contentObj.organization
              : null,
          location:
            typeof contentObj.location === "string"
              ? contentObj.location
              : null,
          startDate:
            typeof contentObj.startDate === "string"
              ? contentObj.startDate
              : null,
          endDate:
            typeof contentObj.endDate === "string" ? contentObj.endDate : null,
          isCurrent: Boolean(contentObj.isCurrent),
          description: row.description ?? "",
          skills: Array.isArray(contentObj.skills)
            ? contentObj.skills.filter(
                (s): s is string => typeof s === "string",
              )
            : [],
          metrics: Array.isArray(contentObj.metrics)
            ? contentObj.metrics.filter(
                (m): m is string => typeof m === "string",
              )
            : [],
          verificationStatus: row.archived
            ? "archived"
            : row.verificationStatus === "verified"
              ? "verified"
              : row.verificationStatus === "rejected"
                ? "rejected"
                : row.verificationStatus === "unverified"
                  ? "unverified"
                  : "pending_review",
          confidence: row.confidence,
          conflictWithClaimId: null,
          conflictDetails: null,
          updatedAt: row.updatedAt.toISOString(),
        });
        hydratedClaims++;
      }
    }

    // Listings this user references (saved, applied to, tailored for) are
    // always loaded, even between full catalog refreshes, so the user's own
    // jobs never go missing from a fresh instance.
    const catalogRows = [
      ...(dbCatalogJobs ?? []),
      ...(dbOwnCapturedJobs ?? []),
    ];
    // This user's captures as PostgreSQL has them now: one erased or removed
    // through another instance leaves this process's catalog too. Only when
    // they were read: an unread slice says nothing about them.
    // Like merging, reconciling the process catalog is left to catalog reads.
    if (dbOwnCapturedJobs && want("catalog")) {
      dropCapturedListingsFromProcess(userId, {
        keepIds: new Set(dbOwnCapturedJobs.map((row) => row.id)),
        onlyPersisted: true,
      });
    }
    // Cached listings count as loaded only while the catalog copy is fresh
    // or was just re-read. A route that skips the catalog after the window
    // expired re-reads the listings it references, as a full read would.
    const trustCachedListings = catalogFresh || want("catalog");
    const knownJobIds = new Set([
      ...(trustCachedListings
        ? getGlobalJobCatalog().map((job) => job.id)
        : []),
      ...catalogRows.map((row) => row.id),
    ]);
    const missingJobIds = [
      ...new Set([
        ...dbSavedJobs.map((row) => row.jobId),
        ...dbApps.map((row) => row.jobId),
        ...dbDocs.flatMap((row) => (row.jobId ? [row.jobId] : [])),
        ...[...savedJobRefs, ...applicationRefs, ...documentRefs].flatMap(
          (row) => (row.jobId ? [row.jobId] : []),
        ),
      ]),
    ].filter((jobId) => !knownJobIds.has(jobId));
    const referencedRows =
      missingJobIds.length > 0
        ? await db
            .select()
            .from(jobListing)
            .where(inArray(jobListing.id, missingJobIds))
        : [];
    // References resolve by primary key against what the process held and
    // what was just read, captured before the merge: the process catalog
    // keeps one listing per external id, so merging may evict a listing
    // this request still refers to.
    const readListings = [...catalogRows, ...referencedRows].map(
      toRawJobListing,
    );
    const jobMap = new Map([
      ...getGlobalJobCatalog().map((j) => [j.id, j] as const),
      ...readListings.map((job) => [job.id, job] as const),
    ]);
    // Only a read of the catalog itself updates the process catalog. A route
    // that skips it uses what it read for this request alone, so it can never
    // overwrite what a concurrent full refresh just loaded.
    const hydratedJobs = want("catalog")
      ? mergePersistedJobListings(readListings)
      : readListings.length;
    if (dbCatalogJobs) {
      markJobCatalogRefreshed();
    }

    const existingDocIds = new Set(store.tailoredDocuments.map((d) => d.id));

    for (const row of dbDocs) {
      if (existingDocIds.has(row.id)) continue;
      const traceMeta = row.evidenceTraceability[0] ?? {};
      const parsedStatements = row.sections
        .map((sectionItem) => tailoredStatementSchema.safeParse(sectionItem))
        .filter((res) => res.success)
        .map((res) => res.data);
      // A document written from sample claims repeats their invented facts.
      if (
        citesSeedRecord(readStringArray(traceMeta.sourceClaimIds)) ||
        parsedStatements.some((statement) =>
          citesSeedRecord(statement.sourceClaimIds),
        )
      ) {
        continue;
      }
      const job = row.jobId ? jobMap.get(row.jobId) : undefined;
      const documentType: TailoredDocumentItem["documentType"] =
        row.kind === "cover_letter" ? "cover_letter" : "resume";

      store.tailoredDocuments.push({
        id: row.id,
        userId: row.userId,
        jobId: row.jobId ?? "",
        title: row.title,
        language: parseDocLanguage(row.locale),
        targetRole:
          typeof traceMeta.targetRole === "string"
            ? traceMeta.targetRole
            : (job?.title ?? row.title),
        targetCompany:
          typeof traceMeta.targetCompany === "string"
            ? traceMeta.targetCompany
            : (job?.company ?? "Company"),
        documentType,
        summary:
          typeof traceMeta.summary === "string"
            ? traceMeta.summary
            : row.content,
        statements: parsedStatements,
        coverLetter:
          typeof traceMeta.coverLetter === "string"
            ? traceMeta.coverLetter
            : documentType === "cover_letter"
              ? row.content
              : null,
        sourceClaimIds: readStringArray(traceMeta.sourceClaimIds),
        matchedKeywords: readStringArray(traceMeta.matchedKeywords),
        missingKeywords: readStringArray(traceMeta.missingKeywords),
        unsupportedClaimCount: 0,
        validationPassed: true,
        payloadHash: row.sourceSnapshotHash,
        status: parseDocStatus(traceMeta.status),
        approvedAt:
          typeof traceMeta.approvedAt === "string"
            ? traceMeta.approvedAt
            : null,
        updatedAt: row.createdAt.toISOString(),
        aiRefined: traceMeta.aiRefined === true,
      });
    }

    const receiptByAppId = new Map(dbReceipts.map((r) => [r.applicationId, r]));

    const existingAppIds = new Set(store.applications.map((a) => a.id));

    for (const row of dbApps) {
      if (existingAppIds.has(row.id)) continue;
      const parsedStatus = applicationUiStatusSchema.safeParse(row.status);
      const parsedState = applicationInternalStateSchema.safeParse(
        row.machineState,
      );
      const job = jobMap.get(row.jobId);
      const dbReceipt = receiptByAppId.get(row.id);
      const snap = row.sourceSnapshot ?? {};
      const replyTracking = applicationItemSchema.shape.replyTracking.parse(
        row.replyTracking ?? undefined,
      );
      const parsedOffer = applicationItemSchema.shape.offerDetails.safeParse(
        snap.offerDetails ?? null,
      );

      store.applications.push({
        id: row.id,
        userId,
        jobId: row.jobId,
        tailoredDocumentId: row.documentId ?? null,
        company: readNullableString(snap.company) ?? job?.company ?? "Company",
        roleTitle: readNullableString(snap.roleTitle) ?? job?.title ?? "Role",
        sourceUrl: readNullableString(snap.sourceUrl) ?? job?.sourceUrl ?? "",
        uiStatus: parsedStatus.success ? parsedStatus.data : "Saved",
        internalState: parsedState.success ? parsedState.data : "SAVED",
        approvedPayloadHash: readNullableString(snap.approvedPayloadHash),
        approvedAt: readNullableString(snap.approvedAt),
        approvedByUserId: readNullableString(snap.approvedByUserId),
        submittedAt: row.submittedAt ? row.submittedAt.toISOString() : null,
        uncertaintyReason: readNullableString(snap.uncertaintyReason),
        followUpDueAt: readNullableString(snap.followUpDueAt),
        interviewScheduledAt: readNullableString(snap.interviewScheduledAt),
        offerDetails: parsedOffer.success ? parsedOffer.data : null,
        notes: row.notes ?? null,
        receipt: dbReceipt
          ? {
              id: dbReceipt.id,
              applicationId: row.id,
              userId,
              jobId: row.jobId,
              tailoredDocumentId:
                dbReceipt.fieldHashes.tailoredDocumentId ??
                row.documentId ??
                null,
              verificationStatus:
                dbReceipt.verificationStatus === "verified"
                  ? "SUBMITTED_VERIFIED"
                  : "SUBMITTED_UNVERIFIED",
              confirmationCode: dbReceipt.confirmationEvidenceId ?? null,
              // Verbatim; rows from before these columns fall back as before.
              confirmationText: dbReceipt.confirmationText ?? null,
              submittedUrl: dbReceipt.submittedUrl ?? job?.sourceUrl ?? null,
              payloadHash: dbReceipt.fieldHashes.payloadHash ?? "",
              receiptHash: dbReceipt.contentHash,
              hashAlgorithm:
                dbReceipt.hashAlgorithm === "hmac-sha256"
                  ? "hmac-sha256"
                  : "sha256",
              keyId: dbReceipt.keyId ?? null,
              submittedAt: dbReceipt.submittedAt.toISOString(),
            }
          : null,
        events: [],
        replyTracking,
        updatedAt: row.updatedAt.toISOString(),
      });
    }

    // Timeline events, newest first like the in-memory list (rows arrive
    // oldest first by sequence). The database copy is authoritative: this
    // runs at the start of a request, before anything is appended.
    const eventsByApplication = new Map<
      string,
      UserCareerStore["applications"][number]["events"]
    >();
    for (const row of dbApplicationEvents) {
      const events = eventsByApplication.get(row.applicationId) ?? [];
      events.unshift({
        id: row.id,
        applicationId: row.applicationId,
        fromState: row.fromStatus === "" ? null : row.fromStatus,
        toState: row.toStatus,
        actor: row.actor,
        reason: row.reason ?? "",
        createdAt: row.createdAt.toISOString(),
        ...(row.idempotencyKey !== null && {
          idempotencyKey: row.idempotencyKey,
        }),
      });
      eventsByApplication.set(row.applicationId, events);
    }
    for (const application of store.applications) {
      const events = eventsByApplication.get(application.id);
      if (events) {
        application.events = events;
      }
    }

    // Reusable answers: the database copy replaces any seeded answers.
    const ownReusableAnswers = dbReusableAnswers.filter(
      (row) => !seedRecordIds.has(row.id),
    );
    if (ownReusableAnswers.length > 0) {
      store.reusableAnswers = ownReusableAnswers.map((row) => ({
        id: row.id,
        userId,
        questionCategory: row.category,
        questionPattern: row.questionPattern,
        verifiedAnswer: row.answer,
        isApprovedForReuse: row.isApprovedForReuse,
        updatedAt: row.updatedAt.toISOString(),
      }));
    }

    for (const row of dbSavedJobs) {
      store.savedJobIds.add(row.jobId);
    }

    // P1 wave: interview prep, networking, notification state
    const existingStoryIds = new Set(store.interviewStories.map((s) => s.id));
    for (const row of dbStories) {
      if (existingStoryIds.has(row.id)) continue;
      if (citesSeedRecord(readStringArray(row.sourceClaimIds))) continue;
      store.interviewStories.push({
        id: row.id,
        userId,
        title: row.title,
        situation: row.situation,
        task: row.task,
        action: row.action,
        result: row.result,
        sourceClaimIds: readStringArray(row.sourceClaimIds),
        updatedAt: row.updatedAt.toISOString(),
        createdAt: row.createdAt.toISOString(),
      });
    }

    const existingSessionIds = new Set(
      store.interviewSessions.map((s) => s.id),
    );
    for (const row of dbSessions) {
      if (existingSessionIds.has(row.id)) continue;
      store.interviewSessions.push({
        id: row.id,
        userId,
        applicationId: row.applicationId ?? null,
        jobTitle: row.jobTitle ?? null,
        questions: readStringArray(row.questions),
        answers: (Array.isArray(row.answers) ? row.answers : []).filter(
          (a): a is { question: string; answer: string } =>
            typeof a?.question === "string" && typeof a?.answer === "string",
        ),
        rubricScores: {
          starCompleteness: row.rubricScores?.starCompleteness ?? 0,
          specificity: row.rubricScores?.specificity ?? 0,
          structure: row.rubricScores?.structure ?? 0,
        },
        aiFeedback: row.aiFeedback ?? null,
        completedAt: row.completedAt ? row.completedAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
      });
    }

    const existingContactIds = new Set(store.contacts.map((c) => c.id));
    for (const row of dbContacts) {
      if (existingContactIds.has(row.id)) continue;
      store.contacts.push({
        id: row.id,
        userId,
        name: row.name,
        company: row.company ?? null,
        role: row.role ?? null,
        email: row.email ?? null,
        relationship: row.relationship,
        notes: row.notes ?? null,
        linkedApplicationIds: readStringArray(row.linkedApplicationIds),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      });
    }

    const existingReferralIds = new Set(store.referrals.map((r) => r.id));
    for (const row of dbReferrals) {
      if (existingReferralIds.has(row.id)) continue;
      store.referrals.push({
        id: row.id,
        userId,
        contactId: row.contactId,
        applicationId: row.applicationId ?? null,
        status: row.status,
        outreachDraft: row.outreachDraft ?? null,
        jobTitle: row.jobTitle ?? null,
        company: row.company ?? null,
        sentAt: row.sentAt ? row.sentAt.toISOString() : null,
        respondedAt: row.respondedAt ? row.respondedAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      });
    }

    const knownTokens = new Set(store.pushDevices.map((d) => d.expoToken));
    for (const row of dbDevices) {
      if (knownTokens.has(row.expoToken)) continue;
      store.pushDevices.push({
        id: row.id,
        userId,
        expoToken: row.expoToken,
        platform: row.platform,
        timeZone: readTimeZone(row.timeZone),
        locale: readNotificationLocale(row.locale),
        lastDigestSentAt: row.lastDigestSentAt?.toISOString() ?? null,
        lastSeenAt: row.lastSeenAt.toISOString(),
      });
    }

    const dbNotif = dbNotificationState[0];
    if (dbNotif) {
      // A PUT that landed pre-hydration already mutated the in-memory state;
      // clobbering it here would silently revert the saved change. Only adopt
      // the DB row when in-memory notification state has not been dirtied.
      if (!store.notificationStateDirty) {
        store.notificationState = {
          userId,
          digestEnabled: dbNotif.digestEnabled,
          pushEnabled: dbNotif.pushEnabled,
          emailEnabled: dbNotif.emailEnabled,
          quietHoursStart: dbNotif.quietHoursStart,
          quietHoursEnd: dbNotif.quietHoursEnd,
          // Unknown stored values fall back to UTC and English.
          timeZone: readTimeZone(dbNotif.timeZone),
          locale: readNotificationLocale(dbNotif.locale),
          lastDigestSentAt: dbNotif.lastDigestSentAt
            ? dbNotif.lastDigestSentAt.toISOString()
            : null,
        };
      }
    }

    // What PostgreSQL holds, for the next sync to compare against. A field
    // hydration rewrote (seed reset, unsaved notification change) or an
    // item the store held before hydration counts as changed.
    const isSeedReset =
      seedMarkers !== null && (isSeededProfile || isSeededPreference);
    const loaded = snapshotWorkspace(store, userId);
    const rowIds = (rows: readonly { id: string }[]) => rows.map(byId);
    const none = new Set<string>();
    store.persisted = {
      profile: dbProfile && !isSeedReset ? loaded.profile : null,
      preferences: dbPref && !isSeedReset ? loaded.preferences : null,
      notificationState:
        dbNotif && !store.notificationStateDirty
          ? loaded.notificationState
          : null,
      claims: persistedCopyOf(
        rowIds(dbClaims),
        loaded.claims,
        existingClaimIds,
      ),
      evidenceIds: new Set(rowIds(dbEvidence)),
      documents: persistedCopyOf(
        rowIds(dbDocs),
        loaded.documents,
        existingDocIds,
      ),
      applications: persistedCopyOf(
        rowIds(dbApps),
        loaded.applications,
        existingAppIds,
      ),
      eventIds: new Set(rowIds(dbApplicationEvents)),
      savedJobIds: new Set(dbSavedJobs.map((row) => row.jobId)),
      // Rows hydration skipped (seeded samples) are not the store's to
      // delete: removing them is an owner decision (#341).
      interviewStories: persistedCopyOf(
        rowIds(
          dbStories.filter(
            (row) => !citesSeedRecord(readStringArray(row.sourceClaimIds)),
          ),
        ),
        loaded.interviewStories,
        existingStoryIds,
      ),
      interviewSessions: persistedCopyOf(
        rowIds(dbSessions),
        loaded.interviewSessions,
        existingSessionIds,
      ),
      contacts: persistedCopyOf(
        rowIds(dbContacts),
        loaded.contacts,
        existingContactIds,
      ),
      referrals: persistedCopyOf(
        rowIds(dbReferrals),
        loaded.referrals,
        existingReferralIds,
      ),
      pushDevices: persistedCopyOf(
        dbDevices.map((row) => row.expoToken),
        loaded.pushDevices,
        knownTokens,
      ),
      reusableAnswers: persistedCopyOf(
        rowIds(ownReusableAnswers),
        loaded.reusableAnswers,
        none,
      ),
    };

    store.postgresHydrated = true;
    store.hydratedSlices =
      slices.size < WORKSPACE_SLICES.length ? slices : undefined;
    return { hydratedClaims, hydratedJobs };
  } catch (error) {
    // Leave `store.postgresHydrated` unset: the next sync retries hydration
    // so the saved-jobs full-replace never runs against an unhydrated store.
    logger.warn("Workspace hydration from PostgreSQL failed", {
      userId,
      error,
    });
    return { hydratedClaims: 0, hydratedJobs: 0 };
  }
};

/**
 * Checks whether an Expo push token is already registered in PostgreSQL and
 * returns its owning userId (or null when unregistered / DB inactive).
 */
export const findPushTokenOwnerInPostgres = async (
  expoToken: string,
): Promise<string | null> => {
  if (!process.env.DATABASE_URL) {
    return null;
  }

  try {
    const { db } = await import("@workspace/db/server");
    const rows = await db
      .select({ userId: pushDevice.userId })
      .from(pushDevice)
      .where(eq(pushDevice.expoToken, expoToken))
      .limit(1);
    return rows[0]?.userId ?? null;
  } catch (error) {
    logger.warn("findPushTokenOwnerInPostgres failed", { error });
    return null;
  }
};

/**
 * Durability gate for mutating endpoints: runs the workspace sync and fails
 * closed (503) when PostgreSQL is configured (`DATABASE_URL` set) but the
 * write could not be persisted. Without this, a sync failure would silently
 * return 200 while the mutation lives only in process memory and is lost on
 * restart. In the in-memory dev/test mode (no `DATABASE_URL`) this resolves
 * normally — the fallback is intentional there, not a failure.
 */
export const requireDurableSync = async (userId: string): Promise<void> => {
  const summary = await syncUserWorkspaceWithPostgres(userId);
  if (summary.conflict) {
    throw new HttpException(HttpStatusCode.CONFLICT, {
      code: WORKSPACE_CONFLICT_CODE,
      message:
        "Your workspace changed on another device or tab. Refresh and try again.",
    });
  }
  if (!summary.connected && process.env.DATABASE_URL) {
    throw new HttpException(HttpStatusCode.SERVICE_UNAVAILABLE, {
      code: "error.persistenceUnavailable",
      message:
        "Your change was received but could not be saved durably. Please try again in a moment.",
    });
  }
};

/** Upper bound on workspaces one inbound webhook may inspect. */
export const MAX_WEBHOOK_CANDIDATE_OWNERS = 5;

/** Page size for scanning application rows written before the match keys. */
export const LEGACY_WEBHOOK_SCAN_PAGE_SIZE = 500;

/**
 * Most legacy rows one webhook lookup reads. Past this budget the lookup is
 * deferred with a retryable 503 instead of acknowledging an incomplete
 * search; the daily backfill shrinks the legacy set between retries.
 */
export const MAX_LEGACY_WEBHOOK_SCAN_ROWS = 5000;

/** Legacy rows the daily backfill keys per run. */
export const LEGACY_BACKFILL_ROWS_PER_RUN = 5000;

/** Company and title as the in-memory application carries them. */
const legacyCompanySql = sql<string>`coalesce(${jobApplication.sourceSnapshot}->>'company', ${jobListing.companyName})`;
const legacyTitleSql = sql<string>`coalesce(${jobApplication.sourceSnapshot}->>'roleTitle', ${jobListing.title})`;
const isLegacyRowSql = sql`${jobApplication.companyTokens} is null`;

interface LegacyApplicationRow {
  id: string;
  userId: string;
  company: string;
  title: string;
}

const readLegacyApplicationPage = async (
  afterId: string | undefined,
  pageSize: number,
): Promise<LegacyApplicationRow[]> => {
  const { db } = await import("@workspace/db/server");
  return db
    .select({
      id: jobApplication.id,
      userId: jobApplication.userId,
      company: legacyCompanySql,
      title: legacyTitleSql,
    })
    .from(jobApplication)
    .innerJoin(jobListing, eq(jobListing.id, jobApplication.jobId))
    .where(
      and(
        isLegacyRowSql,
        afterId === undefined ? undefined : gt(jobApplication.id, afterId),
      ),
    )
    .orderBy(asc(jobApplication.id))
    .limit(pageSize);
};

/**
 * Writes JavaScript-normalized match keys onto legacy rows. Conditional per
 * row: only a row that is still unkeyed and whose company and title still
 * equal what was read is updated, so a concurrent sync that rewrote the
 * snapshot (with its own, fresher keys) is never overwritten. Returns the
 * number of rows updated.
 */
export const applyWebhookMatchKeyBackfill = async (
  rows: Pick<LegacyApplicationRow, "id" | "company" | "title">[],
): Promise<number> => {
  if (rows.length === 0) {
    return 0;
  }
  const { db } = await import("@workspace/db/server");
  const values = sql.join(
    rows.map(
      (row) =>
        sql`(${row.id}, ${row.company}, ${row.title}, ${toMatchTokens(row.company).join(" ")}, ${toMatchTokens(row.title).join(" ")})`,
    ),
    sql`, `,
  );
  const updated = await db.execute<{ id: string }>(
    sql`update ${jobApplication} as ja
        set company_tokens = array_remove(string_to_array(v.company_tokens, ' '), ''),
            role_title_tokens = array_remove(string_to_array(v.role_title_tokens, ' '), '')
        from (values ${values}) as v(id, company, title, company_tokens, role_title_tokens), ${jobListing} as jl
        where ja.id = v.id
          and jl.id = ja.job_id
          and ja.company_tokens is null
          and coalesce(ja.source_snapshot->>'company', jl.company_name) = v.company
          and coalesce(ja.source_snapshot->>'roleTitle', jl.title) = v.title
        returning ja.id`,
  );
  return updated.length;
};

/**
 * Background job (daily cron): keys up to `maxRows` legacy application rows
 * so webhook lookups can use the exact keyed path. Bounded per run.
 */
export const backfillLegacyWebhookMatchKeys = async ({
  maxRows = LEGACY_BACKFILL_ROWS_PER_RUN,
  pageSize = LEGACY_WEBHOOK_SCAN_PAGE_SIZE,
}: { maxRows?: number; pageSize?: number } = {}): Promise<{
  scanned: number;
  updated: number;
}> => {
  if (!process.env.DATABASE_URL) {
    return { scanned: 0, updated: 0 };
  }
  let scanned = 0;
  let updated = 0;
  let afterId: string | undefined;
  while (scanned < maxRows) {
    const page = await readLegacyApplicationPage(
      afterId,
      Math.min(pageSize, maxRows - scanned),
    );
    if (page.length === 0) {
      break;
    }
    scanned += page.length;
    updated += await applyWebhookMatchKeyBackfill(page);
    afterId = page.at(-1)?.id;
  }
  return { scanned, updated };
};

/**
 * Same rule as `hintMatchesApplicationField`, on word sets: the field's
 * words contain the hint's or are contained in them, and an empty field
 * never matches. `@>` and `<@` on `text[]` can use the GIN indexes.
 */
const matchesAnyHintSql = (field: SQL, hints: string[][]): SQL =>
  sql`(cardinality(${field}) > 0 and (${sql.join(
    hints.map((hint) => {
      const words = sql`array[${sql.join(
        hint.map((token) => sql`${token}`),
        sql`, `,
      )}]::text[]`;
      return sql`${field} @> ${words} or ${field} <@ ${words}`;
    }),
    sql` or `,
  )}))`;

const matchesAnyHint = (rawField: string, hints: string[][]): boolean => {
  const field = toMatchTokens(rawField);
  return hints.some((hint) => matchTokenSetsOverlapFully(field, hint));
};

/** An earlier signed employer record identified a verified account, and that candidate chose the role. */
export async function findMappedGreenhouseApplication(
  organizationId: string,
  nativeId: string,
) {
  const { db } = await import("@workspace/db/server");
  const association = sql`${jobApplication.replyTracking}->'association'`;
  const matches = await db
    .select({ id: jobApplication.id, ownerId: jobApplication.userId })
    .from(jobApplication)
    .where(
      and(
        sql`${association}->>'provider' = 'greenhouse'`,
        sql`${association}->>'verifiedOrganizationId' = ${organizationId}`,
        sql`${association}->>'externalId' = ${nativeId}`,
      ),
    )
    .limit(2);
  return matches.length === 1 ? matches[0] : undefined;
}

export async function findVerifiedWebhookRecipient(
  emails: string[],
): Promise<string | undefined> {
  if (!emails.length) return undefined;
  const { db } = await import("@workspace/db/server");
  const owners = await db
    .select({ id: user.id })
    .from(user)
    .where(
      and(
        eq(user.emailVerified, true),
        inArray(sql`lower(${user.email})`, emails),
      ),
    )
    .limit(2);
  return owners.length === 1 ? owners[0]?.id : undefined;
}

/**
 * Owners whose applications could be the target of an inbound ATS webhook,
 * which carries no session. An explicit application id resolves to its one
 * owner. Otherwise every owner with an application whose company AND title
 * both match a hint is returned, using the same rule as the in-memory
 * matcher: after `normalizeToken`, either string contains the other and an
 * empty value never matches. The caller re-checks each owner inside that
 * owner's workspace. At most `MAX_WEBHOOK_CANDIDATE_OWNERS + 1` ids come
 * back, so the caller can tell "too many to attribute" from "at the cap".
 */
export const findWebhookCandidateOwnersInPostgres = async (
  input: {
    applicationId?: string;
    companies: string[];
    titles: string[];
  },
  {
    legacyPageSize = LEGACY_WEBHOOK_SCAN_PAGE_SIZE,
    maxLegacyRows = MAX_LEGACY_WEBHOOK_SCAN_ROWS,
  }: { legacyPageSize?: number; maxLegacyRows?: number } = {},
): Promise<string[]> => {
  const { db } = await import("@workspace/db/server");

  if (input.applicationId) {
    const rows = await db
      .select({ userId: jobApplication.userId })
      .from(jobApplication)
      .where(eq(jobApplication.id, input.applicationId))
      .limit(1);
    return rows.map((row) => row.userId);
  }

  const companies = input.companies
    .map(toMatchTokens)
    .filter((tokens) => tokens.length > 0);
  const titles = input.titles
    .map(toMatchTokens)
    .filter((tokens) => tokens.length > 0);
  if (companies.length === 0 || titles.length === 0) {
    return [];
  }

  // Rows with stored words: words and hints went through the same
  // `toMatchTokens`, so array containment matches what the in-memory matcher
  // would, whatever the database locale, and can use the GIN indexes.
  const keyed = await db
    .selectDistinct({ userId: jobApplication.userId })
    .from(jobApplication)
    .where(
      and(
        matchesAnyHintSql(sql`${jobApplication.companyTokens}`, companies),
        matchesAnyHintSql(sql`${jobApplication.roleTitleTokens}`, titles),
      ),
    )
    .limit(MAX_WEBHOOK_CANDIDATE_OWNERS + 1);

  const owners = new Set(keyed.map((row) => row.userId));

  // Rows written before the keys existed are compared in JavaScript (SQL
  // lower-casing and character classes depend on the database locale).
  // Read-only and bounded: the daily backfill keys these rows, and the scan
  // stops as soon as the answer is known to be "too many owners".
  let afterId: string | undefined;
  let scanned = 0;
  while (owners.size <= MAX_WEBHOOK_CANDIDATE_OWNERS) {
    const page = await readLegacyApplicationPage(afterId, legacyPageSize);
    scanned += page.length;
    for (const row of page) {
      if (
        matchesAnyHint(row.company, companies) &&
        matchesAnyHint(row.title, titles)
      ) {
        owners.add(row.userId);
      }
    }
    if (page.length < legacyPageSize) {
      break;
    }
    afterId = page.at(-1)?.id;
    if (scanned >= maxLegacyRows) {
      // A full last page does not prove more rows exist: check one more
      // before deferring, so a scan that ended exactly on the budget is
      // still treated as complete.
      const remaining = await readLegacyApplicationPage(afterId, 1);
      if (remaining.length === 0) {
        break;
      }
      // An incomplete search must not be acknowledged as "no match": the
      // provider retries on 503, by when the backfill has made progress.
      logger.warn("Webhook lookup deferred: legacy scan budget exhausted", {
        scanned,
      });
      throw new HttpException(HttpStatusCode.SERVICE_UNAVAILABLE, {
        code: "error.webhookLookupDeferred",
        message:
          "The application lookup is still indexing older applications. Retry later.",
      });
    }
  }

  return [...owners].slice(0, MAX_WEBHOOK_CANDIDATE_OWNERS + 1);
};
