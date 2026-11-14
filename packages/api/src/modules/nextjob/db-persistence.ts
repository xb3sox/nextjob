import { eq } from "@workspace/db";
import {
  careerClaim,
  careerPreference,
  careerProfile,
  jobApplication,
  jobListing,
  submissionReceiptTable,
} from "@workspace/db/schema";

import {
  applicationInternalStateSchema,
  applicationUiStatusSchema,
} from "../../schema/nextjob";
import {
  computeJobFingerprint,
  getGlobalJobCatalog,
  getUserStore,
  upsertGlobalJobListings,
} from "./store";

import type { CareerClaimItem, RawJobListing } from "./store";
import type { CareerClaimType } from "@workspace/db/schema";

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

    // 1. Upsert career profile
    await db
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
    await db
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

      await db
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
      await db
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

    // 5. Upsert applications and receipts
    for (const app of store.applications) {
      await db
        .insert(jobApplication)
        .values({
          id: app.id,
          userId,
          jobId: app.jobId,
          status: app.uiStatus,
          machineState: app.internalState,
          notes: app.notes ?? undefined,
          submittedAt: app.submittedAt ? new Date(app.submittedAt) : undefined,
        })
        .onConflictDoUpdate({
          target: jobApplication.id,
          set: {
            status: app.uiStatus,
            machineState: app.internalState,
            notes: app.notes ?? undefined,
            updatedAt: new Date(),
          },
        });

      if (app.receipt) {
        await db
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

    const dbReceipts = await db
      .select()
      .from(submissionReceiptTable)
      .where(eq(submissionReceiptTable.userId, userId));
    const receiptByAppId = new Map(dbReceipts.map((r) => [r.applicationId, r]));

    const dbApps = await db
      .select()
      .from(jobApplication)
      .where(eq(jobApplication.userId, userId));
    const jobMap = new Map(getGlobalJobCatalog().map((j) => [j.id, j]));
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

    return { hydratedClaims, hydratedJobs };
  } catch {
    return { hydratedClaims: 0, hydratedJobs: 0 };
  }
};
