import { and, eq, notInArray } from "@workspace/db";
import {
  careerClaim,
  careerPreference,
  careerProfile,
  jobApplication,
  jobListing,
  savedJob,
  submissionReceiptTable,
  tailoredDocument,
} from "@workspace/db/schema";
import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";
import { logger } from "@workspace/shared/logger";

import {
  applicationInternalStateSchema,
  applicationUiStatusSchema,
  tailoredStatementSchema,
} from "../../schema/nextjob";
import {
  computeJobFingerprint,
  getGlobalJobCatalog,
  getUserStore,
  upsertGlobalJobListings,
} from "./store";

import type {
  CareerClaimItem,
  RawJobListing,
  TailoredDocumentItem,
} from "./store";
import type { CareerClaimType } from "@workspace/db/schema";

const readStringArray = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];

const parseDocLanguage = (locale: string): TailoredDocumentItem["language"] =>
  locale === "ar" || locale === "es" ? locale : "en";

const parseDocStatus = (value: unknown): TailoredDocumentItem["status"] =>
  value === "draft" || value === "approved" || value === "exported"
    ? value
    : "pending_review";

export interface PostgresSyncSummary {
  connected: boolean;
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

/**
 * Synchronizes the user's in-memory NextJob workspace and global job catalog
 * with PostgreSQL via Drizzle ORM (`@workspace/db/server`) when `DATABASE_URL` is configured.
 * Gracefully falls back to in-memory state in test or offline environments.
 */
export const syncUserWorkspaceWithPostgres = async (
  userId: string,
): Promise<PostgresSyncSummary> => {
  const store = getUserStore(userId);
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

    // Atomic durability: every step commits together or rolls back
    // together — a mid-sync failure must never leave half-persisted state
    // behind (the 503 gate then makes the retry fully idempotent).
    await db.transaction(async (tx) => {
      // 1. Upsert career profile
      await tx
        .insert(careerProfile)
        .values({
          userId,
          headline: store.profile.headline,
          summary: store.profile.summary,
          locationCountry: store.profile.location,
          workAuthorizations: store.preferences.workAuthorizationCountries,
          needsSponsorship: store.preferences.requiresSponsorship,
          automationMode: store.preferences.requireApprovalBeforeSubmit
            ? "approve_and_apply"
            : "assist",
        })
        .onConflictDoUpdate({
          target: careerProfile.userId,
          set: {
            headline: store.profile.headline,
            summary: store.profile.summary,
            locationCountry: store.profile.location,
            workAuthorizations: store.preferences.workAuthorizationCountries,
            needsSponsorship: store.preferences.requiresSponsorship,
            automationMode: store.preferences.requireApprovalBeforeSubmit
              ? "approve_and_apply"
              : "assist",
            updatedAt: new Date(),
          },
        });

      // 2. Upsert career preferences
      await tx
        .insert(careerPreference)
        .values({
          userId,
          targetRoles: store.preferences.targetRoles,
          locations: store.preferences.locations,
          workMode: store.preferences.workModes[0] ?? "remote",
          salaryMin: store.preferences.minSalary,
          salaryMax: store.preferences.maxSalary ?? undefined,
          salaryCurrency: store.preferences.currency,
          seniorityLevels: store.preferences.seniorityLevels,
          employmentTypes: store.preferences.employmentTypes,
          excludedCompanies: store.preferences.excludedCompanies,
          excludedKeywords: store.preferences.excludedKeywords,
        })
        .onConflictDoUpdate({
          target: careerPreference.userId,
          set: {
            targetRoles: store.preferences.targetRoles,
            locations: store.preferences.locations,
            workMode: store.preferences.workModes[0] ?? "remote",
            salaryMin: store.preferences.minSalary,
            salaryMax: store.preferences.maxSalary ?? undefined,
            salaryCurrency: store.preferences.currency,
            seniorityLevels: store.preferences.seniorityLevels,
            employmentTypes: store.preferences.employmentTypes,
            excludedCompanies: store.preferences.excludedCompanies,
            excludedKeywords: store.preferences.excludedKeywords,
            updatedAt: new Date(),
          },
        });

      // 3. Upsert career claims
      for (const claim of store.claims) {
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
          });
      }

      // 4. Upsert global job listings
      for (const job of catalog) {
        await tx
          .insert(jobListing)
          .values({
            id: job.id,
            sourceName: job.sourceName,
            externalId: job.externalId,
            fingerprint: computeJobFingerprint(
              job.company,
              job.title,
              job.location,
            ),
            title: job.title,
            companyName: job.company,
            locationCountry: job.location,
            remote: job.workMode === "remote",
            workMode: job.workMode,
            employmentType: job.employmentType,
            salaryMin: job.salaryMin ?? undefined,
            salaryMax: job.salaryMax ?? undefined,
            salaryCurrency: job.salaryCurrency ?? "USD",
            description: job.description,
            requiredSkills: job.requiredSkills,
            preferredSkills: job.preferredSkills,
            minimumYearsExperience: job.requiredExperienceYears ?? undefined,
            minimumDegree: job.requiredEducation ?? undefined,
            visaSponsorship: job.sponsorshipAvailable ?? false,
            sourceUrl: job.sourceUrl,
            status: job.status,
          })
          .onConflictDoNothing();
      }

      // 5. Upsert tailored documents (resumes and cover letters)
      for (const doc of store.tailoredDocuments) {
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
          });
      }

      // 6. Upsert applications and receipts
      for (const app of store.applications) {
        await tx
          .insert(jobApplication)
          .values({
            id: app.id,
            userId,
            jobId: app.jobId,
            documentId: app.tailoredDocumentId ?? undefined,
            status: app.uiStatus,
            machineState: app.internalState,
            notes: app.notes ?? undefined,
            submittedAt: app.submittedAt ? new Date(app.submittedAt) : undefined,
          })
          .onConflictDoUpdate({
            target: jobApplication.id,
            set: {
              documentId: app.tailoredDocumentId ?? undefined,
              status: app.uiStatus,
              machineState: app.internalState,
              notes: app.notes ?? undefined,
              updatedAt: new Date(),
            },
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
              fieldHashes: { payloadHash: app.receipt.payloadHash },
              answerHashes: [],
              confirmationEvidenceId: app.receipt.confirmationCode ?? undefined,
              verificationStatus:
                app.receipt.verificationStatus === "SUBMITTED_VERIFIED"
                  ? "verified"
                  : "unverified",
              contentHash: app.receipt.receiptHash,
              submittedAt: new Date(app.receipt.submittedAt),
            })
            .onConflictDoNothing();
        }
      }

      // 7. Mirror saved jobs (full replace: current store set is authoritative).
      // Filter to catalog-known ids: an id absent from `job_listing` would
      // violate the FK and fail the whole sync (locking the user's mutations).
      const catalogJobIds = new Set(catalog.map((job) => job.id));
      const savedIds = [...store.savedJobIds].filter((jobId) =>
        catalogJobIds.has(jobId),
      );
      if (savedIds.length === 0) {
        await tx.delete(savedJob).where(eq(savedJob.userId, userId));
      } else {
        await tx
          .insert(savedJob)
          .values(savedIds.map((jobId) => ({ userId, jobId })))
          .onConflictDoNothing();
        await tx.delete(savedJob).where(
          and(
            eq(savedJob.userId, userId),
            notInArray(savedJob.jobId, savedIds),
          ),
        );
      }
    });

    return {
      connected: true,
      mode: "postgres_drizzle",
      syncedClaimsCount: store.claims.length,
      syncedJobsCount: catalog.length,
      syncedApplicationsCount: store.applications.length,
      syncedAt,
    };
  } catch (err) {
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

/**
 * Hydrates in-memory store from PostgreSQL when a database connection is active.
 */
export const hydrateWorkspaceFromPostgres = async (
  userId: string,
): Promise<{ hydratedClaims: number; hydratedJobs: number }> => {
  if (!process.env.DATABASE_URL) {
    return { hydratedClaims: 0, hydratedJobs: 0 };
  }

  try {
    const { db } = await import("@workspace/db/server");
    const store = getUserStore(userId);

    const dbProfiles = await db
      .select()
      .from(careerProfile)
      .where(eq(careerProfile.userId, userId));
    const dbProfile = dbProfiles[0];
    if (dbProfile) {
      store.profile.headline = dbProfile.headline ?? store.profile.headline;
      store.profile.summary = dbProfile.summary ?? store.profile.summary;
      store.profile.location =
        dbProfile.locationCountry ?? store.profile.location;
      store.preferences.workAuthorizationCountries =
        dbProfile.workAuthorizations;
      store.preferences.requiresSponsorship = dbProfile.needsSponsorship;
    }

    const dbPrefs = await db
      .select()
      .from(careerPreference)
      .where(eq(careerPreference.userId, userId));
    const dbPref = dbPrefs[0];
    if (dbPref) {
      store.preferences.targetRoles = dbPref.targetRoles;
      store.preferences.locations = dbPref.locations;
      if (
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
    }

    const dbClaims = await db
      .select()
      .from(careerClaim)
      .where(eq(careerClaim.userId, userId));

    if (dbClaims.length > 0) {
      store.claims = store.claims.filter((c) => !c.id.endsWith(`-${userId}`));
    }

    const existingClaimIds = new Set(store.claims.map((c) => c.id));
    let hydratedClaims = 0;

    for (const row of dbClaims) {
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

    const dbJobs = await db.select().from(jobListing);
    const normalizedJobs: RawJobListing[] = dbJobs.map((j) => ({
      id: j.id,
      externalId: j.externalId ?? j.id,
      sourceName: j.sourceName,
      sourceUrl: j.sourceUrl,
      title: j.title,
      company: j.companyName,
      location: j.locationCountry,
      workMode:
        j.workMode === "remote" ||
        j.workMode === "hybrid" ||
        j.workMode === "on-site"
          ? j.workMode
          : "remote",
      employmentType: "full-time",
      seniorityLevel: "Senior",
      salaryMin: j.salaryMin ?? null,
      salaryMax: j.salaryMax ?? null,
      salaryCurrency: j.salaryCurrency,
      description: j.description,
      requiredSkills: j.requiredSkills,
      preferredSkills: j.preferredSkills,
      requiredExperienceYears: j.minimumYearsExperience ?? null,
      requiredEducation: j.minimumDegree ?? null,
      sponsorshipAvailable: j.visaSponsorship,
      allowedCountries: ["Global"],
      status: j.status === "expired" ? "expired" : "active",
      postedAt: j.postedAt.toISOString(),
    }));

    const hydratedJobs = upsertGlobalJobListings(normalizedJobs);
    const jobMap = new Map(getGlobalJobCatalog().map((j) => [j.id, j]));

    const dbDocs = await db
      .select()
      .from(tailoredDocument)
      .where(eq(tailoredDocument.userId, userId));
    const existingDocIds = new Set(store.tailoredDocuments.map((d) => d.id));

    for (const row of dbDocs) {
      if (existingDocIds.has(row.id)) continue;
      const traceMeta = row.evidenceTraceability[0] ?? {};
      const parsedStatements = row.sections
        .map((sectionItem) => tailoredStatementSchema.safeParse(sectionItem))
        .filter((res) => res.success)
        .map((res) => res.data);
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
      });
    }

    const dbReceipts = await db
      .select()
      .from(submissionReceiptTable)
      .where(eq(submissionReceiptTable.userId, userId));
    const receiptByAppId = new Map(dbReceipts.map((r) => [r.applicationId, r]));

    const dbApps = await db
      .select()
      .from(jobApplication)
      .where(eq(jobApplication.userId, userId));
    const existingAppIds = new Set(store.applications.map((a) => a.id));

    for (const row of dbApps) {
      if (existingAppIds.has(row.id)) continue;
      const parsedStatus = applicationUiStatusSchema.safeParse(row.status);
      const parsedState = applicationInternalStateSchema.safeParse(
        row.machineState,
      );
      const job = jobMap.get(row.jobId);
      const dbReceipt = receiptByAppId.get(row.id);

      store.applications.push({
        id: row.id,
        userId,
        jobId: row.jobId,
        tailoredDocumentId: row.documentId ?? null,
        company: job?.company ?? "Company",
        roleTitle: job?.title ?? "Role",
        sourceUrl: job?.sourceUrl ?? "",
        uiStatus: parsedStatus.success ? parsedStatus.data : "Saved",
        internalState: parsedState.success ? parsedState.data : "SAVED",
        approvedPayloadHash: null,
        approvedAt: null,
        approvedByUserId: null,
        submittedAt: row.submittedAt ? row.submittedAt.toISOString() : null,
        uncertaintyReason: null,
        followUpDueAt: null,
        interviewScheduledAt: null,
        offerDetails: null,
        notes: row.notes ?? null,
        receipt: dbReceipt
          ? {
              id: dbReceipt.id,
              applicationId: row.id,
              userId,
              jobId: row.jobId,
              tailoredDocumentId: row.documentId ?? null,
              verificationStatus:
                dbReceipt.verificationStatus === "verified"
                  ? "SUBMITTED_VERIFIED"
                  : "SUBMITTED_UNVERIFIED",
              confirmationCode: dbReceipt.confirmationEvidenceId ?? null,
              confirmationText: null,
              submittedUrl: job?.sourceUrl ?? null,
              payloadHash: dbReceipt.fieldHashes.payloadHash ?? "",
              receiptHash: dbReceipt.contentHash,
              submittedAt: dbReceipt.submittedAt.toISOString(),
            }
          : null,
        events: [],
        updatedAt: row.updatedAt.toISOString(),
      });
    }

    const dbSavedJobs = await db
      .select()
      .from(savedJob)
      .where(eq(savedJob.userId, userId));
    for (const row of dbSavedJobs) {
      store.savedJobIds.add(row.jobId);
    }

    store.postgresHydrated = true;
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
 * Durability gate for mutating endpoints: runs the workspace sync and fails
 * closed (503) when PostgreSQL is configured (`DATABASE_URL` set) but the
 * write could not be persisted. Without this, a sync failure would silently
 * return 200 while the mutation lives only in process memory and is lost on
 * restart. In the in-memory dev/test mode (no `DATABASE_URL`) this resolves
 * normally — the fallback is intentional there, not a failure.
 */
export const requireDurableSync = async (userId: string): Promise<void> => {
  const summary = await syncUserWorkspaceWithPostgres(userId);
  if (!summary.connected && process.env.DATABASE_URL) {
    throw new HttpException(HttpStatusCode.SERVICE_UNAVAILABLE, {
      code: "error.persistenceUnavailable",
      message:
        "Your change was received but could not be saved durably. Please try again in a moment.",
    });
  }
};
