import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import {
  generateInterviewFeedback,
  generateInterviewQuestionSuggestions,
} from "./ai-provider";
import { canUseAiAnalysis } from "./privacy-service";
import {
  assertResourceOwnership,
  createId,
  findVisibleJob,
  getUserStore,
} from "./store";

import type {
  generateInterviewQuestionsPayloadSchema,
  interviewRubricScoresSchema,
  mockInterviewAnswerPayloadSchema,
  upsertInterviewStoryPayloadSchema,
} from "../../schema/nextjob";
import type {
  CareerClaimItem,
  InterviewSessionItem,
  InterviewStoryItem,
  RawJobListing,
} from "./store";
import type * as z from "zod";

// ---------------------------------------------------------------------------
// Deterministic question bank (no AI dependency; AI only ever augments)
// ---------------------------------------------------------------------------

interface InterviewQuestion {
  id: string;
  text: string;
  category: "behavioral" | "role" | "company";
  difficulty: "easy" | "medium" | "hard";
}

const BEHAVIORAL_QUESTION_BANK: Array<{
  text: string;
  difficulty: InterviewQuestion["difficulty"];
}> = [
  {
    text: "Tell me about a time you had a conflict with a coworker or stakeholder. How did you resolve it?",
    difficulty: "medium",
  },
  {
    text: "Describe a project or decision of yours that failed. What did you learn from it?",
    difficulty: "hard",
  },
  {
    text: "Give an example of a time you led a team or initiative without formal authority.",
    difficulty: "hard",
  },
  {
    text: "Tell me about a time you had to deliver under a tight deadline. How did you prioritize?",
    difficulty: "medium",
  },
  {
    text: "Describe a time you received tough critical feedback. How did you respond?",
    difficulty: "medium",
  },
  {
    text: "Tell me about a time you had to make a decision with incomplete information.",
    difficulty: "hard",
  },
  {
    text: "Describe a time you collaborated across teams to deliver a shared outcome.",
    difficulty: "easy",
  },
  {
    text: "Tell me about a time you had to quickly learn a new technology or domain to succeed.",
    difficulty: "easy",
  },
];

/** Maximum role/company questions derived from a target application's job. */
const MAX_APPLICATION_QUESTIONS = 6;
/** Maximum AI-suggested questions added on top of the deterministic bank. */
const MAX_AI_QUESTIONS = 4;
/** Maximum STAR story suggestions derived from verified claims. */
const MAX_STORY_SUGGESTIONS = 6;

// ---------------------------------------------------------------------------
// Deterministic mock-answer rubric (documented heuristics)
// ---------------------------------------------------------------------------

/** Answers of at least this length count as covering the Situation and Task. */
const STAR_SITUATION_TASK_SIGNAL_MIN_LENGTH = 200;

/** Filler phrases that reduce the structure score. */
const FILLER_PHRASES = ["basically", "really", "kind of"] as const;

/** First-person phrasing or a concrete action verb signals the Action step. */
const ACTION_SIGNAL_PATTERN =
  /\b(?:i|we|my|our|led|built|created|managed|designed|implemented|delivered|drove|owned|coordinated|organized|spearheaded|launched|improved|reduced|increased|automated|migrated|negotiated|shipped)\b/i;

/** Any digit counts as a metric/number signal for the Result step. */
const METRIC_SIGNAL_PATTERN = /\d/;

const NUMBER_PATTERN = /\b\d+(?:[.,]\d+)?(?:%|k|m|b|x)?\b/g;

const ENTITY_MIN_LENGTH = 3;

interface RubricScores {
  starCompleteness: number;
  specificity: number;
  structure: number;
}

// The rubric shape is owned by the shared schema; the deterministic scorer
// below always produces values inside its 0-100 bounds.
type SchemaRubricScores = z.infer<typeof interviewRubricScoresSchema>;
const _rubricTypeGuard: RubricScores = {
  starCompleteness: 0,
  specificity: 0,
  structure: 0,
} satisfies SchemaRubricScores;
void _rubricTypeGuard;

const scoreMockAnswerRubric = (
  answer: string,
  verifiedClaims: CareerClaimItem[],
): RubricScores => {
  // STAR completeness: 100 x (present signals / 4)
  const hasContext = answer.length >= STAR_SITUATION_TASK_SIGNAL_MIN_LENGTH;
  const hasAction = ACTION_SIGNAL_PATTERN.test(answer);
  const hasMetric = METRIC_SIGNAL_PATTERN.test(answer);
  const presentSignals = [hasContext, hasContext, hasAction, hasMetric].filter(
    Boolean,
  ).length;
  const starCompleteness = Math.round((100 * presentSignals) / 4);

  // Specificity: 100 x min(1, matchedClaimEntities / 3 + numbersFound / 2)
  const answerLower = answer.toLowerCase();
  const claimEntities = verifiedClaims
    .flatMap((claim) => [claim.organization ?? "", ...claim.skills])
    .filter((entity) => entity.trim().length >= ENTITY_MIN_LENGTH);
  const matchedEntities = new Set(
    claimEntities.filter((entity) =>
      answerLower.includes(entity.trim().toLowerCase()),
    ),
  );
  const numbersFound = answer.match(NUMBER_PATTERN)?.length ?? 0;
  const specificity = Math.round(
    100 * Math.min(1, matchedEntities.size / 3 + numbersFound / 2),
  );

  // Structure: 60 base, +15 metric, +15 >= 3 sentences, +10 no filler phrases
  let structure = 60;
  if (hasMetric) {
    structure += 15;
  }
  const sentenceCount = answer
    .split(/[.!?]+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean).length;
  if (sentenceCount >= 3) {
    structure += 15;
  }
  const hasFiller = FILLER_PHRASES.some((phrase) =>
    new RegExp(`\\b${phrase}\\b`, "i").test(answer),
  );
  if (!hasFiller) {
    structure += 10;
  }

  return {
    starCompleteness,
    specificity,
    structure: Math.min(100, structure),
  };
};

const computeAggregateRubric = (
  answers: Array<{ question: string; answer: string }>,
  verifiedClaims: CareerClaimItem[],
): RubricScores => {
  if (answers.length === 0) {
    return { starCompleteness: 0, specificity: 0, structure: 0 };
  }
  const scored = answers.map((entry) =>
    scoreMockAnswerRubric(entry.answer, verifiedClaims),
  );
  const mean = (pick: (score: RubricScores) => number): number =>
    Math.round(
      scored.reduce((total, score) => total + pick(score), 0) / scored.length,
    );
  return {
    starCompleteness: mean((score) => score.starCompleteness),
    specificity: mean((score) => score.specificity),
    structure: mean((score) => score.structure),
  };
};

const buildClaimContext = (verifiedClaims: CareerClaimItem[]): string => {
  return verifiedClaims
    .map(
      (claim) =>
        `${claim.category}: ${claim.title}${claim.organization ? ` at ${claim.organization}` : ""} - ${claim.description} Skills: ${claim.skills.join(", ")}. Metrics: ${claim.metrics.join("; ")}`,
    )
    .join("\n")
    .slice(0, 4000);
};

const findOwnedSession = (
  userId: string,
  sessionId: string,
): InterviewSessionItem => {
  const store = getUserStore(userId);
  const session = store.interviewSessions.find((item) => item.id === sessionId);
  if (!session) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Mock interview session not found.",
    });
  }
  assertResourceOwnership(userId, session.userId, "mock interview session");
  return session;
};

// ---------------------------------------------------------------------------
// Upcoming interviews (applications in the interview stage)
// ---------------------------------------------------------------------------

export interface UpcomingInterviewCv {
  documentId: string;
  title: string;
  /**
   * "approved": the candidate approved this version for the application.
   * It does not claim the employer received or opened it.
   */
  source: "approved";
}

export interface UpcomingInterview {
  applicationId: string;
  roleTitle: string;
  company: string;
  interviewScheduledAt: string | null;
  cv: UpcomingInterviewCv | null;
}

const scheduledTime = (iso: string | null): number => {
  if (!iso) return Number.POSITIVE_INFINITY;
  const time = Date.parse(iso);
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
};

/**
 * Applications in the interview stage, soonest scheduled first; undated
 * interviews stay listed (last) so older records remain usable.
 */
export const listUpcomingInterviews = (userId: string): UpcomingInterview[] => {
  const store = getUserStore(userId);
  return store.applications
    .filter(
      (application) =>
        application.userId === userId && application.uiStatus === "Interview",
    )
    .map((application) => {
      const document = application.tailoredDocumentId
        ? store.tailoredDocuments.find(
            (doc) =>
              doc.id === application.tailoredDocumentId &&
              (doc.status === "approved" || doc.status === "exported"),
          )
        : undefined;
      return {
        applicationId: application.id,
        roleTitle: application.roleTitle,
        company: application.company,
        interviewScheduledAt: application.interviewScheduledAt,
        cv: document
          ? {
              documentId: document.id,
              title: document.title,
              source: "approved" as const,
            }
          : null,
      };
    })
    .sort(
      (a, b) =>
        scheduledTime(a.interviewScheduledAt) -
          scheduledTime(b.interviewScheduledAt) ||
        a.applicationId.localeCompare(b.applicationId),
    );
};

// ---------------------------------------------------------------------------
// Interview stories (STAR bank)
// ---------------------------------------------------------------------------

export const listInterviewStories = (userId: string): InterviewStoryItem[] => {
  const store = getUserStore(userId);
  return store.interviewStories;
};

export const upsertInterviewStory = (
  userId: string,
  payload: z.infer<typeof upsertInterviewStoryPayloadSchema>,
): InterviewStoryItem => {
  const store = getUserStore(userId);
  const now = new Date().toISOString();

  if (payload.id) {
    const existing = store.interviewStories.find(
      (story) => story.id === payload.id,
    );
    if (!existing) {
      throw new HttpException(HttpStatusCode.NOT_FOUND, {
        code: "error.notFound",
        message: "Interview story not found.",
      });
    }
    assertResourceOwnership(userId, existing.userId, "story");
    existing.title = payload.title;
    existing.situation = payload.situation;
    existing.task = payload.task;
    existing.action = payload.action;
    existing.result = payload.result;
    existing.sourceClaimIds = payload.sourceClaimIds;
    existing.updatedAt = now;
    return existing;
  }

  const created: InterviewStoryItem = {
    id: createId("story"),
    userId,
    title: payload.title,
    situation: payload.situation,
    task: payload.task,
    action: payload.action,
    result: payload.result,
    sourceClaimIds: payload.sourceClaimIds,
    createdAt: now,
    updatedAt: now,
  };
  store.interviewStories.unshift(created);
  return created;
};

export const deleteInterviewStory = (
  userId: string,
  storyId: string,
): boolean => {
  const store = getUserStore(userId);
  const index = store.interviewStories.findIndex(
    (story) => story.id === storyId,
  );
  if (index < 0) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Interview story not found.",
    });
  }
  assertResourceOwnership(
    userId,
    store.interviewStories[index]!.userId,
    "story",
  );
  store.interviewStories.splice(index, 1);
  return true;
};

interface StorySuggestion {
  title: string;
  situation: string;
  task: string;
  action: string;
  result: string;
  sourceClaimIds: string[];
}

/**
 * Derives STAR story drafts from VERIFIED achievement/project/experience
 * claims that carry measurable metrics. Pending, disputed, or unverified
 * claims are never used; suggestions are drafts the user must still edit.
 */
export const suggestStoriesFromClaims = (userId: string): StorySuggestion[] => {
  const store = getUserStore(userId);
  const eligibleClaims = store.claims.filter(
    (claim) =>
      claim.verificationStatus === "verified" &&
      (claim.category === "achievement" ||
        claim.category === "project" ||
        claim.category === "experience") &&
      claim.metrics.length > 0,
  );

  return eligibleClaims.slice(0, MAX_STORY_SUGGESTIONS).map((claim) => ({
    title: claim.title,
    situation: `While ${claim.title}${claim.organization ? ` at ${claim.organization}` : ""}, the team needed measurable progress on this mandate.`,
    task: `Deliver key outcomes as ${claim.title}${claim.organization ? ` at ${claim.organization}` : ""}.`,
    action: claim.description,
    result: claim.metrics.join("; "),
    sourceClaimIds: [claim.id],
  }));
};

// ---------------------------------------------------------------------------
// Question bank (deterministic-first, consent-gated AI augmentation)
// ---------------------------------------------------------------------------

export const generateQuestionBank = async (
  userId: string,
  // `useAi` defaults to false in the schema, so the caller-side input keeps it
  // optional while the deterministic bank always runs first.
  payload: z.input<typeof generateInterviewQuestionsPayloadSchema>,
): Promise<{ questions: InterviewQuestion[] }> => {
  const store = getUserStore(userId);

  const questions: InterviewQuestion[] = BEHAVIORAL_QUESTION_BANK.map(
    (entry) => ({
      id: createId("q"),
      text: entry.text,
      category: "behavioral",
      difficulty: entry.difficulty,
    }),
  );

  let job: RawJobListing | undefined;
  if (payload.applicationId) {
    const application = store.applications.find(
      (app) => app.id === payload.applicationId,
    );
    if (!application) {
      throw new HttpException(HttpStatusCode.NOT_FOUND, {
        code: "error.notFound",
        message: "Application not found.",
      });
    }
    assertResourceOwnership(userId, application.userId, "application");
    job = findVisibleJob(userId, application.jobId);
  }

  if (job) {
    for (const skill of job.requiredSkills) {
      if (
        questions.length - BEHAVIORAL_QUESTION_BANK.length >=
        MAX_APPLICATION_QUESTIONS
      ) {
        break;
      }
      questions.push({
        id: createId("q"),
        text: `Describe your experience with ${skill}.`,
        category: "role",
        difficulty: "medium",
      });
    }
    for (const skill of job.preferredSkills) {
      if (
        questions.length - BEHAVIORAL_QUESTION_BANK.length >=
        MAX_APPLICATION_QUESTIONS
      ) {
        break;
      }
      questions.push({
        id: createId("q"),
        text: `How would you approach using ${skill} at ${job.company}?`,
        category: "company",
        difficulty: "medium",
      });
    }
  }

  if (payload.useAi) {
    // Consent gate: AI augmentation requires explicit aiAnalysisConsent. It
    // never blocks or mutates the deterministic bank; failures are swallowed.
    if ((await canUseAiAnalysis(userId)) && process.env.OPENAI_API_KEY) {
      const verifiedClaims = store.claims.filter(
        (claim) => claim.verificationStatus === "verified",
      );
      const suggestions = await generateInterviewQuestionSuggestions({
        locale: payload.locale ?? "en",
        jobTitle:
          job?.title ?? store.preferences.targetRoles[0] ?? "target role",
        jobSkills: job
          ? [...job.requiredSkills, ...job.preferredSkills]
          : Array.from(
              new Set(verifiedClaims.flatMap((claim) => claim.skills)),
            ).slice(0, 12),
        claimContext: buildClaimContext(verifiedClaims),
      });
      for (const text of (suggestions ?? []).slice(0, MAX_AI_QUESTIONS)) {
        questions.push({
          id: createId("q"),
          text,
          category: "role",
          difficulty: "medium",
        });
      }
    }
  }

  return { questions };
};

// ---------------------------------------------------------------------------
// Mock interview sessions
// ---------------------------------------------------------------------------

export interface StartMockSessionInput {
  applicationId?: string | null;
  jobTitle?: string | null;
  questions: string[];
}

export const startMockSession = (
  userId: string,
  input: StartMockSessionInput,
): InterviewSessionItem => {
  const store = getUserStore(userId);

  // A dangling applicationId would violate the interview_session FK on every
  // later durable sync (tx rollback → all mutations 503), so validate
  // existence + ownership exactly like question-bank derivation does.
  if (input.applicationId) {
    const application = store.applications.find(
      (app) => app.id === input.applicationId,
    );
    if (!application) {
      throw new HttpException(HttpStatusCode.NOT_FOUND, {
        code: "error.notFound",
        message: "Application not found.",
      });
    }
    assertResourceOwnership(userId, application.userId, "application");
  }

  // Cap retained sessions (oldest sessions drop first, preserving newest-first order).
  const MAX_SESSIONS_PER_USER = 50;
  if (store.interviewSessions.length >= MAX_SESSIONS_PER_USER) {
    store.interviewSessions.sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
    store.interviewSessions = store.interviewSessions.slice(
      0,
      Math.floor(MAX_SESSIONS_PER_USER / 2),
    );
  }

  const now = new Date().toISOString();

  const session: InterviewSessionItem = {
    id: createId("session"),
    userId,
    applicationId: input.applicationId ?? null,
    jobTitle: input.jobTitle ?? null,
    questions: [...input.questions],
    answers: [],
    rubricScores: { starCompleteness: 0, specificity: 0, structure: 0 },
    aiFeedback: null,
    completedAt: null,
    createdAt: now,
  };
  store.interviewSessions.unshift(session);
  return session;
};

export const submitMockAnswer = async (
  userId: string,
  payload: z.infer<typeof mockInterviewAnswerPayloadSchema>,
): Promise<{
  session: InterviewSessionItem;
  scores: RubricScores;
  aiFeedback: string | null;
}> => {
  const store = getUserStore(userId);
  const session = findOwnedSession(userId, payload.sessionId);

  if (
    session.completedAt !== null ||
    session.answers.length >= session.questions.length
  ) {
    throw new HttpException(HttpStatusCode.BAD_REQUEST, {
      code: "error.badRequest",
      message: "Mock interview session cannot accept more answers.",
    });
  }

  // Answers must correspond to a question this session actually asked, so a
  // client cannot persist arbitrary Q/A pairs into the durable record.
  const expectedQuestion = session.questions[session.answers.length] ?? null;
  if (expectedQuestion === null || expectedQuestion !== payload.question) {
    // A retry whose response was lost replays the last accepted answer —
    // return the stored result instead of failing the session.
    const last = session.answers[session.answers.length - 1];
    if (
      last &&
      last.question === payload.question &&
      last.answer === payload.answer
    ) {
      return {
        session,
        scores: session.rubricScores,
        aiFeedback: session.aiFeedback,
      };
    }
    throw new HttpException(HttpStatusCode.BAD_REQUEST, {
      code: "error.badRequest",
      message: "Answer does not match the next session question.",
    });
  }

  session.answers.push({ question: expectedQuestion, answer: payload.answer });

  const verifiedClaims = store.claims.filter(
    (claim) => claim.verificationStatus === "verified",
  );
  const scores = scoreMockAnswerRubric(payload.answer, verifiedClaims);
  session.rubricScores = computeAggregateRubric(
    session.answers,
    verifiedClaims,
  );

  let aiFeedback: string | null = null;
  if ((await canUseAiAnalysis(userId)) && process.env.OPENAI_API_KEY) {
    aiFeedback = await generateInterviewFeedback({
      locale: payload.locale ?? "en",
      question: payload.question,
      answer: payload.answer,
      claimContext: buildClaimContext(verifiedClaims),
    });
  }
  session.aiFeedback = aiFeedback;

  return { session, scores, aiFeedback };
};

export const completeMockSession = (
  userId: string,
  sessionId: string,
): InterviewSessionItem => {
  const session = findOwnedSession(userId, sessionId);
  const store = getUserStore(userId);
  const verifiedClaims = store.claims.filter(
    (claim) => claim.verificationStatus === "verified",
  );
  session.rubricScores = computeAggregateRubric(
    session.answers,
    verifiedClaims,
  );
  session.completedAt = new Date().toISOString();
  return session;
};

export const listMockSessions = (userId: string): InterviewSessionItem[] => {
  const store = getUserStore(userId);
  return [...store.interviewSessions].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
};
