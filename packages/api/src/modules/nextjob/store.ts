import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";

import { HttpStatusCode } from "@workspace/shared/constants";
import { onUserDeleted } from "@workspace/shared/events";
import { logger } from "@workspace/shared/logger";
import { HttpException } from "@workspace/shared/utils";

import {
  boardKey,
  configuredJobBoards,
  importedBoardKey,
} from "./job-board-permissions";

import type {
  applicationItemSchema,
  pendingReplySchema,
  careerClaimItemSchema,
  careerEvidenceItemSchema,
  careerPreferencesSchema,
  careerRevisionItemSchema,
  interviewSessionItemSchema,
  interviewStoryItemSchema,
  jobWithFitSchema,
  networkContactItemSchema,
  notificationStateSchema,
  pushDeviceItemSchema,
  referralRequestItemSchema,
  reusableAnswerItemSchema,
  submissionReceiptSchema,
  tailoredDocumentItemSchema,
} from "../../schema/nextjob";
import type { PostingFlag } from "./posting-guard";
import type * as z from "zod";

export type CareerClaimItem = z.infer<typeof careerClaimItemSchema>;
export type CareerEvidenceItem = z.infer<typeof careerEvidenceItemSchema>;
export type CareerRevisionItem = z.infer<typeof careerRevisionItemSchema>;
export type CareerPreferences = z.infer<typeof careerPreferencesSchema>;
export type ReusableAnswerItem = z.infer<typeof reusableAnswerItemSchema>;
export type JobWithFitItem = z.infer<typeof jobWithFitSchema>;
export type TailoredDocumentItem = z.infer<typeof tailoredDocumentItemSchema>;
export type ApplicationItem = z.infer<typeof applicationItemSchema>;
export type SubmissionReceiptItem = z.infer<typeof submissionReceiptSchema>;
export type InterviewStoryItem = z.infer<typeof interviewStoryItemSchema>;
export type InterviewSessionItem = z.infer<typeof interviewSessionItemSchema>;
export type NetworkContactItem = z.infer<typeof networkContactItemSchema>;
export type ReferralRequestItem = z.infer<typeof referralRequestItemSchema>;
export type PushDeviceItem = z.infer<typeof pushDeviceItemSchema>;
export type NotificationState = z.infer<typeof notificationStateSchema>;

export interface RawJobListing {
  id: string;
  externalId: string;
  sourceName: string;
  sourceUrl: string;
  title: string;
  company: string;
  location: string;
  workMode: "remote" | "hybrid" | "on-site" | "any";
  employmentType: string;
  seniorityLevel: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  description: string;
  requiredSkills: string[];
  preferredSkills: string[];
  requiredExperienceYears: number | null;
  requiredEducation: string | null;
  sponsorshipAvailable: boolean | null;
  allowedCountries: string[];
  status: "active" | "expired" | "unlisted";
  postedAt: string | null;
  feedBoard?: string;
  firstSeenAt?: string;
  lastVerifiedAt?: string;
  /**
   * Posting-tampering / prompt-injection flags computed by the posting guard
   * (`posting-guard.ts`). Undefined for listings that have not been inspected.
   * Advisory only: flags inform the human reviewer, never block.
   */
  postingFlags?: PostingFlag[];
  /**
   * The user who captured this listing from a job page. Captured listings are
   * private to that user; `null`/absent means a public catalog listing.
   */
  capturedByUserId?: string | null;
}

/** Contact details shared with application forms; "" when not given. */
export interface CandidateContact {
  phone: string;
  linkedinUrl: string;
  githubUrl: string;
  portfolioUrl: string;
}

export const EMPTY_CONTACT: Readonly<CandidateContact> = {
  phone: "",
  linkedinUrl: "",
  githubUrl: "",
  portfolioUrl: "",
};

export interface UserCareerStore {
  pendingEmployerReplies: z.infer<typeof pendingReplySchema>[];
  userId: string;
  profile: {
    id: string;
    userId: string;
    headline: string;
    summary: string;
    location: string;
    yearsOfExperience: number;
    contact: CandidateContact;
  };
  claims: CareerClaimItem[];
  evidence: CareerEvidenceItem[];
  revisions: CareerRevisionItem[];
  preferences: CareerPreferences;
  reusableAnswers: ReusableAnswerItem[];
  savedJobIds: Set<string>;
  tailoredDocuments: TailoredDocumentItem[];
  applications: ApplicationItem[];
  receipts: SubmissionReceiptItem[];
  interviewStories: InterviewStoryItem[];
  interviewSessions: InterviewSessionItem[];
  contacts: NetworkContactItem[];
  referrals: ReferralRequestItem[];
  pushDevices: PushDeviceItem[];
  notificationState: NotificationState;
  /**
   * Real pause flag for browser-extension automation. Toggling it must never
   * rewrite `preferences.dailyApplicationCap`; the autofill bundle reports
   * `automationPaused: this flag OR cap <= 0`.
   */
  automationPaused: boolean;
  /**
   * Set once `updateNotificationPreferences` mutates `notificationState` in
   * memory so an overlapping hydration cannot revert the user's change.
   */
  notificationStateDirty?: boolean;
  /**
   * Set once `hydrateWorkspaceFromPostgres` has merged the persisted
   * PostgreSQL state into this store (per process). `requireDurableSync` /
   * sync must hydrate before their first write: a fresh (empty or seeded)
   * store with an empty `savedJobIds` set would otherwise full-replace-wipe
   * the persisted `saved_job` rows on its first durable sync.
   */
  postgresHydrated?: boolean;
  /**
   * `career_profile.version` when this store was hydrated (0 when the
   * workspace has never been persisted). The durable sync claims the next
   * version and stops with a conflict if another writer persisted first.
   */
  workspaceVersion?: number;
  /**
   * The slices a hydration loaded (see `WORKSPACE_SLICES`). Unset means the
   * whole workspace: in-memory mode, or a full hydration. A store with only
   * some slices is read-only: the durable sync refuses it, because it has no
   * persisted copy of the slices it never read to compare against.
   */
  hydratedSlices?: ReadonlySet<WorkspaceSlice>;
  /**
   * What PostgreSQL holds for this workspace, as of the hydration or the last
   * durable sync. The sync writes only items whose fingerprint differs and
   * deletes only ids listed here that the store no longer holds.
   */
  persisted?: PersistedWorkspace;
}

/**
 * Fingerprints of the persisted copy of each item, keyed by id (push devices
 * by Expo token). An empty fingerprint means "in PostgreSQL, but rewrite it".
 * A null singleton has no row, or a row that must be rewritten.
 */
export interface PersistedWorkspace {
  profile: string | null;
  preferences: string | null;
  notificationState: string | null;
  claims: Map<string, string>;
  evidenceIds: Set<string>;
  documents: Map<string, string>;
  applications: Map<string, string>;
  eventIds: Set<string>;
  savedJobIds: Set<string>;
  interviewStories: Map<string, string>;
  interviewSessions: Map<string, string>;
  contacts: Map<string, string>;
  referrals: Map<string, string>;
  pushDevices: Map<string, string>;
  reusableAnswers: Map<string, string>;
}

/**
 * The parts of a workspace a hydration can load on their own. Profile and
 * preferences (and the workspace version) are always loaded. A read route
 * declares the slices it reads; everything else loads all of them.
 */
export const WORKSPACE_SLICES = [
  "claims",
  "documents",
  "receipts",
  "applications",
  "savedJobs",
  "interview",
  "network",
  "devices",
  "notifications",
  "answers",
  "catalog",
] as const;

export type WorkspaceSlice = (typeof WORKSPACE_SLICES)[number];

/** Whether `store` holds only some slices, and so must never be persisted. */
export const isPartialWorkspace = (store: UserCareerStore): boolean =>
  store.hydratedSlices !== undefined &&
  store.hydratedSlices.size < WORKSPACE_SLICES.length;

/**
 * Candidate consent record (GDPR). Consent gates:
 * - `dataProcessingConsent`: lawful basis for processing career data (TOS).
 * - `aiAnalysisConsent`: LLM-assisted CV import / tailoring refinement; when
 *   false the AI provider falls back to the deterministic path.
 * - `autoApplyConsent`: bounded autopilot prepare (`auto_apply` mode); when
 *   false the autopilot tick is skipped.
 */
export interface ConsentRecord {
  userId: string;
  dataProcessingConsent: boolean;
  aiAnalysisConsent: boolean;
  autoApplyConsent: boolean;
  /**
   * The user has made a choice (a stored record exists). Until then every
   * consent is off and the app asks once.
   */
  hasChosen: boolean;
  updatedAt: string;
}

/** Maximum distinct job pages a single user may capture into the catalog. */
export const MAX_CAPTURED_JOBS_PER_USER = 50;

export const computeSha256 = (payload: string): string => {
  return createHash("sha256").update(payload).digest("hex");
};

export const normalizeToken = (value: string): string => {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#.\s-]/gu, "");
};

/**
 * Words used to match a webhook's company or title hint to an application:
 * `normalizeToken`, split on ASCII whitespace, `.` and `-`, deduplicated.
 * The separators are literal characters so the same split can run in SQL
 * independent of the database locale (migration 0021).
 */
export const toMatchTokens = (value: string): string[] => [
  ...new Set(
    normalizeToken(value)
      .split(/[ \t\n\v\f\r.-]+/u)
      .filter((token) => token.length > 0),
  ),
];

/**
 * The webhook match rule on word sets: one contains the other. Two empty
 * sets never match. Indexable in PostgreSQL as `@>` / `<@` on `text[]`.
 */
export const matchTokenSetsOverlapFully = (
  field: readonly string[],
  hint: readonly string[],
): boolean => {
  if (field.length === 0 || hint.length === 0) {
    return false;
  }
  const fieldSet = new Set(field);
  const hintSet = new Set(hint);
  return (
    hint.every((token) => fieldSet.has(token)) ||
    field.every((token) => hintSet.has(token))
  );
};

export const computeJobFingerprint = (
  company: string,
  title: string,
  location: string,
): string => {
  const canonical = `${normalizeToken(company)}|${normalizeToken(title)}|${normalizeToken(location)}`;
  return computeSha256(canonical);
};

const createInitialPublicJobListings = (): RawJobListing[] => [
  {
    id: "job-remotive-101",
    externalId: "remotive-101",
    sourceName: "Remotive Public Feed",
    sourceUrl:
      "https://remotive.com/remote-jobs/software-dev/senior-full-stack-engineer-101",
    title: "Senior Full-Stack Engineer",
    company: "Acme Cloud Systems",
    location: "Remote (Global)",
    workMode: "remote",
    employmentType: "full-time",
    seniorityLevel: "Senior",
    salaryMin: 145000,
    salaryMax: 175000,
    salaryCurrency: "USD",
    description:
      "Lead architecture and delivery of distributed TypeScript, Next.js, Hono, and PostgreSQL services for enterprise customers. Build reliable automation workflows and high-throughput APIs.",
    requiredSkills: ["TypeScript", "React", "Next.js", "Node.js", "PostgreSQL"],
    preferredSkills: ["Hono", "Drizzle", "Docker", "Playwright"],
    requiredExperienceYears: 5,
    requiredEducation: "Bachelor's in Computer Science or equivalent",
    sponsorshipAvailable: true,
    allowedCountries: ["Global", "US", "UK", "UAE", "DE", "CA"],
    status: "active",
    postedAt: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
  },
  {
    id: "job-greenhouse-102",
    externalId: "greenhouse-102",
    sourceName: "Greenhouse Public Board",
    sourceUrl: "https://boards.greenhouse.io/AcmeCloudSystems/jobs/102",
    title: "Senior Full-Stack Engineer",
    company: "Acme Cloud Systems",
    location: "Remote (Global)",
    workMode: "remote",
    employmentType: "full-time",
    seniorityLevel: "Senior",
    salaryMin: 145000,
    salaryMax: 175000,
    salaryCurrency: "USD",
    description:
      "Duplicate cross-posted listing from Greenhouse for Senior Full-Stack Engineer at Acme Cloud Systems.",
    requiredSkills: ["TypeScript", "React", "Next.js", "Node.js", "PostgreSQL"],
    preferredSkills: ["Hono", "Drizzle", "Docker"],
    requiredExperienceYears: 5,
    requiredEducation: "Bachelor's in Computer Science or equivalent",
    sponsorshipAvailable: true,
    allowedCountries: ["Global", "US", "UK", "UAE", "DE", "CA"],
    status: "active",
    postedAt: new Date(Date.now() - 42 * 60 * 1000).toISOString(),
  },
  {
    id: "job-lever-203",
    externalId: "lever-203",
    sourceName: "Ashby Direct Career Page",
    sourceUrl:
      "https://jobs.ashbyhq.com/novapay/staff-ai-platform-engineer-203",
    title: "Staff AI Platform Engineer",
    company: "NovaPay",
    location: "London, UK / Hybrid",
    workMode: "hybrid",
    employmentType: "full-time",
    seniorityLevel: "Staff",
    salaryMin: 160000,
    salaryMax: 195000,
    salaryCurrency: "USD",
    description:
      "Architect evidence-backed AI agents, evaluation harnesses, and low-latency TypeScript/Python microservices for regulated financial workflows.",
    requiredSkills: ["TypeScript", "Node.js", "PostgreSQL", "AI Agents"],
    preferredSkills: ["Python", "Kubernetes", "OpenTelemetry", "Zod"],
    requiredExperienceYears: 6,
    requiredEducation: "Bachelor's in Computer Science",
    sponsorshipAvailable: true,
    allowedCountries: ["UK", "UAE", "Global", "US"],
    status: "active",
    postedAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: "job-remotive-304",
    externalId: "remotive-304",
    sourceName: "Remotive Public Feed",
    sourceUrl:
      "https://remotive.com/remote-jobs/software-dev/principal-frontend-architect-304",
    title: "Principal Frontend Architect",
    company: "Orbit Design Labs",
    location: "Remote (EMEA & Americas)",
    workMode: "remote",
    employmentType: "full-time",
    seniorityLevel: "Principal",
    salaryMin: 155000,
    salaryMax: 185000,
    salaryCurrency: "USD",
    description:
      "Own our accessible WCAG 2.2 AA design system, RTL Arabic/English localization architecture, and Next.js App Router performance.",
    requiredSkills: [
      "TypeScript",
      "React",
      "Next.js",
      "Tailwind CSS",
      "Accessibility",
    ],
    preferredSkills: ["Playwright", "Design Systems", "i18n"],
    requiredExperienceYears: 5,
    requiredEducation: null,
    sponsorshipAvailable: false,
    allowedCountries: ["Global", "US", "UK", "UAE"],
    status: "active",
    postedAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: "job-greenhouse-405",
    externalId: "greenhouse-405",
    sourceName: "Greenhouse Public Board",
    sourceUrl: "https://boards.greenhouse.io/aegisdefense/jobs/405",
    title: "Embedded Rust Security Engineer",
    company: "Aegis Defense Systems",
    location: "Arlington, VA (On-site)",
    workMode: "on-site",
    employmentType: "full-time",
    seniorityLevel: "Senior",
    salaryMin: 170000,
    salaryMax: 210000,
    salaryCurrency: "USD",
    description:
      "Develop bare-metal Rust firmware for defense hardware. Active Top Secret clearance and on-site presence in Virginia required.",
    requiredSkills: ["Rust", "Embedded C", "RTOS", "Hardware Security"],
    preferredSkills: ["FPGA", "ARM TrustZone"],
    requiredExperienceYears: 8,
    requiredEducation: "Master's in Electrical Engineering or Computer Science",
    sponsorshipAvailable: false,
    allowedCountries: ["US-Citizen-Only"],
    status: "active",
    postedAt: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: "job-remotive-506",
    externalId: "remotive-506",
    sourceName: "Remotive Public Feed",
    sourceUrl:
      "https://remotive.com/remote-jobs/software-dev/legacy-backend-developer-506",
    title: "Backend Node.js Engineer (Closed)",
    company: "Sunset Ventures",
    location: "Remote",
    workMode: "remote",
    employmentType: "full-time",
    seniorityLevel: "Mid",
    salaryMin: 110000,
    salaryMax: 130000,
    salaryCurrency: "USD",
    description:
      "Historical listing retained for application tracking continuity. This position has expired and is closed to new submissions.",
    requiredSkills: ["TypeScript", "Node.js", "PostgreSQL"],
    preferredSkills: ["Redis"],
    requiredExperienceYears: 3,
    requiredEducation: null,
    sponsorshipAvailable: true,
    allowedCountries: ["Global"],
    status: "expired",
    postedAt: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString(),
  },
];

interface NextJobGlobalStore {
  userStores: Map<string, UserCareerStore>;
  globalJobCatalog: RawJobListing[];
  /** Centralized per-user consent records (see `ConsentRecord`). */
  userConsents: Map<string, ConsentRecord>;
  /** Per-user capture budget counters for the extension capture flow. */
  captureBudgets: Map<string, number>;
  /** Catalog listings known to exist in PostgreSQL (written or read back). */
  persistedJobIds: Set<string>;
  /** Epoch ms of the last full catalog read from PostgreSQL (0 = never). */
  catalogRefreshedAt: number;
  /**
   * Accounts deleted while this process ran. In-flight requests that
   * hydrated one of them stop serving it (`getUserStore` refuses). User ids
   * are never reused, so the set only grows by one per deletion.
   */
  deletedUserIds: Set<string>;
}

const globalForNextJob = globalThis as typeof globalThis & {
  __nextjobGlobalStore?: NextJobGlobalStore;
};

const getGlobalStoreState = (): NextJobGlobalStore => {
  if (!globalForNextJob.__nextjobGlobalStore) {
    globalForNextJob.__nextjobGlobalStore = {
      userStores: new Map<string, UserCareerStore>(),
      globalJobCatalog: createInitialJobCatalog(),
      userConsents: new Map<string, ConsentRecord>(),
      captureBudgets: new Map<string, number>(),
      persistedJobIds: new Set<string>(),
      catalogRefreshedAt: 0,
      deletedUserIds: new Set<string>(),
    };
  }
  return globalForNextJob.__nextjobGlobalStore;
};

/**
 * Centralized consent storage shared by the privacy service and the consent
 * enforcement points (autopilot, AI provider).
 */
export const getUserConsentStore = (): Map<string, ConsentRecord> => {
  return getGlobalStoreState().userConsents;
};

/**
 * Consumes one unit of the per-user capture budget. Throws 429 when the user
 * has already captured `MAX_CAPTURED_JOBS_PER_USER` distinct job pages.
 * Callers consume before any paid work (the AI refinement) and refund with
 * `refundCaptureBudget` if the capture does not complete.
 */
const captureBudgetExhausted = () =>
  new HttpException(HttpStatusCode.TOO_MANY_REQUESTS, {
    code: "error.rateLimited",
    message: `Captured job limit reached. You can capture up to ${MAX_CAPTURED_JOBS_PER_USER} jobs; please clean up your saved jobs or try again later.`,
  });

/** How long a capture's budget reservation stays live without a listing. */
export const CAPTURE_CLAIM_TTL_MINUTES = 10;

const captureInProgress = () =>
  new HttpException(HttpStatusCode.CONFLICT, {
    code: "error.captureInProgress",
    message: "This page is already being captured. Try again in a moment.",
  });

/**
 * Reserves one unit of the capture budget for capturing `jobId` (the
 * capture's stable listing id). Shared by every instance and decided under
 * a per-user transaction lock, so concurrent captures cannot overspend; a
 * concurrent capture of the same page gets 409. Used = the user's stored
 * captured listings + live claims without a listing yet. Fails closed: a
 * capture spends model tokens.
 */
/** The per-user budget lock was held by another decision right now. */
const BUDGET_LOCK_BUSY = "capture-budget-lock-busy";

const isBudgetLockBusy = (error: unknown): boolean =>
  error instanceof Error && error.message === BUDGET_LOCK_BUSY;

const BUDGET_LOCK_ATTEMPTS = 5;
const BUDGET_LOCK_RETRY_MS = 60;

const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * A budget decision takes milliseconds, so a busy lock is retried a few
 * times outside any transaction (no pooled connection is held while
 * waiting) before the caller gets a retryable 409.
 */
const claimCaptureBudgetWithRetry = async (
  userId: string,
  jobId: string,
): Promise<string> => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await claimCaptureBudgetInPostgres(userId, jobId);
    } catch (error) {
      if (!isBudgetLockBusy(error)) {
        throw error;
      }
      if (attempt >= BUDGET_LOCK_ATTEMPTS) {
        throw captureInProgress();
      }
      await pause(BUDGET_LOCK_RETRY_MS * attempt);
    }
  }
};

const claimCaptureBudgetInPostgres = async (
  userId: string,
  jobId: string,
): Promise<string> => {
  const { db } = await import("@workspace/db/server");
  const { sql } = await import("@workspace/db");
  const attempt = randomUUID();
  try {
    await db.transaction(async (tx) => {
      // Never queue on the lock: a waiting transaction holds a pooled
      // connection. Another budget decision for this user is running now.
      const [lock] = await tx.execute<{ locked: boolean }>(
        sql`select pg_try_advisory_xact_lock(hashtextextended(${`capture-budget:${userId}`}, 0)) as locked`,
      );
      if (!lock?.locked) {
        throw new Error(BUDGET_LOCK_BUSY);
      }
      // A stale claim for the same page (an earlier attempt that never
      // finished) is taken over; a live one means a capture is running.
      const claimed = await tx.execute<{ job_id: string }>(
        sql`insert into "capture_claim" ("job_id", "user_id", "attempt", "created_at")
            values (${jobId}, ${userId}, ${attempt}, now())
            on conflict ("job_id") do update set "created_at" = now(), "attempt" = excluded."attempt"
            where "capture_claim"."created_at" < now() - make_interval(mins => ${CAPTURE_CLAIM_TTL_MINUTES})
            returning "job_id"`,
      );
      if (claimed.length === 0) {
        throw captureInProgress();
      }
      const [row] = await tx.execute<{ used: number }>(
        sql`select (
              (select count(*) from "job_listing" where "captured_by_user_id" = ${userId})
              + (select count(*) from "capture_claim" c
                 where c."user_id" = ${userId}
                   and c."created_at" > now() - make_interval(mins => ${CAPTURE_CLAIM_TTL_MINUTES})
                   and not exists (select 1 from "job_listing" l where l."id" = c."job_id"))
            )::int as used`,
      );
      if (
        (row?.used ?? Number.POSITIVE_INFINITY) > MAX_CAPTURED_JOBS_PER_USER
      ) {
        // Throwing rolls the claim back.
        throw captureBudgetExhausted();
      }
    });
  } catch (error) {
    if (error instanceof HttpException || isBudgetLockBusy(error)) {
      throw error;
    }
    logger.error("Capture budget store unavailable", { userId, error });
    throw new HttpException(HttpStatusCode.SERVICE_UNAVAILABLE, {
      code: "error.serviceUnavailable",
      message:
        "Job capture is temporarily unavailable. Please try again shortly.",
    });
  }
  return attempt;
};

/**
 * A unit of capture budget held by one capture attempt. Pass it back to
 * `refundCaptureBudget` if the capture does not complete. The model call a
 * capture makes is bounded (30 s), far inside the claim's lifetime, so a
 * running attempt never loses its claim.
 */
export interface CaptureBudgetClaim {
  jobId: string;
  /** Identifies the attempt in PostgreSQL; absent in in-memory mode. */
  attempt?: string;
}

export const consumeCaptureBudget = async (
  userId: string,
  jobId: string,
): Promise<CaptureBudgetClaim> => {
  if (process.env.DATABASE_URL) {
    return {
      jobId,
      attempt: await claimCaptureBudgetWithRetry(userId, jobId),
    };
  }

  const { captureBudgets } = getGlobalStoreState();
  const used = captureBudgets.get(userId) ?? 0;
  if (used >= MAX_CAPTURED_JOBS_PER_USER) {
    throw captureBudgetExhausted();
  }
  captureBudgets.set(userId, used + 1);
  return { jobId };
};

/** Returns the unit a capture consumed when that capture did not complete. */
export const refundCaptureBudget = async (
  userId: string,
  claim: CaptureBudgetClaim,
): Promise<void> => {
  if (process.env.DATABASE_URL) {
    if (!claim.attempt) {
      return;
    }
    try {
      const { db } = await import("@workspace/db/server");
      const { sql } = await import("@workspace/db");
      // Only this attempt's claim: after a takeover it belongs to another.
      await db.execute(
        sql`delete from "capture_claim"
            where "job_id" = ${claim.jobId} and "user_id" = ${userId} and "attempt" = ${claim.attempt}`,
      );
    } catch (error) {
      // The claim expires on its own after CAPTURE_CLAIM_TTL_MINUTES.
      logger.error("Capture budget refund failed", { userId, error });
    }
    return;
  }

  const { captureBudgets } = getGlobalStoreState();
  const used = captureBudgets.get(userId) ?? 0;
  if (used <= 1) {
    captureBudgets.delete(userId);
  } else {
    captureBudgets.set(userId, used - 1);
  }
};

/**
 * Clears the per-user capture budget counter (used by GDPR erasure so no
 * userId-keyed residue survives a right-to-be-forgotten request).
 */
export const deleteUserCaptureBudget = (userId: string): void => {
  getGlobalStoreState().captureBudgets.delete(userId);
};

/**
 * Drops the listings `userId` captured from this process's catalog (after
 * erasure removed their rows). Other processes catch up on the user's next
 * hydration, which reconciles their captures with PostgreSQL.
 */
export const dropCapturedListingsFromProcess = (
  userId: string,
  {
    keepIds = new Set(),
    onlyPersisted = false,
  }: {
    /** Captures PostgreSQL still has. */
    keepIds?: ReadonlySet<string>;
    /**
     * Leave listings this process has not written yet: a concurrent
     * request captured them and its own sync will store them.
     */
    onlyPersisted?: boolean;
  } = {},
): void => {
  const state = getGlobalStoreState();
  const dropped = state.globalJobCatalog.filter(
    (job) =>
      job.capturedByUserId === userId &&
      !keepIds.has(job.id) &&
      (!onlyPersisted || state.persistedJobIds.has(job.id)),
  );
  if (dropped.length === 0) {
    return;
  }
  const droppedIds = new Set(dropped.map((job) => job.id));
  state.globalJobCatalog = state.globalJobCatalog.filter(
    (job) => !droppedIds.has(job.id),
  );
  for (const id of droppedIds) {
    state.persistedJobIds.delete(id);
  }
};

const createSeedStoreForUser = (userId: string): UserCareerStore => {
  const profileId = `prof-${userId}`;
  const initialEvidenceId = `ev-seed-${userId}`;
  const now = new Date().toISOString();

  const claims: CareerClaimItem[] = [
    {
      id: `claim-summary-${userId}`,
      userId,
      profileId,
      evidenceId: initialEvidenceId,
      category: "summary",
      title: "Senior Full-Stack & AI Systems Engineer",
      organization: null,
      location: "Remote",
      startDate: null,
      endDate: null,
      isCurrent: true,
      description:
        "Senior Full-Stack Engineer with 6+ years building TypeScript, Next.js, Hono, and PostgreSQL platforms with evidence-backed AI workflows and WCAG 2.2 AA accessible interfaces.",
      skills: [
        "TypeScript",
        "Next.js",
        "React",
        "Node.js",
        "PostgreSQL",
        "Hono",
      ],
      metrics: [
        "Reduced application data entry time by 78%",
        "99.95% API uptime",
      ],
      verificationStatus: "verified",
      confidence: 0.98,
      conflictWithClaimId: null,
      conflictDetails: null,
      updatedAt: now,
    },
    {
      id: `claim-exp-1-${userId}`,
      userId,
      profileId,
      evidenceId: initialEvidenceId,
      category: "experience",
      title: "Senior Software Engineer",
      organization: "CloudScale Technologies",
      location: "Remote",
      startDate: "2022-03",
      endDate: null,
      isCurrent: true,
      description:
        "Architected modular TypeScript monorepo services using Next.js App Router, Hono RPC, Drizzle ORM, and PostgreSQL serving 120,000+ monthly active users.",
      skills: [
        "TypeScript",
        "Next.js",
        "React",
        "Hono",
        "Drizzle",
        "PostgreSQL",
        "Tailwind CSS",
      ],
      metrics: [
        "Improved p95 API latency by 42%",
        "Delivered bilingual English and Arabic RTL web platform",
      ],
      verificationStatus: "verified",
      confidence: 0.96,
      conflictWithClaimId: null,
      conflictDetails: null,
      updatedAt: now,
    },
    {
      id: `claim-exp-2-${userId}`,
      userId,
      profileId,
      evidenceId: initialEvidenceId,
      category: "experience",
      title: "Full-Stack Developer",
      organization: "FinEdge Solutions",
      location: "Dubai, UAE",
      startDate: "2019-06",
      endDate: "2022-02",
      isCurrent: false,
      description:
        "Built automated document parsing, Zod validation pipelines, and customer dashboards with React, Node.js, and PostgreSQL.",
      skills: [
        "TypeScript",
        "React",
        "Node.js",
        "PostgreSQL",
        "Docker",
        "Playwright",
      ],
      metrics: ["Automated 15,000+ document verifications per month"],
      verificationStatus: "verified",
      confidence: 0.94,
      conflictWithClaimId: null,
      conflictDetails: null,
      updatedAt: now,
    },
    {
      id: `claim-edu-1-${userId}`,
      userId,
      profileId,
      evidenceId: initialEvidenceId,
      category: "education",
      title: "B.Sc. in Computer Science",
      organization: "Cairo University",
      location: "Cairo, Egypt",
      startDate: "2015-09",
      endDate: "2019-05",
      isCurrent: false,
      description:
        "Graduated with Honors in Software Engineering and Distributed Systems.",
      skills: ["Algorithms", "Distributed Systems", "Database Systems"],
      metrics: ["GPA 3.85/4.0"],
      verificationStatus: "verified",
      confidence: 0.99,
      conflictWithClaimId: null,
      conflictDetails: null,
      updatedAt: now,
    },
    {
      id: `claim-proj-1-${userId}`,
      userId,
      profileId,
      evidenceId: initialEvidenceId,
      category: "project",
      title: "Automated AI Evaluation & Policy Engine",
      organization: "Platform Engineering",
      location: "Remote",
      startDate: "2024-01",
      endDate: null,
      isCurrent: true,
      description:
        "Created an evidence-constrained AI tailoring and eligibility verification toolkit with zero-fabrication guarantees and cryptographic SHA-256 receipts.",
      skills: ["TypeScript", "AI Agents", "Zod", "Accessibility"],
      metrics: ["114 automated eligibility evaluation benchmarks passing"],
      verificationStatus: "verified",
      confidence: 0.95,
      conflictWithClaimId: null,
      conflictDetails: null,
      updatedAt: now,
    },
    {
      id: `claim-unverified-1-${userId}`,
      userId,
      profileId,
      evidenceId: initialEvidenceId,
      category: "certification",
      title: "AWS Certified Solutions Architect – Associate",
      organization: "Amazon Web Services",
      location: "Online",
      startDate: "2023-08",
      endDate: "2026-08",
      isCurrent: true,
      description:
        "Extracted from imported resume header; awaiting user confirmation before use in tailored resumes.",
      skills: ["AWS", "Cloud Architecture", "Docker"],
      metrics: [],
      verificationStatus: "pending_review",
      confidence: 0.82,
      conflictWithClaimId: null,
      conflictDetails: null,
      updatedAt: now,
    },
  ];

  const evidence: CareerEvidenceItem[] = [
    {
      id: initialEvidenceId,
      userId,
      type: "resume_pdf",
      title: "Baseline_Career_Resume_2026.pdf",
      fileName: "Baseline_Career_Resume_2026.pdf",
      contentHash: computeSha256(`seed-resume-${userId}`),
      extractedFactCount: claims.length,
      conflictCount: 0,
      importedAt: now,
    },
  ];

  const revisions: CareerRevisionItem[] = [
    {
      id: `rev-init-${userId}`,
      userId,
      claimId: `claim-exp-1-${userId}`,
      action: "import",
      actor: "system_import",
      reason: "Initial career profile baseline imported and verified.",
      previousValue: null,
      newValue: {
        title: "Senior Software Engineer",
        organization: "CloudScale Technologies",
        verificationStatus: "verified",
      },
      createdAt: now,
    },
  ];

  const preferences: CareerPreferences = {
    targetRoles: [
      "Senior Full-Stack Engineer",
      "Staff AI Platform Engineer",
      "Principal Frontend Architect",
    ],
    locations: ["Remote", "Dubai, UAE", "London, UK"],
    workModes: ["remote", "hybrid"],
    minSalary: 140000,
    maxSalary: 195000,
    currency: "USD",
    seniorityLevels: ["Senior", "Staff", "Principal"],
    employmentTypes: ["full-time"],
    excludedCompanies: ["Sunset Ventures"],
    excludedKeywords: ["Cold Calling", "Unpaid Internship"],
    requireApprovalBeforeSubmit: true,
    requireApprovalForProfileChanges: true,
    workAuthorizationCountries: ["Global", "UAE", "UK", "US"],
    requiresSponsorship: false,
    automationMode: "review_first",
    autoApplyMinMatchScore: 85,
    dailyApplicationCap: 15,
    autoApplyKeywords: ["TypeScript", "Next.js", "Full-Stack"],
  };

  const reusableAnswers: ReusableAnswerItem[] = [
    {
      id: `ans-1-${userId}`,
      userId,
      questionCategory: "Work Authorization",
      questionPattern:
        "Are you legally authorized to work remotely for global distributed teams?",
      verifiedAnswer:
        "Yes, I am authorized for remote global employment and contractor engagements, and I can relocate or travel as needed.",
      isApprovedForReuse: true,
      updatedAt: now,
    },
    {
      id: `ans-2-${userId}`,
      userId,
      questionCategory: "Architecture Experience",
      questionPattern:
        "Describe a production system you architected end-to-end.",
      verifiedAnswer:
        "At CloudScale Technologies, I led the migration to a modular TypeScript monorepo with Next.js App Router, Hono RPC, Drizzle ORM, and PostgreSQL, cutting p95 API latency by 42%.",
      isApprovedForReuse: true,
      updatedAt: now,
    },
  ];

  return {
    userId,
    profile: {
      id: profileId,
      userId,
      headline: "Senior Full-Stack & AI Systems Engineer",
      summary:
        "Senior Full-Stack Engineer with 6+ years building TypeScript, Next.js, Hono, and PostgreSQL platforms with evidence-backed AI workflows and WCAG 2.2 AA accessible interfaces.",
      location: "Remote / Dubai, UAE",
      yearsOfExperience: 6,
      // No sample phone or links: autofill must never submit invented data.
      contact: { ...EMPTY_CONTACT },
    },
    claims,
    evidence,
    revisions,
    preferences,
    reusableAnswers,
    savedJobIds: new Set(["job-remotive-101"]),
    tailoredDocuments: [],
    applications: [],
    receipts: [],
    interviewStories: [],
    interviewSessions: [],
    contacts: [],
    referrals: [],
    pushDevices: [],
    notificationState: createDefaultNotificationState(userId),
    pendingEmployerReplies: [],
    automationPaused: false,
  };
};

/** A workspace with nothing in it: no stored data, no sample data. */
export const createEmptyWorkspaceStore = (userId: string): UserCareerStore =>
  createEmptyStoreForUser(userId);

const createEmptyStoreForUser = (userId: string): UserCareerStore => {
  return {
    userId,
    profile: {
      id: `prof-${userId}`,
      userId,
      headline: "",
      summary: "",
      location: "",
      yearsOfExperience: 0,
      contact: { ...EMPTY_CONTACT },
    },
    claims: [],
    evidence: [],
    revisions: [],
    preferences: {
      targetRoles: [],
      locations: [],
      workModes: [],
      minSalary: null,
      maxSalary: null,
      currency: "USD",
      seniorityLevels: [],
      employmentTypes: [],
      excludedCompanies: [],
      excludedKeywords: [],
      requireApprovalBeforeSubmit: true,
      requireApprovalForProfileChanges: true,
      workAuthorizationCountries: [],
      requiresSponsorship: false,
      automationMode: "review_first",
      autoApplyMinMatchScore: 85,
      dailyApplicationCap: 15,
      autoApplyKeywords: [],
    },
    reusableAnswers: [],
    savedJobIds: new Set<string>(),
    tailoredDocuments: [],
    applications: [],
    receipts: [],
    interviewStories: [],
    interviewSessions: [],
    contacts: [],
    referrals: [],
    pushDevices: [],
    notificationState: createDefaultNotificationState(userId),
    pendingEmployerReplies: [],
    automationPaused: false,
  };
};

const createDefaultNotificationState = (userId: string): NotificationState => ({
  userId,
  digestEnabled: true,
  pushEnabled: true,
  emailEnabled: false,
  quietHoursStart: "22:00",
  quietHoursEnd: "07:00",
  timeZone: null,
  locale: null,
  lastDigestSentAt: null,
});

/** Environments that may start with sample data. Anything else gets none. */
const SEED_DATA_ENVIRONMENTS: ReadonlySet<string> = new Set([
  "development",
  "test",
]);

export const isSeedDataEnabled = (): boolean => {
  // P0 security fix: the seed store contains fabricated "verified" career
  // claims (fictional employers, education, certifications) and sample job
  // listings. Tailoring uses verified claims directly and db persistence
  // syncs them to Postgres, so seeding must never run in production — real
  // users start with an empty profile until they import or verify their own
  // facts. Fails closed: only an explicit development or test NODE_ENV
  // (`next dev` and vitest set these) enables it, so a deploy that forgot to
  // set NODE_ENV gets no sample data.
  return SEED_DATA_ENVIRONMENTS.has(process.env.NODE_ENV ?? "");
};

/** How to recognize what a seeded store wrote for one user. */
export interface SeedMarkers {
  /** Ids of the sample claims, evidence and reusable answers. */
  recordIds: ReadonlySet<string>;
  headline: string;
  summary: string;
  targetRoles: readonly string[];
  excludedCompanies: readonly string[];
  /** The full seeded profile and preferences, to compare field by field. */
  profile: UserCareerStore["profile"];
  preferences: CareerPreferences;
}

/**
 * What a seeded store creates for `userId`: fixed per-user ids, and profile
 * and preference text no real user would type verbatim. Builds before the
 * production seed gate (#315) persisted seeded workspaces; hydration uses
 * these markers outside dev and test so none of it is served as the user's
 * own facts. The rows stay in PostgreSQL; removing them is an owner
 * decision (#341).
 */
export const seedMarkersFor = (userId: string): SeedMarkers => {
  const seeded = createSeedStoreForUser(userId);
  return {
    recordIds: new Set([
      ...seeded.claims.map((claim) => claim.id),
      ...seeded.evidence.map((evidence) => evidence.id),
      ...seeded.reusableAnswers.map((answer) => answer.id),
    ]),
    headline: seeded.profile.headline,
    summary: seeded.profile.summary,
    targetRoles: seeded.preferences.targetRoles,
    excludedCompanies: seeded.preferences.excludedCompanies,
    profile: seeded.profile,
    preferences: seeded.preferences,
  };
};

/** Ids of the sample claims, evidence and reusable answers for `userId`. */
export const seedCareerRecordIdsFor = (userId: string): ReadonlySet<string> =>
  seedMarkersFor(userId).recordIds;

/**
 * The workspace a request reads and writes. In durable mode the store is
 * hydrated from PostgreSQL for this request only (see `runWithWorkspace`).
 */
export interface WorkspaceScope {
  userId: string;
  store: UserCareerStore;
  /** Consent read for this request. Durable mode only; never cached longer. */
  consent?: ConsentRecord;
  /**
   * Signed in as an anonymous guest. Anonymous accounts are free to create,
   * so AI features stay off for them (see `canUseAiAnalysis`).
   */
  isAnonymous?: boolean;
}

const workspaceScopeStorage = new AsyncLocalStorage<WorkspaceScope>();

export const getActiveWorkspaceScope = (): WorkspaceScope | undefined =>
  workspaceScopeStorage.getStore();

/** Low-level scope entry. Application code uses `runWithWorkspace`. */
export const runInWorkspaceScope = <T>(scope: WorkspaceScope, fn: () => T): T =>
  workspaceScopeStorage.run(scope, fn);

/**
 * Ids of the fictional sample listings. Production never starts with them,
 * and the catalog refresh skips any that an earlier build wrote to
 * PostgreSQL (rows a user saved or applied to still load for that user).
 */
export const SEED_JOB_IDS: readonly string[] =
  createInitialPublicJobListings().map((job) => job.id);

/** The catalog a process starts with: sample listings outside production. */
const createInitialJobCatalog = (): RawJobListing[] =>
  isSeedDataEnabled() ? createInitialPublicJobListings() : [];

/** A new store for `userId`: seeded in dev and tests, empty in production. */
export const createFreshUserStore = (userId: string): UserCareerStore =>
  isSeedDataEnabled()
    ? createSeedStoreForUser(userId)
    : createEmptyStoreForUser(userId);

/**
 * The per-process store. It is the source of truth only in in-memory mode
 * (no `DATABASE_URL`), where there is a single process by definition.
 */
export const getProcessUserStore = (userId: string): UserCareerStore => {
  const { userStores } = getGlobalStoreState();
  let store = userStores.get(userId);
  if (!store) {
    store = createFreshUserStore(userId);
    userStores.set(userId, store);
  }
  return store;
};

/**
 * Reads outside a workspace scope are only allowed where the process store
 * is the real data: tests and in-memory mode. With a database configured, an
 * unscoped read would serve whatever this process cached, which on a
 * multi-instance deploy is stale or empty.
 */
const isUnscopedAccessAllowed = (): boolean =>
  !process.env.DATABASE_URL || process.env.NODE_ENV === "test";

export const getUserStore = (userId: string): UserCareerStore => {
  if (!userId || userId.trim().length === 0) {
    throw new HttpException(HttpStatusCode.UNAUTHORIZED, {
      code: "error.unauthorized",
      message: "Authenticated user ID is required.",
    });
  }

  const scope = workspaceScopeStorage.getStore();
  if (scope) {
    if (scope.userId !== userId) {
      throw new HttpException(HttpStatusCode.FORBIDDEN, {
        code: "error.forbidden",
        message: "Access denied: cannot access another user's workspace.",
      });
    }
    assertAccountNotDeleted(userId);
    return scope.store;
  }

  if (!isUnscopedAccessAllowed()) {
    throw new Error(
      "NextJob workspace accessed outside runWithWorkspace; wrap the entry point.",
    );
  }
  assertAccountNotDeleted(userId);
  return getProcessUserStore(userId);
};

/** Whether this process saw `userId`'s account being deleted. */
const isDeletedAccount = (userId: string): boolean =>
  getGlobalStoreState().deletedUserIds.has(userId);

/**
 * Refuses a workspace of a deleted account: a request that hydrated it
 * before the deletion, or anything that would recreate it, must not serve
 * or change it.
 */
const assertAccountNotDeleted = (userId: string): void => {
  if (isDeletedAccount(userId)) {
    throw new HttpException(HttpStatusCode.UNAUTHORIZED, {
      code: "error.unauthorized",
      message: "This account has been deleted.",
    });
  }
};

/**
 * Enforces strict multi-tenant user isolation (Section 10 Negative Authorization Gate).
 * Throws 403 Forbidden if an actor attempts to read or mutate another user's record.
 */
export const assertResourceOwnership = (
  authenticatedUserId: string,
  resourceOwnerUserId: string,
  resourceName = "resource",
): void => {
  if (authenticatedUserId !== resourceOwnerUserId) {
    throw new HttpException(HttpStatusCode.FORBIDDEN, {
      code: "error.forbidden",
      message: `Access denied: cannot access ${resourceName} owned by another user.`,
    });
  }
};

/**
 * Every listing this process holds, including other users' private captures.
 * For internal bookkeeping only; user-facing reads use
 * `getVisibleJobCatalog` / `findVisibleJob`.
 */
export const getGlobalJobCatalog = (): RawJobListing[] => {
  return getGlobalStoreState().globalJobCatalog;
};

/**
 * The one visibility rule for job listings: public listings, plus the ones
 * this user captured. Applied by every user-facing catalog read.
 */
export const isJobVisibleTo = (job: RawJobListing, userId: string): boolean =>
  !job.capturedByUserId || job.capturedByUserId === userId;

/** Withdrawn display permission removes a public import from discovery.
 * Existing saved, application and document references remain resolvable. */
function canReadListing(
  job: RawJobListing,
  userId: string,
  permitted: Set<string>,
  includeHistory: boolean,
) {
  if (!isJobVisibleTo(job, userId)) return false;
  const key = importedBoardKey(job);
  if (
    !key ||
    (job.lastVerifiedAt && permitted.has(key) && job.status !== "unlisted")
  )
    return true;
  if (!includeHistory) return false;
  const store = getUserStore(userId);
  return (
    store.savedJobIds.has(job.id) ||
    store.applications.some((app) => app.jobId === job.id) ||
    store.tailoredDocuments.some((doc) => doc.jobId === job.id)
  );
}

export const getVisibleJobCatalog = (
  userId: string,
  includeHistory = false,
): RawJobListing[] => {
  const permitted = new Set(configuredJobBoards().map(boardKey));
  return getGlobalStoreState().globalJobCatalog.filter((job) =>
    canReadListing(job, userId, permitted, includeHistory),
  );
};

/** A listing by id, or undefined when it does not exist for `userId`. */
export const findVisibleJob = (
  userId: string,
  jobId: string,
): RawJobListing | undefined => {
  const job = getGlobalStoreState().globalJobCatalog.find(
    (item) => item.id === jobId,
  );
  return job &&
    canReadListing(
      job,
      userId,
      new Set(configuredJobBoards().map(boardKey)),
      true,
    )
    ? job
    : undefined;
};

/**
 * Stable id for a listing `userId` captured from `url`. Two instances
 * capturing the same page for the same user produce the same row.
 */
export const capturedJobId = (userId: string, url: string): string =>
  `job-cap-${computeSha256(`${userId}\n${url}`).slice(0, 32)}`;

export const upsertGlobalJobListings = (listings: RawJobListing[]): number => {
  const { globalJobCatalog } = getGlobalStoreState();
  let addedCount = 0;
  for (const listing of listings) {
    // The same external posting is one listing per owner: another user's
    // private capture of a URL is never overwritten by this one.
    const existingIndex = globalJobCatalog.findIndex(
      (item) =>
        item.id === listing.id ||
        (item.externalId === listing.externalId &&
          (item.capturedByUserId ?? null) ===
            (listing.capturedByUserId ?? null)),
    );
    if (existingIndex >= 0) {
      globalJobCatalog[existingIndex] = listing;
    } else {
      globalJobCatalog.unshift(listing);
      addedCount += 1;
    }
  }
  return addedCount;
};

/**
 * How long a full catalog read from PostgreSQL stays fresh in a process.
 * Listings a user references are loaded on every hydration regardless (see
 * `hydrateWorkspaceFromPostgres`), so this only delays other users' new
 * listings, never a user's own.
 */
export const JOB_CATALOG_REFRESH_MS = 60_000;

export const isJobCatalogFresh = (now: number = Date.now()): boolean => {
  const { catalogRefreshedAt } = getGlobalStoreState();
  return (
    catalogRefreshedAt > 0 && now - catalogRefreshedAt < JOB_CATALOG_REFRESH_MS
  );
};

export const markJobCatalogRefreshed = (now: number = Date.now()): void => {
  getGlobalStoreState().catalogRefreshedAt = now;
};

export const markJobListingsPersisted = (jobIds: Iterable<string>): void => {
  const { persistedJobIds } = getGlobalStoreState();
  for (const jobId of jobIds) {
    persistedJobIds.add(jobId);
  }
};

/** Catalog listings this process has neither written nor read back. */
export const listUnpersistedJobListings = (): RawJobListing[] => {
  const { globalJobCatalog, persistedJobIds } = getGlobalStoreState();
  return globalJobCatalog.filter((job) => !persistedJobIds.has(job.id));
};

/** Merges listings read from PostgreSQL; they need no write back. */
export const mergePersistedJobListings = (
  listings: RawJobListing[],
): number => {
  const added = upsertGlobalJobListings(listings);
  markJobListingsPersisted(listings.map((listing) => listing.id));
  return added;
};

/**
 * Erasure inside a request: the scope's hydrated copy and cached consent are
 * dropped so nothing later in the request can persist erased data again.
 */
export const discardActiveWorkspace = (userId: string): void => {
  const scope = workspaceScopeStorage.getStore();
  if (scope?.userId === userId) {
    scope.store = createEmptyStoreForUser(userId);
    scope.consent = undefined;
  }
};

export const resetStoreForTesting = (): void => {
  const state = getGlobalStoreState();
  state.userStores.clear();
  state.globalJobCatalog = createInitialJobCatalog();
  state.userConsents.clear();
  state.captureBudgets.clear();
  state.persistedJobIds.clear();
  state.catalogRefreshedAt = 0;
  state.deletedUserIds.clear();
};

export const deleteUserStore = (userId: string): boolean => {
  return getGlobalStoreState().userStores.delete(userId);
};

/**
 * Drops everything this process holds for a deleted account: its store,
 * cached consent and capture budget, and the listings it captured (private
 * to it, so no one else may see them). Its database rows went with the user
 * row's cascade. Idempotent.
 */
export const purgeDeletedUserFromProcess = (userId: string): void => {
  const state = getGlobalStoreState();
  state.deletedUserIds.add(userId);
  state.userStores.delete(userId);
  state.userConsents.delete(userId);
  state.captureBudgets.delete(userId);
  const captured = state.globalJobCatalog.filter(
    (job) => job.capturedByUserId === userId,
  );
  if (captured.length > 0) {
    state.globalJobCatalog = state.globalJobCatalog.filter(
      (job) => job.capturedByUserId !== userId,
    );
    for (const job of captured) {
      state.persistedJobIds.delete(job.id);
    }
  }
};

// Auth emits this after Better Auth deletes the user row (confirmed
// deletion, or an anonymous account).
onUserDeleted(purgeDeletedUserFromProcess);

/**
 * Enumerates every materialized user store. Used by server-to-server flows
 * (e.g. inbound ATS webhooks) that carry no authenticated session but must
 * resolve an application record conservatively before mutating it.
 */
export const listAllUserStores = (): UserCareerStore[] => {
  const scope = workspaceScopeStorage.getStore();
  if (scope) {
    return isDeletedAccount(scope.userId) ? [] : [scope.store];
  }
  return Array.from(getGlobalStoreState().userStores.values()).filter(
    (store) => !isDeletedAccount(store.userId),
  );
};

export const createId = (prefix: string): string => {
  // Full UUID: these ids double as Postgres PKs, so a truncated suffix risks
  // cross-account row collisions once row counts grow.
  return `${prefix}-${randomUUID()}`;
};
