import { getActivePlan, checkPlanLimit } from "@workspace/billing";
import { getCustomersWithPurchasesByReferenceId } from "@workspace/billing/server";

import { createOrPrepareApplication } from "./applications-service";
import { listJobsWithFitForUser } from "./jobs-service";
import { getCandidateConsent } from "./privacy-service";
import { getUserStore, normalizeToken } from "./store";

import type { ApplicationItem } from "./store";

/**
 * Minimum overall fit score for autopilot selection. Aligned with the
 * "stretch_match" recommendation boundary in the fit engine: the autopilot
 * only prepares applications a human would consider plausible.
 */
const AUTOPILOT_MIN_OVERALL_SCORE = 48;

export interface AutopilotTickResult {
  mode: "review_first" | "auto_apply";
  prepared: number;
  preparedJobIds: string[];
  skipped: number;
  skippedReason?: string;
  quotaRemaining: number | null;
}

const getApplicationCreatedAtIso = (application: ApplicationItem): string => {
  // Events are unshifted (newest first), so the last entry is the creation event.
  const creationEvent =
    application.events.length > 0
      ? application.events[application.events.length - 1]
      : null;
  return creationEvent?.createdAt ?? application.updatedAt;
};

const isSameLocalDay = (isoA: string, isoB: string): boolean => {
  return new Date(isoA).toDateString() === new Date(isoB).toDateString();
};

const countApplicationsCreatedToday = (
  applications: ApplicationItem[],
): number => {
  const todayIso = new Date().toISOString();
  return applications.filter((application) =>
    isSameLocalDay(getApplicationCreatedAtIso(application), todayIso),
  ).length;
};

/**
 * Non-throwing variant of the router's `assertApplicationQuota` so the
 * autopilot can stop gracefully instead of failing the whole tick.
 */
const checkApplicationQuota = async (userId: string, currentUsage: number) => {
  const customers = await getCustomersWithPurchasesByReferenceId(userId);
  const activePlanId = getActivePlan(customers);
  return checkPlanLimit({
    id: activePlanId,
    key: "applications",
    currentUsage,
    increment: 1,
  });
};

const isKeywordExcluded = (haystack: string, keyword: string): boolean => {
  const normalizedKeyword = normalizeToken(keyword);
  return normalizedKeyword.length > 0 && haystack.includes(normalizedKeyword);
};

/**
 * Autopilot prepare engine (Section 9 P0 Autopilot Prepare):
 * In bounded autopilot mode (`auto_apply`), selects the best eligible jobs the
 * user has not applied to yet and prepares evidence-constrained applications
 * up to the daily cap and billing quota.
 *
 * HARD INVARIANT: the autopilot never auto-approves and never submits.
 * Everything it prepares lands in `Needs Approval` (`READY_FOR_REVIEW`) and
 * waits for the explicit human approval gate.
 */
// Single-instance per-user overlap guard: concurrent ticks would interleave
// at the billing awaits and double-spend the daily cap. A second call while
// one is in flight awaits the same result instead of racing it.
const inFlightTicks = new Map<string, Promise<AutopilotTickResult>>();

export const runAutopilotTick = (
  userId: string,
): Promise<AutopilotTickResult> => {
  const inFlight = inFlightTicks.get(userId);
  if (inFlight) {
    return inFlight;
  }
  const tick = runAutopilotTickInner(userId).finally(() => {
    inFlightTicks.delete(userId);
  });
  inFlightTicks.set(userId, tick);
  return tick;
};

const runAutopilotTickInner = async (
  userId: string,
): Promise<AutopilotTickResult> => {
  const store = getUserStore(userId);
  const mode = store.preferences.automationMode;
  const preparedJobIds: string[] = [];

  const computeQuotaRemaining = (planLimit: number | null): number | null => {
    if (planLimit === null) return null;
    return Math.max(0, planLimit - store.applications.length);
  };

  const quotaBefore = await checkApplicationQuota(
    userId,
    store.applications.length,
  );
  const planLimit = quotaBefore.limit;

  if (mode === "review_first") {
    return {
      mode,
      prepared: 0,
      preparedJobIds,
      skipped: 0,
      skippedReason: "assist_mode",
      quotaRemaining: computeQuotaRemaining(planLimit),
    };
  }

  // Consent gate: bounded autopilot (`auto_apply`) requires explicit
  // auto-apply consent (GDPR consent enforcement).
  if (!(await getCandidateConsent(userId)).autoApplyConsent) {
    return {
      mode,
      prepared: 0,
      preparedJobIds,
      skipped: 0,
      skippedReason: "auto_apply_consent_required",
      quotaRemaining: computeQuotaRemaining(planLimit),
    };
  }

  // Extension pause: a real pause flag (never rewrites the daily cap).
  if (store.automationPaused) {
    return {
      mode,
      prepared: 0,
      preparedJobIds,
      skipped: 0,
      skippedReason: "automation_paused",
      quotaRemaining: computeQuotaRemaining(planLimit),
    };
  }

  const dailyCap = store.preferences.dailyApplicationCap;
  const applicationsToday = countApplicationsCreatedToday(store.applications);
  const remainingToday = dailyCap - applicationsToday;

  if (remainingToday <= 0) {
    return {
      mode,
      prepared: 0,
      preparedJobIds,
      skipped: 0,
      skippedReason: "daily_cap_reached",
      quotaRemaining: computeQuotaRemaining(planLimit),
    };
  }

  const excludedCompanies = store.preferences.excludedCompanies.map((company) =>
    normalizeToken(company),
  );
  const excludedKeywords = store.preferences.excludedKeywords;

  const rankedJobs = listJobsWithFitForUser(userId);
  const appliedJobIds = new Set(store.applications.map((app) => app.jobId));

  const candidates = rankedJobs.filter((job) => {
    if (appliedJobIds.has(job.id)) return false;
    if (job.status !== "active") return false;
    if (job.eligibilityStatus !== "eligible") return false;
    if (job.overallScore < AUTOPILOT_MIN_OVERALL_SCORE) return false;
    if (
      excludedCompanies.some(
        (company) =>
          company.length > 0 &&
          normalizeToken(`${job.company} ${job.title}`).includes(company),
      )
    ) {
      return false;
    }
    const keywordHaystack = normalizeToken(
      `${job.title} ${job.company} ${job.description}`,
    );
    if (
      excludedKeywords.some((keyword) =>
        isKeywordExcluded(keywordHaystack, keyword),
      )
    ) {
      return false;
    }
    return true;
  });

  let skippedReason: string | undefined;

  for (const job of candidates) {
    if (preparedJobIds.length >= remainingToday) {
      skippedReason = "daily_cap_reached";
      break;
    }

    const quota = await checkApplicationQuota(
      userId,
      store.applications.length,
    );
    if (!quota.allowed) {
      skippedReason = "quota_exhausted";
      break;
    }

    const { application, isDuplicate } = createOrPrepareApplication(userId, {
      jobId: job.id,
      language: "en",
    });
    if (!isDuplicate) {
      preparedJobIds.push(application.jobId);
    }
  }

  if (
    skippedReason === undefined &&
    candidates.length > preparedJobIds.length
  ) {
    skippedReason = "no_remaining_candidates";
  }

  return {
    mode,
    prepared: preparedJobIds.length,
    preparedJobIds,
    skipped: candidates.length - preparedJobIds.length,
    skippedReason,
    quotaRemaining: computeQuotaRemaining(planLimit),
  };
};
