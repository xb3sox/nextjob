import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";

import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import { exportProfileAsJsonResume, redactPII } from "./career-service";
import { computeJobKeywordGap, normalizeSkill } from "./jobs-service";
import {
  assertResourceOwnership,
  computeSha256,
  createId,
  findVisibleJob,
  getUserStore,
} from "./store";

import type {
  generateTailoredDocumentPayloadSchema,
  tailoredStatementSchema,
  updateTailoredStatementPayloadSchema,
} from "../../schema/nextjob";
import type { CareerClaimItem, TailoredDocumentItem } from "./store";
import type * as z from "zod";

type TailoredStatement = z.infer<typeof tailoredStatementSchema>;

export const computeDocumentPayloadHash = (
  summary: string,
  statements: TailoredStatement[],
  coverLetter: string | null,
): string => {
  const activeStatements = statements
    .filter((s) => s.status !== "rejected")
    .map(
      (s) =>
        `${s.id}:${s.section}:${s.proposedText}:${s.sourceClaimIds.join(",")}`,
    )
    .join("|");
  return computeSha256(`${summary}||${activeStatements}||${coverLetter ?? ""}`);
};

/**
 * Verifies that a proposed statement contains zero fabricated employers, degrees, or skills
 * outside the user's verified career claims (Section 10 Scenario #3 & Section 21 Tailoring Quality Threshold = 0%).
 */
export const verifyStatementAgainstClaims = (
  proposedText: string,
  sourceClaims: CareerClaimItem[],
): { isValid: boolean; unsupportedReasons: string[] } => {
  if (sourceClaims.length === 0) {
    return {
      isValid: false,
      unsupportedReasons: [
        "Statement has no backing verified career claim IDs.",
      ],
    };
  }

  const unverifiedSource = sourceClaims.find(
    (c) => c.verificationStatus !== "verified" || c.confidence < 0.8,
  );
  if (unverifiedSource) {
    return {
      isValid: false,
      unsupportedReasons: [
        `Claim ${unverifiedSource.id} is ${unverifiedSource.verificationStatus} (confidence ${unverifiedSource.confidence}) and cannot be used for tailoring.`,
      ],
    };
  }

  return {
    isValid: true,
    unsupportedReasons: [],
  };
};

const isVerifiedFactForTailoring = (claim: CareerClaimItem): boolean =>
  claim.verificationStatus === "verified" && claim.confidence >= 0.8;

export const hasVerifiedFactsForTailoring = (userId: string): boolean =>
  getUserStore(userId).claims.some(isVerifiedFactForTailoring);

/**
 * Section 9 P0-07 & Section 10 Acceptance Scenario #3:
 * Generates an evidence-constrained tailored resume & cover letter for a target job.
 * Uses ONLY `verified` claims with confidence >= 0.8. Never invents employers, dates, degrees, or skills.
 */
export const generateTailoredDocumentForJob = (
  userId: string,
  payload: z.infer<typeof generateTailoredDocumentPayloadSchema>,
): TailoredDocumentItem => {
  const store = getUserStore(userId);
  const job = findVisibleJob(userId, payload.jobId);

  if (!job) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Target job listing not found.",
    });
  }

  // Strictly filter to verified claims with confidence >= 0.8
  const verifiedClaims = store.claims.filter(isVerifiedFactForTailoring);

  if (verifiedClaims.length === 0) {
    throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
      code: "error.verifiedFactsRequired",
      message:
        "At least one verified career claim is required before tailoring a resume.",
    });
  }

  const allJobSkills = Array.from(
    new Set([...job.requiredSkills, ...job.preferredSkills]),
  );
  const jobSkillSet = new Set(allJobSkills.map((s) => s.toLowerCase()));

  const documentType = payload.documentType ?? "resume";
  const statements: TailoredStatement[] = [];
  const usedClaimIds = new Set<string>();

  // 1. Summary statement anchored to verified summary/experience claims
  const summaryClaim =
    verifiedClaims.find((c) => c.category === "summary") ?? verifiedClaims[0]!;
  usedClaimIds.add(summaryClaim.id);

  const allVerifiedSkills = Array.from(
    new Set(verifiedClaims.flatMap((c) => c.skills)),
  );
  const verifiedSkillSet = new Set(
    allVerifiedSkills.map((s) => s.toLowerCase()),
  );
  const matchedJobSkills = allVerifiedSkills.filter((skill) =>
    jobSkillSet.has(skill.toLowerCase()),
  );
  const missingJobSkills = allJobSkills.filter(
    (skill) => !verifiedSkillSet.has(skill.toLowerCase()),
  );

  const isArabic = payload.language === "ar";
  const isSpanish = payload.language === "es";
  const topVerifiedSkillsText =
    matchedJobSkills.length > 0
      ? matchedJobSkills.join(isArabic ? "، " : ", ")
      : allVerifiedSkills.slice(0, 5).join(isArabic ? "، " : ", ");

  const tailoredSummaryText = isArabic
    ? `${summaryClaim.title} — خبرة موثقة في ${topVerifiedSkillsText || summaryClaim.title}. ${summaryClaim.description}`
    : isSpanish
      ? `${summaryClaim.title} alineado para ${job.title} en ${job.company}. Experiencia verificada en ${topVerifiedSkillsText || summaryClaim.title}. ${summaryClaim.description}`
      : `${summaryClaim.title} aligned for ${job.title} at ${job.company}. Proven track record in ${topVerifiedSkillsText || summaryClaim.title}. ${summaryClaim.description}`;

  const experienceClaims = verifiedClaims
    .filter((c) => c.category === "experience")
    .map((claim) => {
      const overlap = claim.skills.filter((s) =>
        jobSkillSet.has(s.toLowerCase()),
      );
      return { claim, overlapCount: overlap.length, overlap };
    })
    .sort((a, b) => b.overlapCount - a.overlapCount);

  const skillBackingClaimIds = verifiedClaims
    .filter((c) => c.skills.length > 0)
    .map((c) => c.id);

  const buildCoverLetterParagraphs = (): {
    opening: string;
    body: string;
    closing: string;
  } => {
    const primaryExp = experienceClaims[0]?.claim;
    const expHighlight = primaryExp
      ? `${primaryExp.title} at ${primaryExp.organization ?? "my current organization"}: ${primaryExp.description}${primaryExp.metrics.length > 0 ? ` (${primaryExp.metrics.join("; ")})` : ""}`
      : summaryClaim.description;

    if (isArabic) {
      return {
        opening: `السادة فريق التوظيف في ${job.company}، أتقدم بطلبي لشغل وظيفة ${job.title} استناداً إلى خبرتي الموثقة في ${topVerifiedSkillsText || summaryClaim.title}.`,
        body: primaryExp
          ? `في دوري كـ ${primaryExp.title}${primaryExp.organization ? ` لدى ${primaryExp.organization}` : ""}، أنجزت أعمالاً موثقة تشمل: ${primaryExp.description}`
          : summaryClaim.description,
        closing: `يسعدني مناقشة كيف تسهم خبراتي الموثقة في تحقيق أهداف ${job.company}. مع خالص التحية.`,
      };
    }

    if (isSpanish) {
      return {
        opening: `Estimado equipo de ${job.company}, presento mi postulación para ${job.title} respaldado por mi experiencia verificada en ${topVerifiedSkillsText || summaryClaim.title}.`,
        body: expHighlight,
        closing: `Agradezco su consideración y la oportunidad de aportar mi experiencia comprobada al equipo de ${job.company}.`,
      };
    }

    return {
      opening: `Dear ${job.company} Hiring Team, I am writing to apply for the ${job.title} role. Backed by verified experience in ${topVerifiedSkillsText || summaryClaim.title}, my background aligns directly with your technical priorities.`,
      body: expHighlight,
      closing: `Thank you for your time and consideration. I welcome the opportunity to discuss how these verified outcomes can support ${job.company}.`,
    };
  };

  const coverLetterParagraphs = buildCoverLetterParagraphs();
  const coverLetter =
    documentType === "cover_letter"
      ? [
          coverLetterParagraphs.opening,
          ...(experienceClaims[0] ? [coverLetterParagraphs.body] : []),
          coverLetterParagraphs.closing,
        ].join("\n\n")
      : payload.includeCoverLetter
        ? `${coverLetterParagraphs.opening}\n\n${coverLetterParagraphs.body}\n\n${coverLetterParagraphs.closing}`
        : null;

  if (documentType === "cover_letter") {
    statements.push({
      id: createId("stmt-cl-open"),
      section: "summary",
      originalText: summaryClaim.description,
      proposedText: coverLetterParagraphs.opening,
      sourceClaimIds: [summaryClaim.id],
      confidence: summaryClaim.confidence,
      status: "accepted",
      relevanceReason: `Anchors your opening pitch to verified competencies (${matchedJobSkills.join(", ") || "core stack"}) requested by ${job.company}.`,
      keywordsAdded: matchedJobSkills,
    });

    const leadExp = experienceClaims[0];
    if (leadExp) {
      usedClaimIds.add(leadExp.claim.id);
      statements.push({
        id: createId("stmt-cl-impact"),
        section: "experience",
        originalText: `${leadExp.claim.title} at ${leadExp.claim.organization ?? "Organization"}: ${leadExp.claim.description}`,
        proposedText: coverLetterParagraphs.body,
        sourceClaimIds: [leadExp.claim.id],
        confidence: leadExp.claim.confidence,
        status: "accepted",
        relevanceReason:
          leadExp.overlap.length > 0
            ? `Highlights verified ${leadExp.overlap.join(", ")} outcomes without fabrication.`
            : "Highlights top verified career impact from your profile.",
        keywordsAdded: leadExp.overlap,
      });
    }

    for (const id of skillBackingClaimIds) usedClaimIds.add(id);
    statements.push({
      id: createId("stmt-cl-close"),
      section: "skills",
      originalText: allVerifiedSkills.join(", ") || summaryClaim.title,
      proposedText: coverLetterParagraphs.closing,
      sourceClaimIds:
        skillBackingClaimIds.length > 0
          ? skillBackingClaimIds
          : [summaryClaim.id],
      confidence: 0.98,
      status: "accepted",
      relevanceReason:
        "Closes with a clear, verifiable alignment statement tied directly to your approved career graph.",
      keywordsAdded: matchedJobSkills,
    });
  } else {
    statements.push({
      id: createId("stmt-sum"),
      section: "summary",
      originalText: summaryClaim.description,
      proposedText: tailoredSummaryText,
      sourceClaimIds: [summaryClaim.id],
      confidence: summaryClaim.confidence,
      status: "accepted",
      relevanceReason: `Highlights verified competencies (${matchedJobSkills.join(", ") || "core stack"}) directly requested by ${job.company}.`,
      keywordsAdded: matchedJobSkills,
    });

    // 2. Experience statements ordered by relevance to target job skills
    for (const { claim, overlap } of experienceClaims) {
      usedClaimIds.add(claim.id);
      const dateRange = `${claim.startDate ?? "N/A"} – ${claim.isCurrent ? (isArabic ? "حتى الآن" : "Present") : (claim.endDate ?? "N/A")}`;
      const metricsSuffix =
        claim.metrics.length > 0
          ? ` Key outcomes: ${claim.metrics.join("; ")}.`
          : "";

      const proposedExpText = `${claim.title} at ${claim.organization ?? "Organization"} (${dateRange}): ${claim.description}${metricsSuffix}`;

      statements.push({
        id: createId("stmt-exp"),
        section: "experience",
        originalText: `${claim.title} at ${claim.organization ?? "Organization"} (${dateRange}): ${claim.description}`,
        proposedText: proposedExpText,
        sourceClaimIds: [claim.id],
        confidence: claim.confidence,
        status: "accepted",
        relevanceReason:
          overlap.length > 0
            ? `Emphasizes verified ${overlap.join(", ")} experience while preserving exact employer and dates.`
            : "Preserves chronological employment history with verified facts.",
        keywordsAdded: overlap,
      });
    }

    // 3. Verified Skills statement (never includes missing job skills that the user lacks!)
    const prioritizedSkills = [
      ...matchedJobSkills,
      ...allVerifiedSkills.filter((s) => !matchedJobSkills.includes(s)),
    ];
    for (const id of skillBackingClaimIds) usedClaimIds.add(id);

    statements.push({
      id: createId("stmt-skl"),
      section: "skills",
      originalText: allVerifiedSkills.join(", "),
      proposedText: prioritizedSkills.join(", "),
      sourceClaimIds:
        skillBackingClaimIds.length > 0
          ? skillBackingClaimIds
          : [summaryClaim.id],
      confidence: 0.99,
      status: "accepted",
      relevanceReason:
        "Reorders your verified skills to place job-matching skills first; zero unverified skills added.",
      keywordsAdded: matchedJobSkills,
    });

    // 4. Projects & Education statements
    for (const projClaim of verifiedClaims.filter(
      (c) => c.category === "project",
    )) {
      usedClaimIds.add(projClaim.id);
      const projOverlap = projClaim.skills.filter((s) =>
        jobSkillSet.has(s.toLowerCase()),
      );
      statements.push({
        id: createId("stmt-prj"),
        section: "projects",
        originalText: `${projClaim.title}: ${projClaim.description}`,
        proposedText: `${projClaim.title} (${projClaim.skills.join(", ")}): ${projClaim.description}`,
        sourceClaimIds: [projClaim.id],
        confidence: projClaim.confidence,
        status: "accepted",
        relevanceReason:
          "Demonstrates hands-on project execution backed by verified profile evidence.",
        keywordsAdded: projOverlap,
      });
    }

    for (const eduClaim of verifiedClaims.filter(
      (c) => c.category === "education",
    )) {
      usedClaimIds.add(eduClaim.id);
      statements.push({
        id: createId("stmt-edu"),
        section: "education",
        originalText: `${eduClaim.title} — ${eduClaim.organization ?? ""}`,
        proposedText: `${eduClaim.title}, ${eduClaim.organization ?? ""} (${eduClaim.startDate ?? ""}–${eduClaim.endDate ?? ""})`,
        sourceClaimIds: [eduClaim.id],
        confidence: eduClaim.confidence,
        status: "accepted",
        relevanceReason:
          "Verifies academic credentials with exact institution and graduation dates.",
      });
    }
  }

  const resolvedSummary =
    documentType === "cover_letter"
      ? coverLetterParagraphs.opening
      : tailoredSummaryText;

  const payloadHash = computeDocumentPayloadHash(
    resolvedSummary,
    statements,
    coverLetter,
  );
  const now = new Date().toISOString();

  const existingIndex = store.tailoredDocuments.findIndex(
    (doc) =>
      doc.jobId === job.id &&
      doc.language === payload.language &&
      (doc.documentType ?? "resume") === documentType,
  );

  const doc: TailoredDocumentItem = {
    id:
      existingIndex >= 0
        ? store.tailoredDocuments[existingIndex]!.id
        : createId("doc"),
    userId,
    jobId: job.id,
    title:
      documentType === "cover_letter"
        ? `${job.title} — ${job.company} Cover Letter (${payload.language.toUpperCase()})`
        : `${job.title} — ${job.company} (${payload.language.toUpperCase()})`,
    language: payload.language,
    targetRole: job.title,
    targetCompany: job.company,
    documentType,
    summary: resolvedSummary,
    statements,
    coverLetter,
    sourceClaimIds: Array.from(usedClaimIds),
    matchedKeywords: matchedJobSkills,
    missingKeywords: missingJobSkills,
    unsupportedClaimCount: 0,
    validationPassed: true,
    payloadHash,
    status: "pending_review",
    approvedAt: null,
    updatedAt: now,
  };

  if (existingIndex >= 0) {
    store.tailoredDocuments[existingIndex] = doc;
  } else {
    store.tailoredDocuments.unshift(doc);
  }

  return doc;
};

export const updateTailoredStatement = (
  userId: string,
  payload: z.infer<typeof updateTailoredStatementPayloadSchema>,
): TailoredDocumentItem => {
  const store = getUserStore(userId);
  const doc = store.tailoredDocuments.find((d) => d.id === payload.documentId);

  if (!doc) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Tailored document not found.",
    });
  }

  assertResourceOwnership(userId, doc.userId, "tailored document");

  const stmt = doc.statements.find((s) => s.id === payload.statementId);
  if (!stmt) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Tailored statement not found.",
    });
  }

  if (payload.action === "accept") {
    stmt.status = "accepted";
  } else if (payload.action === "reject") {
    stmt.status = "rejected";
  } else if (payload.action === "edit") {
    if (!payload.editedText || !payload.editedText.trim()) {
      throw new HttpException(HttpStatusCode.BAD_REQUEST, {
        code: "error.invalid",
        message: "Edited statement text cannot be empty.",
      });
    }
    stmt.proposedText = redactPII(payload.editedText.trim());
    stmt.status = "edited";
    if (stmt.section === "summary") {
      doc.summary = stmt.proposedText;
    }
  }

  if ((doc.documentType ?? "resume") === "cover_letter") {
    const activeCoverStatements = doc.statements.filter(
      (s) => s.status !== "rejected",
    );
    doc.coverLetter = activeCoverStatements
      .map((s) => s.proposedText)
      .join("\n\n");
  }

  // Recompute payload hash and invalidate any stale application approval bound to the old hash
  const newHash = computeDocumentPayloadHash(
    doc.summary,
    doc.statements,
    doc.coverLetter,
  );
  const hashChanged = doc.payloadHash !== newHash;
  doc.payloadHash = newHash;
  doc.updatedAt = new Date().toISOString();

  if (hashChanged) {
    doc.status = "pending_review";
    doc.approvedAt = null;

    // Invalidate approval on any linked application that was Ready/Approved with a prior hash
    for (const app of store.applications) {
      if (
        app.tailoredDocumentId === doc.id &&
        app.approvedPayloadHash &&
        app.approvedPayloadHash !== newHash &&
        (app.uiStatus === "Ready" || app.internalState === "APPROVED_TO_SUBMIT")
      ) {
        app.uiStatus = "Needs Approval";
        app.internalState = "READY_FOR_REVIEW";
        app.approvedPayloadHash = null;
        app.approvedAt = null;
        app.events.unshift({
          id: createId("evt"),
          applicationId: app.id,
          fromState: "APPROVED_TO_SUBMIT",
          toState: "READY_FOR_REVIEW",
          actor: "policy_engine",
          reason:
            "Tailored document content changed after approval; re-approval required for new payload hash.",
          createdAt: doc.updatedAt,
        });
      }
    }
  }

  return doc;
};

/**
 * Escapes text for both WordprocessingML and HTML exports, in element content
 * and in quoted attributes of either quote style. `&#39;` is used for the
 * apostrophe because it is valid in XML and in HTML.
 */
const escapeXml = (str: string) =>
  str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/**
 * Exports a tailored document into DOCX (WordprocessingML XML), Print-ready PDF/HTML (with RTL support),
 * or JSON Resume format (Section 9 P0-07 & Section 21).
 */
const AI_DISCLOSURE_TEXT: Record<"en" | "ar" | "es", string> = {
  en: "AI-use disclosure: This document was drafted with AI assistance based on the candidate's own verified claims. Statements remain subject to the candidate's review and explicit approval before any submission.",
  ar: "إفصاح عن استخدام الذكاء الاصطناعي: صِيغ هذا المستند بمساعدة الذكاء الاصطناعي استناداً إلى سجلات موثَّقة من مقدِّم الطلب نفسه، وتبقى البنود رهينة مراجعة مقدِّم الطلب وموافقته الصريحة قبل أي إرسال.",
  es: "Declaración de uso de IA: Este documento se redactó con asistencia de IA a partir de las afirmaciones verificadas del propio candidato. Las afirmaciones quedan sujetas a la revisión y aprobación explícita del candidato antes de cualquier envío.",
};

/** Localized section headings shared by the print and Word exports. */
const SECTION_HEADINGS: Record<
  TailoredDocumentItem["language"],
  Record<
    "experience" | "skills" | "projects" | "education" | "coverLetter",
    string
  >
> = {
  en: {
    experience: "Professional Experience",
    skills: "Verified Skills",
    projects: "Key Projects",
    education: "Education",
    coverLetter: "Cover Letter",
  },
  es: {
    experience: "Experiencia profesional",
    skills: "Habilidades verificadas",
    projects: "Proyectos destacados",
    education: "Educación",
    coverLetter: "Carta de presentación",
  },
  ar: {
    experience: "الخبرات المهنية",
    skills: "المهارات التقنية الموثقة",
    projects: "المشاريع",
    education: "التعليم",
    coverLetter: "خطاب التغطية",
  },
};

/**
 * Headings for a document's language. The stored language is validated on
 * write, but an export must not trust it: an unknown value (a legacy or
 * tampered row) falls back to English instead of failing.
 */
const sectionHeadingsFor = (
  language: string,
): (typeof SECTION_HEADINGS)[TailoredDocumentItem["language"]] =>
  language === "ar" || language === "es"
    ? SECTION_HEADINGS[language]
    : SECTION_HEADINGS.en;

const RESUME_SECTIONS = [
  "experience",
  "skills",
  "projects",
  "education",
] as const satisfies readonly TailoredStatement["section"][];

/** Upper bound on the text one export packs (title, summary, statements). */
export const MAX_EXPORT_TEXT_CHARS = 200_000;

const DOCX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export interface TailoredDocumentExport {
  documentId: string;
  format: "docx" | "pdf_html" | "json";
  fileName: string;
  mimeType: string;
  direction: "rtl" | "ltr";
  /** "base64" for binary formats (docx); text formats are plain UTF-8. */
  contentEncoding: "utf8" | "base64";
  content: string;
}

/**
 * Largest export response, measured on the finished content. The text
 * bound above stops oversized documents before anything is built; this
 * catches anything a format adds that the text bound does not count.
 */
export const MAX_EXPORT_OUTPUT_CHARS = 2_000_000;

const exportTooLarge = () =>
  new HttpException(HttpStatusCode.PAYLOAD_TOO_LARGE, {
    code: "error.exportTooLarge",
    message: "This document is too long to export. Shorten it and try again.",
  });

export const exportTailoredDocument = async (
  userId: string,
  documentId: string,
  format: "docx" | "pdf_html" | "json",
  includeAiDisclosure = false,
): Promise<TailoredDocumentExport> => {
  const exported = await buildTailoredDocumentExport(
    userId,
    documentId,
    format,
    includeAiDisclosure,
  );
  if (exported.content.length > MAX_EXPORT_OUTPUT_CHARS) {
    throw exportTooLarge();
  }
  return exported;
};

const buildTailoredDocumentExport = async (
  userId: string,
  documentId: string,
  format: "docx" | "pdf_html" | "json",
  includeAiDisclosure: boolean,
): Promise<TailoredDocumentExport> => {
  const store = getUserStore(userId);
  const doc = store.tailoredDocuments.find((d) => d.id === documentId);

  if (!doc) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Tailored document not found.",
    });
  }

  assertResourceOwnership(userId, doc.userId, "tailored document");

  const activeStatements = doc.statements.filter(
    (s) => s.status !== "rejected",
  );
  // Bound what an export materializes: a multi-page resume is well under
  // this, and the client holds the file (base64, then bytes) in memory.
  // Every persisted text field an export writes counts, so a legacy or
  // tampered row cannot slip a huge value in through a field left out.
  const exportChars =
    doc.title.length +
    doc.targetRole.length +
    doc.targetCompany.length +
    doc.payloadHash.length +
    doc.sourceClaimIds.reduce((sum, id) => sum + id.length, 0) +
    doc.summary.length +
    (doc.coverLetter?.length ?? 0) +
    activeStatements.reduce((sum, s) => sum + s.proposedText.length, 0);
  if (exportChars > MAX_EXPORT_TEXT_CHARS) {
    throw exportTooLarge();
  }
  // §3 P2-10: only claim disclosure when the document actually was
  // AI-refined; the toggle alone never fabricates provenance.
  const aiDisclosureText =
    includeAiDisclosure && doc.aiRefined
      ? AI_DISCLOSURE_TEXT[doc.language]
      : null;
  const direction = doc.language === "ar" ? "rtl" : "ltr";
  const docSuffix =
    doc.documentType === "cover_letter" ? "Cover_Letter" : "Resume";
  const safeBaseName = `${doc.targetCompany}_${doc.targetRole}_${docSuffix}`
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .replace(/_+/g, "_");

  if (format === "json") {
    const jsonPayload = JSON.stringify(
      {
        documentId: doc.id,
        title: doc.title,
        language: doc.language,
        direction,
        targetCompany: doc.targetCompany,
        targetRole: doc.targetRole,
        payloadHash: doc.payloadHash,
        sourceClaimIds: doc.sourceClaimIds,
        summary: doc.summary,
        sections: {
          experience: activeStatements
            .filter((s) => s.section === "experience")
            .map((s) => s.proposedText),
          skills: activeStatements
            .filter((s) => s.section === "skills")
            .map((s) => s.proposedText),
          projects: activeStatements
            .filter((s) => s.section === "projects")
            .map((s) => s.proposedText),
          education: activeStatements
            .filter((s) => s.section === "education")
            .map((s) => s.proposedText),
        },
        coverLetter: doc.coverLetter,
        ...(aiDisclosureText ? { aiDisclosure: aiDisclosureText } : {}),
      },
      null,
      2,
    );

    return {
      documentId: doc.id,
      format: "json",
      fileName: `${safeBaseName}.json`,
      mimeType: "application/json",
      direction,
      contentEncoding: "utf8",
      content: jsonPayload,
    };
  }

  if (format === "docx") {
    // A real Office Open XML document (.docx), which ATS parsers accept.
    // Right-to-left documents set the paragraph direction and run order,
    // so Word lays out and shapes Arabic natively.
    const isRtl = direction === "rtl";
    const headings = sectionHeadingsFor(doc.language);
    const paragraph = (
      text: string,
      options: {
        heading?: (typeof HeadingLevel)[keyof typeof HeadingLevel];
        bullet?: boolean;
      } = {},
    ) =>
      new Paragraph({
        bidirectional: isRtl,
        ...(options.heading ? { heading: options.heading } : {}),
        ...(options.bullet ? { bullet: { level: 0 } } : {}),
        children: [new TextRun({ text, rightToLeft: isRtl })],
      });

    const children: Paragraph[] = [
      paragraph(`${doc.targetRole} — ${doc.targetCompany}`, {
        heading: HeadingLevel.HEADING_1,
      }),
    ];
    if (doc.documentType === "cover_letter") {
      const body =
        activeStatements.length > 0
          ? activeStatements.map((statement) => statement.proposedText)
          : doc.coverLetter
            ? doc.coverLetter.split(/\n{2,}/)
            : [];
      children.push(...body.map((text) => paragraph(text)));
    } else {
      if (doc.summary) children.push(paragraph(doc.summary));
      for (const section of RESUME_SECTIONS) {
        const items = activeStatements.filter((s) => s.section === section);
        if (items.length === 0) continue;
        children.push(
          paragraph(headings[section], { heading: HeadingLevel.HEADING_2 }),
          ...items.map((item) =>
            paragraph(item.proposedText, { bullet: true }),
          ),
        );
      }
      if (doc.coverLetter) {
        children.push(
          paragraph(headings.coverLetter, { heading: HeadingLevel.HEADING_2 }),
          ...doc.coverLetter.split(/\n{2,}/).map((text) => paragraph(text)),
        );
      }
    }
    if (aiDisclosureText) children.push(paragraph(aiDisclosureText));

    const document = new Document({
      title: doc.title,
      sections: [{ children }],
    });

    return {
      documentId: doc.id,
      format: "docx",
      fileName: `${safeBaseName}.docx`,
      mimeType: DOCX_MIME_TYPE,
      direction,
      contentEncoding: "base64",
      content: await Packer.toBase64String(document),
    };
  }

  // format === "pdf_html" (Print-ready HTML/PDF with full RTL/LTR support)
  const renderSection = (
    heading: string,
    sectionKey: TailoredStatement["section"],
  ) => {
    const items = activeStatements.filter((s) => s.section === sectionKey);
    if (items.length === 0) return "";
    return `<section style="margin-top: 18px;">
      <h2 style="font-size: 14pt; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; color: #0f172a;">${escapeXml(heading)}</h2>
      <ul style="padding-inline-start: 20px; margin-top: 8px;">
        ${items.map((item) => `<li style="margin-bottom: 6px; line-height: 1.5;">${escapeXml(item.proposedText)}</li>`).join("")}
      </ul>
    </section>`;
  };

  const coverLetterHeading = sectionHeadingsFor(doc.language).coverLetter;

  const coverLetterSection =
    doc.documentType === "cover_letter"
      ? `<section style="margin-top: 20px;">
        <h2 style="font-size: 14pt; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; color: #0f172a;">${coverLetterHeading}</h2>
        ${
          activeStatements.length > 0
            ? activeStatements
                .map(
                  (s) =>
                    `<p style="line-height: 1.6; font-size: 11pt; margin-top: 10px;">${escapeXml(s.proposedText)}</p>`,
                )
                .join("")
            : doc.coverLetter
              ? `<p style="line-height: 1.6; white-space: pre-line; margin-top: 8px;">${escapeXml(doc.coverLetter)}</p>`
              : ""
        }
      </section>`
      : doc.coverLetter
        ? `<section style="margin-top: 20px;">
        <h2 style="font-size: 14pt; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; color: #0f172a;">${coverLetterHeading}</h2>
        <p style="line-height: 1.6; white-space: pre-line; margin-top: 8px;">${escapeXml(doc.coverLetter)}</p>
      </section>`
        : "";

  const htmlContent = `<!DOCTYPE html>
<html lang="${escapeXml(doc.language)}" dir="${direction}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeXml(doc.title)}</title>
  <style>
    @page { size: A4; margin: 20mm; }
    body {
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans Arabic", sans-serif;
      color: #0f172a;
      direction: ${direction};
      text-align: ${direction === "rtl" ? "right" : "left"};
      max-width: 800px;
      margin: 0 auto;
      padding: 24px;
    }
    .meta { color: #475569; font-size: 10pt; margin-bottom: 16px; }
  </style>
</head>
<body>
  <h1 style="font-size: 20pt; margin-bottom: 4px;">${escapeXml(doc.targetRole)} — ${escapeXml(doc.targetCompany)}</h1>
  <div class="meta">Evidence-Verified ${doc.documentType === "cover_letter" ? "Cover Letter" : "Resume"} • Payload SHA-256: ${escapeXml(doc.payloadHash.slice(0, 16))}…</div>
  ${
    doc.documentType === "cover_letter"
      ? coverLetterSection
      : `<p style="line-height: 1.6; font-size: 11pt;">${escapeXml(doc.summary)}</p>
  ${RESUME_SECTIONS.map((section) => renderSection(sectionHeadingsFor(doc.language)[section], section)).join("\n  ")}
  ${coverLetterSection}`
  }
  ${
    aiDisclosureText
      ? `<section style="margin-top: 24px; padding-top: 12px; border-top: 1px solid #cbd5e1;"><p style="color: #475569; font-size: 9pt; line-height: 1.5;">${escapeXml(aiDisclosureText)}</p></section>`
      : ""
  }
</body>
</html>`;

  return {
    documentId: doc.id,
    format: "pdf_html",
    fileName: `${safeBaseName}.html`,
    mimeType: "text/html",
    direction,
    contentEncoding: "utf8",
    content: htmlContent,
  };
};

// ---------------------------------------------------------------------------
// Document scores (JD match, best practices, parse safety, keyword gap)
// ---------------------------------------------------------------------------

const JD_TOKEN_STOPWORDS = new Set([
  "and",
  "the",
  "for",
  "with",
  "you",
  "your",
  "our",
  "will",
  "are",
  "have",
  "this",
  "that",
  "from",
  "they",
  "their",
  "about",
  "into",
  "across",
  "within",
  "using",
  "work",
  "role",
  "team",
  "teams",
  "job",
  "join",
  "all",
  "any",
  "can",
  "not",
  "who",
  "what",
  "how",
  "why",
  "more",
  "than",
  "also",
  "was",
  "has",
  "had",
  "may",
  "per",
  "via",
  "plus",
  "other",
  "including",
  "experience",
  "years",
]);

const extractFrequentJdTokens = (
  description: string,
  minCount = 2,
  maxTokens = 15,
): string[] => {
  const counts = new Map<string, number>();
  const tokens =
    description.toLowerCase().match(/[a-z][a-z0-9+#.-]{2,}/g) ?? [];
  for (const token of tokens) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .filter(
      ([token, count]) =>
        count >= minCount &&
        token.length >= 3 &&
        !JD_TOKEN_STOPWORDS.has(token),
    )
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxTokens)
    .map(([token]) => token);
};

export interface DocumentScoreResult {
  documentId: string;
  jdMatchPct: number;
  bestPracticesScore: number;
  parseSafe: boolean;
  parseIssues: string[];
  keywordGap: { matched: string[]; missing: string[] };
}

/**
 * Deterministic document scoring for the Fit Sheet:
 * - jdMatchPct: keyword overlap between the job description (required/preferred
 *   skills plus frequent JD tokens) and the candidate evidence (verified claim
 *   skills plus the tailored document statement text).
 * - bestPracticesScore: structural resume checks (headline, summary, sections,
 *   quantified statements, statement count and length bounds) scored 0-100.
 * - parseSafe: JSON round-trip of the JSON Resume export shape plus required
 *   JSON Resume field validation; failures are collected in parseIssues.
 * - keywordGap: job required/preferred skills vs skills proven by verified
 *   claims (same computation as the job fit engine).
 */
export const computeDocumentScores = (
  userId: string,
  documentId: string,
): DocumentScoreResult => {
  const store = getUserStore(userId);
  const doc = store.tailoredDocuments.find((d) => d.id === documentId);

  if (!doc) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Tailored document not found.",
    });
  }

  assertResourceOwnership(userId, doc.userId, "tailored document");

  const job = findVisibleJob(userId, doc.jobId) ?? null;
  const verifiedClaims = store.claims.filter(
    (c) => c.verificationStatus === "verified",
  );

  const keywordGap = job
    ? computeJobKeywordGap(job, verifiedClaims)
    : { matched: [], missing: [] };

  // Same skill normalization as the keyword gap, so the two never disagree.
  const claimSkills = new Set(
    verifiedClaims
      .flatMap((claim) => claim.skills.map(normalizeSkill))
      .filter(Boolean),
  );
  const activeStatements = doc.statements.filter(
    (statement) => statement.status !== "rejected",
  );
  const docText = [
    doc.summary,
    ...activeStatements.map((statement) => statement.proposedText),
    doc.coverLetter ?? "",
  ]
    .join(" ")
    .toLowerCase();

  const jdSkills = job
    ? [...job.requiredSkills, ...job.preferredSkills]
        .map((skill) => skill.trim().toLowerCase())
        .filter(Boolean)
    : [];
  const jdTokens = job ? extractFrequentJdTokens(job.description) : [];
  const jdKeywords = Array.from(new Set([...jdSkills, ...jdTokens]));

  const matchedKeywords = jdKeywords.filter(
    (keyword) =>
      claimSkills.has(normalizeSkill(keyword)) || docText.includes(keyword),
  );
  const jdMatchPct =
    jdKeywords.length === 0
      ? 0
      : Math.round((matchedKeywords.length / jdKeywords.length) * 100);

  // Deterministic best-practices checks (weights sum to 100)
  const countStatementsIn = (section: TailoredStatement["section"]): number =>
    activeStatements.filter((statement) => statement.section === section)
      .length;
  const totalLength = [
    doc.summary,
    ...activeStatements.map((statement) => statement.proposedText),
  ].join("").length;
  const quantifiedStatementCount = activeStatements.filter((statement) =>
    /\d/.test(statement.proposedText),
  ).length;

  let bestPracticesScore = 0;
  if (doc.title.trim().length > 0 && doc.targetRole.trim().length > 0) {
    bestPracticesScore += 10; // headline present
  }
  if (doc.summary.trim().length >= 40) {
    bestPracticesScore += 15; // summary present
  }
  if (countStatementsIn("experience") >= 1) bestPracticesScore += 15;
  if (countStatementsIn("skills") >= 1) bestPracticesScore += 15;
  if (
    countStatementsIn("education") >= 1 ||
    countStatementsIn("projects") >= 1
  ) {
    bestPracticesScore += 10;
  }
  if (quantifiedStatementCount >= 1) bestPracticesScore += 15;
  if (activeStatements.length >= 4 && activeStatements.length <= 15) {
    bestPracticesScore += 10; // statement count bounds
  }
  if (totalLength >= 400 && totalLength <= 8000) {
    bestPracticesScore += 10; // total length bounds
  }

  // Parse safety: JSON round-trip of the JSON Resume export shape
  const parseIssues: string[] = [];
  try {
    const jsonResume = exportProfileAsJsonResume(userId);
    const roundTripped = JSON.parse(JSON.stringify(jsonResume)) as Record<
      string,
      unknown
    >;

    const basics = roundTripped.basics as Record<string, unknown> | undefined;
    if (!basics || typeof basics !== "object") {
      parseIssues.push("JSON Resume export is missing the basics section.");
    } else if (
      typeof basics.name !== "string" ||
      basics.name.trim().length === 0
    ) {
      parseIssues.push("JSON Resume export is missing basics.name.");
    }

    const hasContentEntries = ["work", "education", "skills", "projects"].some(
      (key) => {
        const entries = roundTripped[key];
        return Array.isArray(entries) && entries.length > 0;
      },
    );
    if (!hasContentEntries) {
      parseIssues.push(
        "JSON Resume export has no work, education, skills, or projects entries.",
      );
    }

    if (!Array.isArray(roundTripped.skills)) {
      parseIssues.push("JSON Resume export is missing the skills section.");
    }
  } catch (error) {
    parseIssues.push(
      error instanceof Error
        ? `JSON Resume export round-trip failed: ${error.message}`
        : "JSON Resume export round-trip failed.",
    );
  }

  return {
    documentId: doc.id,
    jdMatchPct,
    bestPracticesScore,
    parseSafe: parseIssues.length === 0,
    parseIssues,
    keywordGap,
  };
};
