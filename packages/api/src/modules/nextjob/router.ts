import { Hono } from "hono";
import * as z from "zod";

import { getActivePlan, checkPlanLimit } from "@workspace/billing";
import { getCustomersWithPurchasesByReferenceId } from "@workspace/billing/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import { enforceAuth, validate } from "../../middleware";
import {
  approveApplicationPayloadSchema,
  careerPreferencesSchema,
  conversationalUpdatePayloadSchema,
  createApplicationPayloadSchema,
  createManualClaimPayloadSchema,
  evaluateFieldPolicyPayloadSchema,
  generateTailoredDocumentPayloadSchema,
  importCareerPayloadSchema,
  submitApplicationPayloadSchema,
  transitionApplicationPayloadSchema,
  updateTailoredStatementPayloadSchema,
  upsertReusableAnswerPayloadSchema,
  verifyClaimPayloadSchema,
} from "../../schema/nextjob";
import {
  generateTailoredDocumentWithAi,
  importCareerDocumentWithAi,
} from "./ai-provider";
import {
  approveApplicationForSubmission,
  createOrPrepareApplication,
  getTodayDashboardForUser,
  listApplicationsForUser,
  recordApplicationSubmission,
  transitionApplicationStatus,
  verifySubmissionReceiptIntegrity,
} from "./applications-service";
import {
  createManualCareerClaim,
  exportProfileAsJsonResume,
  getCareerWorkspace,
  importCareerDocument,
  proposeConversationalCareerUpdate,
  resetCareerPreferences,
  updateCareerPreferences,
  upsertReusableAnswer,
  verifyOrUpdateCareerClaim,
} from "./career-service";
import {
  hydrateWorkspaceFromPostgres,
  syncUserWorkspaceWithPostgres,
} from "./db-persistence";
import {
  listJobsWithFitForUser,
  syncPermittedPublicJobSources,
  toggleSavedJob,
} from "./jobs-service";
import { defaultPolicyEvaluator } from "./policy-service";
import {
  eraseCandidateData,
  exportCandidateData,
  getCandidateConsent,
  updateCandidateConsent,
} from "./privacy-service";
import { getUserStore } from "./store";
import {
  exportTailoredDocument,
  generateTailoredDocumentForJob,
  updateTailoredStatement,
} from "./tailoring-service";
import { atsWebhookRouter } from "./webhook-router";

const assertApplicationQuota = async (userId: string) => {
  const store = getUserStore(userId);
  const customers = await getCustomersWithPurchasesByReferenceId(userId);
  const activePlanId = getActivePlan(customers);
  const currentUsage = store.applications.length;

  const limitCheck = checkPlanLimit({
    id: activePlanId,
    key: "applications",
    currentUsage,
    increment: 1,
  });

  if (!limitCheck.allowed) {
    throw new HttpException(HttpStatusCode.PAYMENT_REQUIRED, {
      code: "error.paymentRequired",
      message: "Application quota exceeded. Please upgrade your billing plan.",
    });
  }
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

export const nextjobRouter = new Hono()
  .route("/webhooks", atsWebhookRouter)
  .route("/webhook", atsWebhookRouter)
  .use(enforceAuth)
  .get("/today", (c) => {
    c.header("Cache-Control", "private, no-cache, no-store, must-revalidate");
    return c.json(getTodayDashboardForUser(c.var.user.id));
  })
  .get("/career", (c) => {
    c.header("Cache-Control", "private, no-cache, no-store, must-revalidate");
    return c.json(getCareerWorkspace(c.var.user.id));
  })
  .post(
    "/career/import",
    validate("json", importCareerPayloadSchema),
    async (c) => {
      const result = importCareerDocument(c.var.user.id, c.req.valid("json"));
      await syncUserWorkspaceWithPostgres(c.var.user.id);
      return c.json(result);
    },
  )
  .post(
    "/career/claims/verify",
    validate("json", verifyClaimPayloadSchema),
    async (c) => {
      const result = verifyOrUpdateCareerClaim(
        c.var.user.id,
        c.req.valid("json"),
      );
      await syncUserWorkspaceWithPostgres(c.var.user.id);
      return c.json(result);
    },
  )
  .post(
    "/career/claims/manual",
    validate("json", createManualClaimPayloadSchema),
    async (c) => {
      const result = createManualCareerClaim(
        c.var.user.id,
        c.req.valid("json"),
      );
      await syncUserWorkspaceWithPostgres(c.var.user.id);
      return c.json(result);
    },
  )
  .post(
    "/career/conversational",
    validate("json", conversationalUpdatePayloadSchema),
    async (c) => {
      const result = proposeConversationalCareerUpdate(
        c.var.user.id,
        c.req.valid("json"),
      );
      await syncUserWorkspaceWithPostgres(c.var.user.id);
      return c.json(result);
    },
  )
  .put(
    "/career/preferences",
    validate("json", careerPreferencesSchema),
    async (c) => {
      const result = updateCareerPreferences(
        c.var.user.id,
        c.req.valid("json"),
      );
      await syncUserWorkspaceWithPostgres(c.var.user.id);
      return c.json(result);
    },
  )
  .post("/career/preferences/reset", async (c) => {
    const result = resetCareerPreferences(c.var.user.id);
    await syncUserWorkspaceWithPostgres(c.var.user.id);
    return c.json(result);
  })
  .post(
    "/career/answers",
    validate("json", upsertReusableAnswerPayloadSchema),
    async (c) => {
      const result = upsertReusableAnswer(c.var.user.id, c.req.valid("json"));
      await syncUserWorkspaceWithPostgres(c.var.user.id);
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
    validate("json", z.object({ jobId: z.string().min(1) })),
    async (c) => {
      const result = toggleSavedJob(c.var.user.id, c.req.valid("json").jobId);
      await syncUserWorkspaceWithPostgres(c.var.user.id);
      return c.json(result);
    },
  )
  .post("/jobs/sync", async (c) => {
    const result = await syncPermittedPublicJobSources(c.var.user.id);
    await syncUserWorkspaceWithPostgres(c.var.user.id);
    return c.json(result);
  })
  .get("/tailoring", (c) => {
    c.header("Cache-Control", "private, no-cache, no-store, must-revalidate");
    const store = getUserStore(c.var.user.id);
    return c.json({ documents: store.tailoredDocuments });
  })
  .post(
    "/tailoring/generate",
    validate("json", generateTailoredDocumentPayloadSchema),
    async (c) => {
      const result = generateTailoredDocumentForJob(
        c.var.user.id,
        c.req.valid("json"),
      );
      await syncUserWorkspaceWithPostgres(c.var.user.id);
      return c.json(result);
    },
  )
  .post(
    "/tailoring/statement",
    validate("json", updateTailoredStatementPayloadSchema),
    async (c) => {
      const result = updateTailoredStatement(
        c.var.user.id,
        c.req.valid("json"),
      );
      await syncUserWorkspaceWithPostgres(c.var.user.id);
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
      }),
    ),
    (c) => {
      const { documentId, format } = c.req.valid("json");
      return c.json(exportTailoredDocument(c.var.user.id, documentId, format));
    },
  )
  .get("/applications", (c) => {
    c.header("Cache-Control", "private, no-cache, no-store, must-revalidate");
    const store = getUserStore(c.var.user.id);
    return c.json({
      applications: listApplicationsForUser(c.var.user.id),
      documents: store.tailoredDocuments,
    });
  })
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
        await assertApplicationQuota(userId);
      }
      const result = createOrPrepareApplication(userId, payload);
      await syncUserWorkspaceWithPostgres(userId);
      return c.json(result);
    },
  )
  .post(
    "/applications/approve",
    validate("json", approveApplicationPayloadSchema),
    async (c) => {
      const result = approveApplicationForSubmission(
        c.var.user.id,
        c.req.valid("json"),
      );
      await syncUserWorkspaceWithPostgres(c.var.user.id);
      return c.json(result);
    },
  )
  .post(
    "/applications/submit",
    validate("json", submitApplicationPayloadSchema),
    async (c) => {
      const result = recordApplicationSubmission(
        c.var.user.id,
        c.req.valid("json"),
      );
      await syncUserWorkspaceWithPostgres(c.var.user.id);
      return c.json(result);
    },
  )
  .post(
    "/applications/transition",
    validate("json", transitionApplicationPayloadSchema),
    async (c) => {
      const result = transitionApplicationStatus(
        c.var.user.id,
        c.req.valid("json"),
      );
      await syncUserWorkspaceWithPostgres(c.var.user.id);
      return c.json(result);
    },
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
      const isAuthentic = verifySubmissionReceiptIntegrity(app.receipt);
      return c.json({
        verified: isAuthentic,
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
  .post("/career/sync-db", async (c) => {
    return c.json(await syncUserWorkspaceWithPostgres(c.var.user.id));
  })
  .post("/career/hydrate-db", async (c) => {
    return c.json(await hydrateWorkspaceFromPostgres(c.var.user.id));
  })
  .post(
    "/career/import-ai",
    validate("json", importCareerPayloadSchema),
    async (c) => {
      const result = await importCareerDocumentWithAi(
        c.var.user.id,
        c.req.valid("json"),
      );
      await syncUserWorkspaceWithPostgres(c.var.user.id);
      return c.json(result);
    },
  )
  .post(
    "/tailoring/generate-ai",
    validate("json", generateTailoredDocumentPayloadSchema),
    async (c) => {
      const store = getUserStore(c.var.user.id);
      const verifiedClaims = store.claims.filter(
        (claim) => claim.verificationStatus === "verified",
      );
      const result = await generateTailoredDocumentWithAi(
        c.var.user.id,
        c.req.valid("json"),
        verifiedClaims,
      );
      await syncUserWorkspaceWithPostgres(c.var.user.id);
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

    return c.json({
      profile: {
        firstName,
        lastName,
        fullName: userDisplayName,
        email: c.var.user.email || "",
        phone: "", // No mock phone number
        location: store.profile.location,
        linkedinUrl: "", // No mock linkedin
        githubUrl: "", // No mock github
        portfolioUrl: "", // No mock portfolio
        currentCompany: latestExp?.organization ?? "",
        currentTitle: latestExp?.title ?? store.profile.headline,
        summary: store.profile.summary,
        workAuthorization:
          store.preferences.workAuthorizationCountries.length > 0
            ? "yes"
            : "no",
        sponsorship: store.preferences.requiresSponsorship ? "yes" : "no",
        customAnswers: Object.fromEntries(
          store.reusableAnswers
            .filter((a) => a.isApprovedForReuse)
            .map((a) => [a.questionCategory.toLowerCase(), a.verifiedAnswer]),
        ),
      },
      automationPaused: store.preferences.dailyApplicationCap <= 0,
      automationMode: store.preferences.automationMode,
      requireApprovalBeforeSubmit:
        store.preferences.requireApprovalBeforeSubmit,
      workAuthorizationCountries: store.preferences.workAuthorizationCountries,
      requiresSponsorship: store.preferences.requiresSponsorship,
      reusableAnswers: store.reusableAnswers,
      policyPreview: standardFields,
    });
  })
  .get("/privacy/export", (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(exportCandidateData(c.var.user.id));
  })
  .post("/privacy/delete", async (c) => {
    return c.json(await eraseCandidateData(c.var.user.id));
  })
  .get("/privacy/consent", (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(getCandidateConsent(c.var.user.id));
  })
  .post("/privacy/consent", validate("json", consentPayloadSchema), (c) => {
    return c.json(updateCandidateConsent(c.var.user.id, c.req.valid("json")));
  });
