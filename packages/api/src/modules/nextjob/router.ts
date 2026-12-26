import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import * as z from "zod";

import { getActivePlan, checkPlanLimit } from "@workspace/billing";
import { getCustomersWithPurchasesByReferenceId } from "@workspace/billing/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import { enforceApiBodyLimit } from "../../body-limit";
import {
  enforceAuth,
  enforceGuestIpRateLimit,
  enforceUserRateLimit,
  validate,
} from "../../middleware";
import {
  applicationImportCommitPayloadSchema,
  applicationImportPreviewPayloadSchema,
  applicationReplyPayloadSchema,
  automationPreferencesInputSchema,
  approveApplicationPayloadSchema,
  captureJobPayloadSchema,
  careerPreferencesInputSchema,
  conversationalUpdatePayloadSchema,
  createApplicationPayloadSchema,
  createManualClaimPayloadSchema,
  createReferralRequestPayloadSchema,
  evaluateFieldPolicyPayloadSchema,
  generateInterviewQuestionsPayloadSchema,
  generateOutreachDraftPayloadSchema,
  generateTailoredDocumentPayloadSchema,
  importCareerPayloadSchema,
  mockInterviewAnswerPayloadSchema,
  registerPushDevicePayloadSchema,
  confirmSubmissionEvidencePayloadSchema,
  submitApplicationPayloadSchema,
  transitionApplicationPayloadSchema,
  transitionReferralPayloadSchema,
  updateNotificationPreferencesPayloadSchema,
  updateTailoredStatementPayloadSchema,
  upsertInterviewStoryPayloadSchema,
  upsertNetworkContactPayloadSchema,
  candidateContactSchema,
  extensionSubmissionPayloadSchema,
  upsertReusableAnswerPayloadSchema,
  verifyClaimPayloadSchema,
} from "../../schema/nextjob";
import {
  generateTailoredDocumentWithAi,
  importCareerDocumentWithAi,
} from "./ai-provider";
import {
  commitApplicationImport,
  previewApplicationImport,
} from "./application-import-service";
import { saveApplicationReply } from "./application-replies";
import {
  approveApplicationForSubmission,
  buildFollowUpDraft,
  createOrPrepareApplication,
  getApplicationAnalytics,
  getTodayDashboardForUser,
  listApplicationsForUser,
  confirmSubmissionWithEvidence,
  recordApplicationSubmission,
  recordExtensionSubmission,
  transitionApplicationStatus,
  verifySubmissionReceipt,
} from "./applications-service";
import { runAutopilotTick } from "./autopilot-service";
import {
  createManualCareerClaim,
  exportProfileAsJsonResume,
  getCareerWorkspace,
  importCareerDocument,
  proposeConversationalCareerUpdate,
  resetCareerPreferences,
  updateCareerPreferences,
  deleteReusableAnswer,
  updateCandidateContact,
  isAnswerAutoFillEligible,
  upsertReusableAnswer,
  verifyOrUpdateCareerClaim,
} from "./career-service";
import { getSalaryCompAnalysis } from "./comp-analysis-service";
import {
  findPushTokenOwnerInPostgres,
  hydrateWorkspaceFromPostgres,
  syncUserWorkspaceWithPostgres,
} from "./db-persistence";
import { listFollowUpsAndInterviews } from "./digest-service";
import {
  buildGuestPreview,
  guestPreviewPayloadSchema,
  guestPreviewResponseSchema,
} from "./guest-service";
import {
  completeMockSession,
  deleteInterviewStory,
  generateQuestionBank,
  listInterviewStories,
  listMockSessions,
  startMockSession,
  submitMockAnswer,
  suggestStoriesFromClaims,
  upsertInterviewStory,
} from "./interview-service";
import {
  captureJobFromPage,
  listJobsWithFitForUser,
  setSavedJob,
  syncPermittedPublicJobSources,
  toggleSavedJob,
} from "./jobs-service";
import {
  createReferralRequest,
  deleteContact,
  findVouchMatches,
  generateOutreachDraft,
  getNotificationState,
  listContacts,
  listReferrals,
  registerPushDevice,
  transitionReferral,
  updateNotificationPreferences,
  upsertContact,
} from "./network-service";
import { defaultPolicyEvaluator } from "./policy-service";
import {
  eraseCandidateData,
  ensureDataProcessingConsent,
  exportCandidateData,
  getCandidateConsent,
  updateCandidateConsent,
} from "./privacy-service";
import { getUserStore } from "./store";
import {
  computeDocumentScores,
  exportTailoredDocument,
  updateTailoredStatement,
} from "./tailoring-service";
import { getTodayActionQueue } from "./today-service";
import { atsWebhookRouter } from "./webhook-router";
import { commitWorkspaceChange, runWithWorkspace } from "./workspace-context";

import type { WorkspaceSlice } from "./store";
import type { User } from "@workspace/auth";

/**
 * Fire-and-forget product analytics. Resolves the server analytics provider
 * lazily (its env validation must never run at import time) and never lets
 * analytics failures propagate into the request path.
 */
const trackAnalyticsEvent = (
  event: string,
  data: Record<string, string | number | boolean>,
): void => {
  void (async () => {
    try {
      const { track } = await import("@workspace/analytics-web/server");
      track(event, data);
    } catch {
      // Analytics is best-effort; ignore transport or env failures.
    }
  })();
};

const handleGenerateTailoredDocument = async (
  userId: string,
  payload: z.infer<typeof generateTailoredDocumentPayloadSchema>,
) => {
  const store = getUserStore(userId);
  const verifiedClaims = store.claims.filter(
    (claim) => claim.verificationStatus === "verified",
  );
  const result = await commitWorkspaceChange(
    userId,
    () => generateTailoredDocumentWithAi(userId, payload, verifiedClaims),
    { retryOnConflict: false },
  );
  return result;
};

const getApplicationQuota = async (userId: string) => {
  const store = getUserStore(userId);
  const customers = await getCustomersWithPurchasesByReferenceId(userId);
  const activePlanId = getActivePlan(customers);
  const currentUsage = store.applications.length;

  return checkPlanLimit({
    id: activePlanId,
    key: "applications",
    currentUsage,
    increment: 1,
  });
};

const parseOptionalNum = (raw?: string): number | undefined => {
  if (!raw || raw.trim() === "") return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const consentPayloadSchema = z.object({
  dataProcessingConsent: z.boolean().optional(),
  aiAnalysisConsent: z.boolean().optional(),
  autoApplyConsent: z.boolean().optional(),
});

/**
 * Every authenticated route runs inside the caller's workspace scope: services
 * read and write a store hydrated from PostgreSQL for this request (see
 * `runWithWorkspace`), never a per-process cache.
 */
/**
 * Routes that work without data-processing consent: making the choice
 * itself, and the data-subject rights (export, erasure).
 */
const CONSENT_FREE_ROUTES = [
  "/privacy/consent",
  "/privacy/export",
  "/privacy/delete",
] as const;

/**
 * Default deny (#326): without data-processing consent no route touches the
 * candidate's data, and their workspace is not even loaded. Mounted before
 * `withWorkspace`.
 */
const requireProcessingConsent = createMiddleware<{
  Variables: { user: User };
}>(async (c, next) => {
  const path = c.req.path;
  if (!CONSENT_FREE_ROUTES.some((route) => path.endsWith(route))) {
    await ensureDataProcessingConsent(c.var.user.id);
  }
  await next();
});

/**
 * Routes that never read the workspace: making the consent choice, and
 * erasure. Loading it would process the data of someone who may just have
 * said no.
 */
const WORKSPACE_FREE_ROUTES = ["/privacy/consent", "/privacy/delete"] as const;

/**
 * Read routes and the workspace slices they read. A route listed here
 * hydrates only those slices; any other route, and every non-GET request,
 * loads the whole workspace. A partial workspace cannot be persisted, so a
 * route that writes must never be listed (the durable sync throws if it is).
 * Keys are the route path after the router's mount point.
 */
export const READ_ROUTE_SLICES: Readonly<
  Record<string, readonly WorkspaceSlice[]>
> = {
  "/today": [
    "claims",
    "applications",
    "receipts",
    "documents",
    "savedJobs",
    "catalog",
  ],
  "/today/actions": ["claims", "applications", "savedJobs", "catalog"],
  "/career": ["claims", "answers"],
  "/career/preferences": [],
  "/jobs": ["claims", "savedJobs", "catalog"],
  "/applications": ["applications", "receipts", "documents"],
  "/interview/stories": ["interview"],
  "/interview/sessions": ["interview"],
  "/network/contacts": ["network"],
  "/network/referrals": ["network"],
  "/notifications/preferences": ["notifications", "devices"],
  "/reminders": ["applications"],
};

/**
 * The declared slices for a GET to `path`, or undefined for all of them.
 * `NEXTJOB_FULL_HYDRATION=1` turns slicing off without a deploy.
 */
const readSlicesFor = (
  method: string,
  path: string,
): readonly WorkspaceSlice[] | undefined => {
  if (method !== "GET" || process.env.NEXTJOB_FULL_HYDRATION === "1") {
    return undefined;
  }
  const route = Object.keys(READ_ROUTE_SLICES).find((key) =>
    path.endsWith(`/nextjob${key}`),
  );
  return route ? READ_ROUTE_SLICES[route] : undefined;
};

const withWorkspace = createMiddleware<{ Variables: { user: User } }>(
  async (c, next) => {
    const path = c.req.path;
    if (WORKSPACE_FREE_ROUTES.some((route) => path.endsWith(route))) {
      await next();
      return;
    }
    const slices = readSlicesFor(c.req.method, path);
    await runWithWorkspace(c.var.user.id, () => next(), {
      isAnonymous: c.var.user.isAnonymous === true,
      slices,
    });
  },
);

/**
 * Throttle for routes that run a full Postgres sync or hydrate. Its own
 * bucket, so these clicks never spend the per-user AI budget.
 */
// Spreadsheet import: parsing only, no paid provider. Its own bucket, so
// fixing and re-previewing a file never spends the AI request budget.
const IMPORT_RATE_LIMIT = {
  bucket: "application-import",
  limit: 40,
  windowMs: 10 * 60 * 1000,
  onStoreError: "allow",
} as const;

const SYNC_RATE_LIMIT = {
  bucket: "workspace-sync",
  limit: 10,
  windowMs: 10 * 60 * 1000,
  // A sync costs database time, not money: keep it working if the
  // counter store is briefly unreachable.
  onStoreError: "allow",
} as const;

const startMockSessionPayloadSchema = z.object({
  applicationId: z.string().optional().nullable(),
  jobTitle: z.string().max(200).optional().nullable(),
  questions: z.array(z.string().min(1).max(500)).min(1).max(20),
});

export const nextjobRouter = new Hono()
  .route("/webhooks", atsWebhookRouter)
  .route("/webhook", atsWebhookRouter)
  // Guest preview runs pre-auth: IP-limited first (so invalid-body spam
  // consumes the budget), then validated. Deterministic, in-memory only.
  .post(
    "/guest/preview",
    // 2×20k chars of text plus JSON overhead; anything larger is abuse.
    // Same 413 JSON shape as the global API limit.
    enforceApiBodyLimit(128 * 1024),
    enforceGuestIpRateLimit(),
    validate("json", guestPreviewPayloadSchema),
    (c) => {
      const result = buildGuestPreview(c.req.valid("json"));
      return c.json(guestPreviewResponseSchema.parse(result));
    },
  )
  .use(enforceAuth)
  .use(requireProcessingConsent)
  .use(withWorkspace)
  .get("/today", (c) => {
    c.header("Cache-Control", "private, no-cache, no-store, must-revalidate");
    return c.json(getTodayDashboardForUser(c.var.user.id));
  })
  .get("/today/actions", (c) => {
    c.header("Cache-Control", "private, no-cache, no-store, must-revalidate");
    return c.json({ actions: getTodayActionQueue(c.var.user.id) });
  })
  .get("/career", (c) => {
    c.header("Cache-Control", "private, no-cache, no-store, must-revalidate");
    return c.json(getCareerWorkspace(c.var.user.id));
  })
  .post(
    "/career/import",
    validate("json", importCareerPayloadSchema),
    async (c) => {
      await ensureDataProcessingConsent(c.var.user.id);
      const result = await commitWorkspaceChange(c.var.user.id, () =>
        importCareerDocument(c.var.user.id, c.req.valid("json")),
      );
      return c.json(result);
    },
  )
  .post(
    "/career/claims/verify",
    validate("json", verifyClaimPayloadSchema),
    async (c) => {
      const result = await commitWorkspaceChange(c.var.user.id, () =>
        verifyOrUpdateCareerClaim(c.var.user.id, c.req.valid("json")),
      );
      return c.json(result);
    },
  )
  .post(
    "/career/claims/manual",
    validate("json", createManualClaimPayloadSchema),
    async (c) => {
      const result = await commitWorkspaceChange(c.var.user.id, () =>
        createManualCareerClaim(c.var.user.id, c.req.valid("json")),
      );
      return c.json(result);
    },
  )
  .post(
    "/career/conversational",
    enforceUserRateLimit(),
    validate("json", conversationalUpdatePayloadSchema),
    async (c) => {
      await ensureDataProcessingConsent(c.var.user.id);
      const result = await commitWorkspaceChange(c.var.user.id, () =>
        proposeConversationalCareerUpdate(c.var.user.id, c.req.valid("json")),
      );
      return c.json(result);
    },
  )
  .get("/career/preferences", (c) => {
    c.header("Cache-Control", "private, no-store");
    const { preferences, automationPaused } = getUserStore(c.var.user.id);
    return c.json({
      automationMode: preferences.automationMode,
      dailyApplicationCap: preferences.dailyApplicationCap,
      automationPaused,
    });
  })
  .put(
    "/career/preferences",
    validate(
      "json",
      z.union([careerPreferencesInputSchema, automationPreferencesInputSchema]),
    ),
    async (c) => {
      const input = c.req.valid("json");
      const result = await commitWorkspaceChange(c.var.user.id, () =>
        updateCareerPreferences(c.var.user.id, {
          ...getUserStore(c.var.user.id).preferences,
          ...input,
        }),
      );
      return c.json(result);
    },
  )
  .post("/career/preferences/reset", async (c) => {
    const result = await commitWorkspaceChange(c.var.user.id, () =>
      resetCareerPreferences(c.var.user.id),
    );
    return c.json(result);
  })
  .post(
    "/career/answers",
    validate("json", upsertReusableAnswerPayloadSchema),
    async (c) => {
      const result = await commitWorkspaceChange(c.var.user.id, () =>
        upsertReusableAnswer(c.var.user.id, c.req.valid("json")),
      );
      return c.json(result);
    },
  )
  .put(
    "/career/contact",
    validate("json", candidateContactSchema),
    async (c) => {
      const result = await commitWorkspaceChange(c.var.user.id, () =>
        updateCandidateContact(c.var.user.id, c.req.valid("json")),
      );
      return c.json(result);
    },
  )
  .delete(
    "/career/answers/:id",
    validate("param", z.object({ id: z.string().min(1).max(120) })),
    async (c) => {
      const { id } = c.req.valid("param");
      const result = await commitWorkspaceChange(c.var.user.id, () =>
        deleteReusableAnswer(c.var.user.id, id),
      );
      return c.json(result);
    },
  )
  .get("/career/export/json-resume", (c) => {
    c.header("Cache-Control", "private, no-cache, no-store, must-revalidate");
    return c.json(exportProfileAsJsonResume(c.var.user.id));
  })
  .get(
    "/jobs",
    validate(
      "query",
      z.object({
        search: z.string().optional(),
        workMode: z.string().optional(),
        employmentType: z.string().optional(),
        salaryMin: z.string().optional(),
        salaryMax: z.string().optional(),
        maxExperienceYears: z.string().optional(),
        sponsorshipOnly: z.string().optional(),
        eligibility: z.string().optional(),
        includeDuplicates: z.string().optional(),
        includeExpired: z.string().optional(),
        savedOnly: z.string().optional(),
      }),
    ),
    (c) => {
      c.header("Cache-Control", "private, no-cache, no-store, must-revalidate");
      const q = c.req.valid("query");
      return c.json({
        jobs: listJobsWithFitForUser(c.var.user.id, {
          search: q.search,
          workMode: q.workMode,
          employmentType: q.employmentType,
          salaryMin: parseOptionalNum(q.salaryMin),
          salaryMax: parseOptionalNum(q.salaryMax),
          maxExperienceYears: parseOptionalNum(q.maxExperienceYears),
          sponsorshipOnly: q.sponsorshipOnly === "true",
          eligibility: q.eligibility,
          includeDuplicates: q.includeDuplicates === "true",
          includeExpired: q.includeExpired === "true",
          savedOnly: q.savedOnly === "true",
        }),
      });
    },
  )
  .post(
    "/jobs/save",
    validate(
      "json",
      z.object({
        jobId: z.string().min(1),
        // Desired state. Clients should send it: it is idempotent and safe
        // to retry. Without it the route toggles (older clients), and a
        // toggle is never re-applied after a conflict.
        saved: z.boolean().optional(),
      }),
    ),
    async (c) => {
      const userId = c.var.user.id;
      const { jobId, saved } = c.req.valid("json");
      const result =
        saved === undefined
          ? await commitWorkspaceChange(
              userId,
              () => toggleSavedJob(userId, jobId),
              { retryOnConflict: false },
            )
          : await commitWorkspaceChange(userId, () =>
              setSavedJob(userId, jobId, saved),
            );
      return c.json(result);
    },
  )
  .post("/jobs/sync", enforceUserRateLimit(SYNC_RATE_LIMIT), async (c) => {
    const result = await commitWorkspaceChange(
      c.var.user.id,
      () => syncPermittedPublicJobSources(c.var.user.id),
      { retryOnConflict: false },
    );
    return c.json(result);
  })
  .post(
    "/jobs/capture",
    enforceUserRateLimit(),
    validate("json", captureJobPayloadSchema),
    async (c) => {
      await ensureDataProcessingConsent(c.var.user.id);
      // Capture consumes budget and may call the LLM: no retry on conflict.
      const result = await commitWorkspaceChange(
        c.var.user.id,
        () => captureJobFromPage(c.var.user.id, c.req.valid("json")),
        { retryOnConflict: false },
      );
      trackAnalyticsEvent("job_captured", {
        isDuplicate: result.isDuplicate,
      });
      return c.json(result);
    },
  )
  .post("/autopilot/tick", enforceUserRateLimit(), async (c) => {
    await ensureDataProcessingConsent(c.var.user.id);
    const result = await commitWorkspaceChange(
      c.var.user.id,
      () => runAutopilotTick(c.var.user.id),
      { retryOnConflict: false },
    );
    const tickPayload: Record<string, string | number | boolean> = {
      prepared: result.prepared,
    };
    if (result.skippedReason !== undefined) {
      tickPayload.skippedReason = result.skippedReason;
    }
    trackAnalyticsEvent("autopilot_tick", tickPayload);
    return c.json(result);
  })
  .get("/tailoring", (c) => {
    c.header("Cache-Control", "private, no-cache, no-store, must-revalidate");
    const store = getUserStore(c.var.user.id);
    return c.json({ documents: store.tailoredDocuments });
  })
  .post(
    "/tailoring/generate",
    // Same guards as /tailoring/generate-ai: this path reaches the LLM too
    // whenever the candidate granted AI analysis consent.
    enforceUserRateLimit(),
    validate("json", generateTailoredDocumentPayloadSchema),
    async (c) => {
      await ensureDataProcessingConsent(c.var.user.id);
      const result = await handleGenerateTailoredDocument(
        c.var.user.id,
        c.req.valid("json"),
      );
      return c.json(result);
    },
  )
  .post(
    "/tailoring/statement",
    validate("json", updateTailoredStatementPayloadSchema),
    async (c) => {
      const result = await commitWorkspaceChange(c.var.user.id, () =>
        updateTailoredStatement(c.var.user.id, c.req.valid("json")),
      );
      return c.json(result);
    },
  )
  .post(
    "/tailoring/export",
    validate(
      "json",
      z.object({
        documentId: z.string().min(1),
        format: z.enum(["docx", "pdf_html", "json"]),
        includeAiDisclosure: z.boolean().optional().default(false),
      }),
    ),
    async (c) => {
      const { documentId, format, includeAiDisclosure } = c.req.valid("json");
      return c.json(
        await exportTailoredDocument(
          c.var.user.id,
          documentId,
          format,
          includeAiDisclosure,
        ),
      );
    },
  )
  .get(
    "/tailoring/scores",
    validate("query", z.object({ documentId: z.string().min(1) })),
    (c) => {
      return c.json(
        computeDocumentScores(c.var.user.id, c.req.valid("query").documentId),
      );
    },
  )
  .get("/applications", (c) => {
    c.header("Cache-Control", "private, no-cache, no-store, must-revalidate");
    const store = getUserStore(c.var.user.id);
    return c.json({
      applications: listApplicationsForUser(c.var.user.id),
      pendingEmployerReplies: store.pendingEmployerReplies,
      documents: store.tailoredDocuments,
    });
  })
  .get("/applications/analytics", (c) => {
    c.header("Cache-Control", "private, no-cache, no-store, must-revalidate");
    return c.json(getApplicationAnalytics(c.var.user.id));
  })
  .get("/jobs/comp-analysis", (c) => {
    c.header("Cache-Control", "private, no-cache, no-store, must-revalidate");
    return c.json(getSalaryCompAnalysis(c.var.user.id));
  })
  .get(
    "/applications/follow-up-template",
    validate(
      "query",
      z.object({
        applicationId: z.string().min(1),
        locale: z.enum(["en", "ar", "es"]).default("en"),
      }),
    ),
    (c) => {
      c.header("Cache-Control", "private, no-cache, no-store, must-revalidate");
      const { applicationId, locale } = c.req.valid("query");
      return c.json(buildFollowUpDraft(c.var.user.id, applicationId, locale));
    },
  )
  .post(
    "/applications/prepare",
    validate("json", createApplicationPayloadSchema),
    async (c) => {
      const userId = c.var.user.id;
      const payload = c.req.valid("json");
      const store = getUserStore(userId);
      const exists = store.applications.some(
        (app) => app.jobId === payload.jobId,
      );
      if (!exists) {
        const quota = await getApplicationQuota(userId);
        if (!quota.allowed) {
          return c.json(
            {
              code: "error.paymentRequired",
              message:
                "Application quota exceeded. Please upgrade your billing plan.",
              status: HttpStatusCode.PAYMENT_REQUIRED,
              remaining:
                quota.remaining === null ? null : Math.max(0, quota.remaining),
            },
            HttpStatusCode.PAYMENT_REQUIRED,
          );
        }
      }
      const result = await commitWorkspaceChange(userId, () =>
        createOrPrepareApplication(userId, payload),
      );
      return c.json(result);
    },
  )
  .post(
    "/applications/approve",
    validate("json", approveApplicationPayloadSchema),
    async (c) => {
      const result = await commitWorkspaceChange(c.var.user.id, () =>
        approveApplicationForSubmission(c.var.user.id, c.req.valid("json")),
      );
      return c.json(result);
    },
  )
  .post(
    "/applications/submit",
    validate("json", submitApplicationPayloadSchema),
    async (c) => {
      const result = await commitWorkspaceChange(c.var.user.id, () =>
        recordApplicationSubmission(c.var.user.id, c.req.valid("json")),
      );
      return c.json(result);
    },
  )
  .post(
    "/applications/confirm-evidence",
    validate("json", confirmSubmissionEvidencePayloadSchema),
    async (c) => {
      const result = await commitWorkspaceChange(c.var.user.id, () =>
        confirmSubmissionWithEvidence(c.var.user.id, c.req.valid("json")),
      );
      return c.json(result);
    },
  )
  .post(
    "/applications/replies",
    validate("json", applicationReplyPayloadSchema),
    async (c) =>
      c.json(
        await commitWorkspaceChange(c.var.user.id, () =>
          saveApplicationReply(c.var.user.id, c.req.valid("json")),
        ),
      ),
  )
  .post(
    "/applications/transition",
    validate("json", transitionApplicationPayloadSchema),
    async (c) => {
      const result = await commitWorkspaceChange(c.var.user.id, () =>
        transitionApplicationStatus(c.var.user.id, c.req.valid("json")),
      );
      return c.json(result);
    },
  )
  .post(
    "/applications/import/preview",
    enforceUserRateLimit(IMPORT_RATE_LIMIT),
    validate("json", applicationImportPreviewPayloadSchema),
    (c) => {
      c.header("Cache-Control", "private, no-cache, no-store, must-revalidate");
      return c.json(
        previewApplicationImport(c.var.user.id, c.req.valid("json").csv),
      );
    },
  )
  .post(
    "/applications/import/commit",
    enforceUserRateLimit(IMPORT_RATE_LIMIT),
    validate("json", applicationImportCommitPayloadSchema),
    async (c) =>
      c.json(
        await commitWorkspaceChange(c.var.user.id, () =>
          commitApplicationImport(c.var.user.id, c.req.valid("json")),
        ),
      ),
  )
  .post(
    "/applications/verify-receipt",
    validate("json", z.object({ applicationId: z.string().min(1) })),
    (c) => {
      const store = getUserStore(c.var.user.id);
      const app = store.applications.find(
        (a) => a.id === c.req.valid("json").applicationId,
      );
      if (!app || !app.receipt) {
        return c.json({ verified: false, reason: "No receipt found." });
      }
      const { verified, integrity } = verifySubmissionReceipt(app.receipt);
      return c.json({
        verified,
        integrity,
        receiptHash: app.receipt.receiptHash,
        payloadHash: app.receipt.payloadHash,
        verificationStatus: app.receipt.verificationStatus,
      });
    },
  )
  .post(
    "/policy/evaluate",
    validate("json", evaluateFieldPolicyPayloadSchema),
    (c) => {
      const { fields } = c.req.valid("json");
      return c.json({
        results: defaultPolicyEvaluator.evaluateBatch(fields),
      });
    },
  )
  .post("/career/sync-db", enforceUserRateLimit(SYNC_RATE_LIMIT), async (c) => {
    const summary = await syncUserWorkspaceWithPostgres(c.var.user.id);
    // Strip the internal error string (driver/SQL text) from the response.
    return c.json({ ...summary, error: undefined });
  })
  .post(
    "/career/hydrate-db",
    enforceUserRateLimit(SYNC_RATE_LIMIT),
    async (c) => {
      return c.json(await hydrateWorkspaceFromPostgres(c.var.user.id));
    },
  )
  .post(
    "/career/import-ai",
    enforceUserRateLimit(),
    validate("json", importCareerPayloadSchema),
    async (c) => {
      await ensureDataProcessingConsent(c.var.user.id);
      const result = await commitWorkspaceChange(
        c.var.user.id,
        () => importCareerDocumentWithAi(c.var.user.id, c.req.valid("json")),
        { retryOnConflict: false },
      );
      return c.json(result);
    },
  )
  .post(
    "/tailoring/generate-ai",
    enforceUserRateLimit(),
    validate("json", generateTailoredDocumentPayloadSchema),
    async (c) => {
      await ensureDataProcessingConsent(c.var.user.id);
      const result = await handleGenerateTailoredDocument(
        c.var.user.id,
        c.req.valid("json"),
      );
      return c.json(result);
    },
  )
  .get("/extension/autofill-bundle", (c) => {
    c.header("Cache-Control", "private, no-cache, no-store, must-revalidate");
    const store = getUserStore(c.var.user.id);
    const verifiedClaims = store.claims.filter(
      (claim) => claim.verificationStatus === "verified",
    );
    const latestExp = verifiedClaims.find(
      (claim) => claim.category === "experience",
    );
    const userDisplayName = c.var.user.name || "";
    const [firstName = "", ...lastParts] = userDisplayName.split(" ");
    const lastName = lastParts.join(" ");

    const standardFields = defaultPolicyEvaluator.evaluateBatch([
      { key: "first_name", label: "First Name" },
      { key: "last_name", label: "Last Name" },
      { key: "email", label: "Email" },
      { key: "phone", label: "Phone" },
      { key: "desired_salary", label: "Expected Salary" },
      { key: "disability_status", label: "Voluntary Disability Self-ID" },
    ]);

    // Server-side policy enforcement (FR-03): an approved reusable answer is
    // only offered as a custom auto-fill answer when the policy evaluator
    // classifies its category as `auto_fill`. Sensitive categories (e.g.
    // disability, gender, demographics) classify as `user_only_input` under
    // legal_safety authority and are excluded from the bundle.
    const customAnswers = Object.fromEntries(
      store.reusableAnswers
        .filter((a) => isAnswerAutoFillEligible(a))
        .map((a) => [a.questionCategory.toLowerCase(), a.verifiedAnswer]),
    );

    return c.json({
      profile: {
        firstName,
        lastName,
        fullName: userDisplayName,
        email: c.var.user.email || "",
        // What the candidate entered in My Career; "" fills nothing.
        phone: store.profile.contact.phone,
        location: store.profile.location,
        linkedinUrl: store.profile.contact.linkedinUrl,
        githubUrl: store.profile.contact.githubUrl,
        portfolioUrl: store.profile.contact.portfolioUrl,
        currentCompany: latestExp?.organization ?? "",
        currentTitle: latestExp?.title ?? store.profile.headline,
        summary: store.profile.summary,
        workAuthorization:
          store.preferences.workAuthorizationCountries.length > 0
            ? "yes"
            : "no",
        sponsorship: store.preferences.requiresSponsorship ? "yes" : "no",
        customAnswers,
      },
      // Real pause flag from the store (toggled by /extension/pause), OR a
      // zero daily cap; both pause extension automation.
      automationPaused:
        store.automationPaused || store.preferences.dailyApplicationCap <= 0,
      automationMode: store.preferences.automationMode,
      requireApprovalBeforeSubmit:
        store.preferences.requireApprovalBeforeSubmit,
      workAuthorizationCountries: store.preferences.workAuthorizationCountries,
      requiresSponsorship: store.preferences.requiresSponsorship,
      // Only approved answers are reusable outside the approval flow.
      reusableAnswers: store.reusableAnswers.filter(
        (a) => a.isApprovedForReuse,
      ),
      policyPreview: standardFields,
    });
  })
  .post(
    "/extension/submissions",
    enforceUserRateLimit(),
    validate("json", extensionSubmissionPayloadSchema),
    async (c) => {
      const result = await commitWorkspaceChange(c.var.user.id, () =>
        recordExtensionSubmission(c.var.user.id, c.req.valid("json")),
      );
      return c.json(result);
    },
  )
  .post(
    "/extension/pause",
    validate("json", z.object({ paused: z.boolean() })),
    async (c) => {
      const { paused } = c.req.valid("json");
      // Real pause flag: toggling pause must never rewrite the user's daily
      // application cap (the previous `Math.max(current, 15)` destroyed the
      // user-configured cap).
      await commitWorkspaceChange(c.var.user.id, () => {
        getUserStore(c.var.user.id).automationPaused = paused;
      });
      // Read after the commit: a conflict retry swaps in a fresh store.
      const store = getUserStore(c.var.user.id);
      return c.json({
        automationPaused: store.automationPaused,
        dailyApplicationCap: store.preferences.dailyApplicationCap,
      });
    },
  )
  .get("/privacy/export", (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(exportCandidateData(c.var.user.id));
  })
  .post("/privacy/delete", async (c) => {
    return c.json(await eraseCandidateData(c.var.user.id));
  })
  .get("/privacy/consent", async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(await getCandidateConsent(c.var.user.id));
  })
  .post(
    "/privacy/consent",
    validate("json", consentPayloadSchema),
    async (c) => {
      return c.json(
        await updateCandidateConsent(c.var.user.id, c.req.valid("json")),
      );
    },
  )
  // -------------------------------------------------------------------------
  // Interview Prep (P1 wave)
  // -------------------------------------------------------------------------
  .get("/interview/stories", async (c) => {
    return c.json({ stories: listInterviewStories(c.var.user.id) });
  })
  .post(
    "/interview/stories",
    enforceUserRateLimit(),
    validate("json", upsertInterviewStoryPayloadSchema),
    async (c) => {
      await ensureDataProcessingConsent(c.var.user.id);
      const result = await commitWorkspaceChange(c.var.user.id, () =>
        upsertInterviewStory(c.var.user.id, c.req.valid("json")),
      );
      return c.json(result);
    },
  )
  .delete("/interview/stories/:id", async (c) => {
    const removed = await commitWorkspaceChange(c.var.user.id, () =>
      deleteInterviewStory(c.var.user.id, c.req.param("id")),
    );
    return c.json({ removed });
  })
  .get("/interview/suggestions", async (c) => {
    return c.json({ suggestions: suggestStoriesFromClaims(c.var.user.id) });
  })
  .get("/interview/questions", async (c) => {
    // Deterministic bank only — unmetered read for page loads; the
    // rate-limited POST remains the AI-augmented variant.
    return c.json(
      await generateQuestionBank(c.var.user.id, {
        applicationId: c.req.query("applicationId"),
        useAi: false,
      }),
    );
  })
  .post(
    "/interview/questions",
    enforceUserRateLimit(),
    validate("json", generateInterviewQuestionsPayloadSchema),
    async (c) => {
      const payload = c.req.valid("json");
      // AI augmentation sends verified-claim context to the LLM: require the
      // processing-consent gate as well as aiAnalysisConsent.
      if (payload.useAi) {
        await ensureDataProcessingConsent(c.var.user.id);
      }
      return c.json(await generateQuestionBank(c.var.user.id, payload));
    },
  )
  .post(
    "/interview/mock",
    enforceUserRateLimit(),
    validate("json", startMockSessionPayloadSchema),
    async (c) => {
      await ensureDataProcessingConsent(c.var.user.id);
      const session = await commitWorkspaceChange(c.var.user.id, () =>
        startMockSession(c.var.user.id, c.req.valid("json")),
      );
      return c.json(session);
    },
  )
  .post(
    "/interview/mock/answer",
    enforceUserRateLimit(),
    validate("json", mockInterviewAnswerPayloadSchema),
    async (c) => {
      await ensureDataProcessingConsent(c.var.user.id);
      const result = await commitWorkspaceChange(
        c.var.user.id,
        () => submitMockAnswer(c.var.user.id, c.req.valid("json")),
        { retryOnConflict: false },
      );
      return c.json(result);
    },
  )
  .post(
    "/interview/mock/complete",
    validate("json", z.object({ sessionId: z.string().min(1) })),
    async (c) => {
      const { sessionId } = c.req.valid("json");
      const session = await commitWorkspaceChange(c.var.user.id, () =>
        completeMockSession(c.var.user.id, sessionId),
      );
      return c.json(session);
    },
  )
  .get("/interview/sessions", async (c) => {
    return c.json({ sessions: listMockSessions(c.var.user.id) });
  })
  // -------------------------------------------------------------------------
  // Networking CRM (P1 wave)
  // -------------------------------------------------------------------------
  .get("/network/contacts", async (c) => {
    return c.json({ contacts: listContacts(c.var.user.id) });
  })
  .post(
    "/network/contacts",
    validate("json", upsertNetworkContactPayloadSchema),
    async (c) => {
      // Contacts hold third-party PII: processing consent required.
      await ensureDataProcessingConsent(c.var.user.id);
      const result = await commitWorkspaceChange(c.var.user.id, () =>
        upsertContact(c.var.user.id, c.req.valid("json")),
      );
      return c.json(result);
    },
  )
  .delete("/network/contacts/:id", async (c) => {
    const removed = await commitWorkspaceChange(c.var.user.id, () =>
      deleteContact(c.var.user.id, c.req.param("id")),
    );
    return c.json({ removed });
  })
  .get("/network/contacts/:id/vouch", async (c) => {
    return c.json({
      matches: findVouchMatches(c.var.user.id, c.req.param("id")),
    });
  })
  .get("/network/referrals", async (c) => {
    return c.json({ referrals: listReferrals(c.var.user.id) });
  })
  .post(
    "/network/referrals",
    validate("json", createReferralRequestPayloadSchema),
    async (c) => {
      await ensureDataProcessingConsent(c.var.user.id);
      const result = await commitWorkspaceChange(c.var.user.id, () =>
        createReferralRequest(c.var.user.id, c.req.valid("json")),
      );
      return c.json(result);
    },
  )
  .post(
    "/network/referrals/transition",
    validate("json", transitionReferralPayloadSchema),
    async (c) => {
      const result = await commitWorkspaceChange(c.var.user.id, () =>
        transitionReferral(c.var.user.id, c.req.valid("json")),
      );
      return c.json(result);
    },
  )
  .post(
    "/network/referrals/draft",
    enforceUserRateLimit(),
    validate("json", generateOutreachDraftPayloadSchema),
    async (c) => {
      await ensureDataProcessingConsent(c.var.user.id);
      // generateOutreachDraft writes referral.outreachDraft. It can call the
      // LLM, so a conflict surfaces as 409 instead of a second model call.
      const result = await commitWorkspaceChange(
        c.var.user.id,
        () => generateOutreachDraft(c.var.user.id, c.req.valid("json")),
        { retryOnConflict: false },
      );
      return c.json(result);
    },
  )
  // -------------------------------------------------------------------------
  // Notifications (P1 wave)
  // -------------------------------------------------------------------------
  .post(
    "/notifications/register",
    enforceUserRateLimit(),
    validate("json", registerPushDevicePayloadSchema),
    async (c) => {
      const userId = c.var.user.id;
      await ensureDataProcessingConsent(userId);
      const payload = c.req.valid("json");
      const existingOwner = await findPushTokenOwnerInPostgres(
        payload.expoToken,
      );
      if (existingOwner && existingOwner !== userId) {
        throw new HttpException(HttpStatusCode.CONFLICT, {
          code: "error.tokenAlreadyRegistered",
          message: "This push token is already registered to another account.",
        });
      }
      const result = await commitWorkspaceChange(userId, () =>
        registerPushDevice(userId, payload),
      );
      return c.json(result);
    },
  )
  .get("/notifications/preferences", async (c) => {
    c.header("Cache-Control", "private, no-cache, no-store, must-revalidate");
    return c.json(getNotificationState(c.var.user.id));
  })
  .put(
    "/notifications/preferences",
    validate("json", updateNotificationPreferencesPayloadSchema),
    async (c) => {
      const result = await commitWorkspaceChange(c.var.user.id, () =>
        updateNotificationPreferences(c.var.user.id, c.req.valid("json")),
      );
      return c.json(result);
    },
  )
  .get("/reminders", async (c) => {
    c.header("Cache-Control", "private, no-cache, no-store, must-revalidate");
    return c.json(listFollowUpsAndInterviews(c.var.user.id));
  });
