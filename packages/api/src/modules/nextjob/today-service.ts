import {
  activeReplyInvitation,
  outstandingReminder,
} from "./application-replies";
import { listFollowUpsAndInterviews } from "./digest-service";
import { listJobsWithFitForUser } from "./jobs-service";
import { getUserStore } from "./store";

/**
 * The Today queue: what the candidate needs to act on, most urgent first
 * (PRODUCT.md "Actions over analytics"). Each action names a kind, a count
 * and the first few items; the UI writes the words, so nothing here is in
 * English.
 */

/** Kinds in queue order: what costs the candidate most if left waiting. */
export const TODAY_ACTION_KINDS = [
  // A submission whose outcome is unknown may not have reached the employer.
  "verifySubmission",
  // Prepared applications wait for the candidate's approval to go out.
  "approveApplication",
  // Approved applications wait for the candidate to submit them.
  "submitApplication",
  "replyInvitation",
  "replyReminder",
  "prepareInterview",
  "followUp",
  "reviewClaim",
  "newMatches",
] as const;

export type TodayActionKind = (typeof TODAY_ACTION_KINDS)[number];

export interface TodayActionItem {
  /** Application, claim or job id, for the link. */
  id: string;
  title: string;
  /** Company or organization, when there is one. */
  subtitle: string | null;
  /** When it is due or scheduled (ISO), when that matters. */
  at: string | null;
}

export interface TodayAction {
  kind: TodayActionKind;
  count: number;
  /** The first TODAY_ITEMS_PER_ACTION items. */
  items: TodayActionItem[];
}

export const TODAY_ITEMS_PER_ACTION = 3;

const byKindOrder = (a: TodayAction, b: TodayAction) =>
  TODAY_ACTION_KINDS.indexOf(a.kind) - TODAY_ACTION_KINDS.indexOf(b.kind);

const action = (
  kind: TodayActionKind,
  items: TodayActionItem[],
): TodayAction => ({
  kind,
  count: items.length,
  items: items.slice(0, TODAY_ITEMS_PER_ACTION),
});

/** Earliest first; items without a time last. */
const timeOf = (iso: string | null): number => {
  const ms = iso ? Date.parse(iso) : Number.NaN;
  return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
};

const byTime = (a: TodayActionItem, b: TodayActionItem): number => {
  const first = timeOf(a.at);
  const second = timeOf(b.at);
  return first === second ? 0 : first < second ? -1 : 1;
};

/** First-run steps, in the order the candidate does them. */
export const TODAY_SETUP_STEPS = [
  "import",
  "review",
  "preferences",
  "application",
] as const;

export type TodaySetupStepId = (typeof TODAY_SETUP_STEPS)[number];

export interface TodaySetupStep {
  id: TodaySetupStepId;
  isDone: boolean;
}

export interface TodaySetup {
  kind: "setup";
  steps: TodaySetupStep[];
}

/**
 * First-run setup for Today, computed on the server. Shown until the
 * candidate has at least one verified claim; null after that.
 */
export const getTodaySetup = (userId: string): TodaySetup | null => {
  const store = getUserStore(userId);
  const hasVerifiedClaim = store.claims.some(
    (claim) => claim.verificationStatus === "verified",
  );
  if (hasVerifiedClaim) return null;

  // Career evidence is only created by a career-history import.
  const isDone: Record<TodaySetupStepId, boolean> = {
    import: store.evidence.length > 0,
    // Needs a verified claim, which ends setup.
    review: false,
    preferences: store.preferences.targetRoles.length > 0,
    application: store.applications.length > 0,
  };

  return {
    kind: "setup",
    steps: TODAY_SETUP_STEPS.map((id) => ({ id, isDone: isDone[id] })),
  };
};

/**
 * The candidate's Today queue: only actions with something in them, in
 * TODAY_ACTION_KINDS order. Reads the request workspace; no side effects.
 */
export const getTodayActionQueue = (userId: string): TodayAction[] => {
  const store = getUserStore(userId);
  const { followUpsDue, upcomingInterviews } =
    listFollowUpsAndInterviews(userId);

  const uncertain = store.applications.filter(
    (application) => application.uiStatus === "Submission Uncertain",
  );
  const uncertainIds = new Set(uncertain.map((application) => application.id));
  const appliedJobIds = new Set(
    store.applications.map((application) => application.jobId),
  );

  const actions: TodayAction[] = [
    action(
      "verifySubmission",
      uncertain
        .map((application) => ({
          id: application.id,
          title: application.roleTitle,
          subtitle: application.company,
          at: application.submittedAt,
        }))
        // Oldest first: the longest unconfirmed is the most at risk.
        .sort(byTime),
    ),
    action(
      "approveApplication",
      store.applications
        .filter((application) => application.uiStatus === "Needs Approval")
        .map((application) => ({
          id: application.id,
          title: application.roleTitle,
          subtitle: application.company,
          at: null,
        })),
    ),
    action(
      "submitApplication",
      store.applications
        .filter((application) => application.uiStatus === "Ready")
        .map((application) => ({
          id: application.id,
          title: application.roleTitle,
          subtitle: application.company,
          at: application.approvedAt,
        }))
        // Oldest approval first.
        .sort(byTime),
    ),
    action(
      "replyInvitation",
      store.applications
        .flatMap((app) => {
          const invite = activeReplyInvitation(app);
          return invite
            ? [
                {
                  id: app.id,
                  title: app.roleTitle,
                  subtitle: app.company,
                  at: invite.deadline?.at ?? null,
                },
              ]
            : [];
        })
        .sort(byTime),
    ),
    action(
      "replyReminder",
      store.applications
        .flatMap((app) => {
          const at = outstandingReminder(app);
          return at
            ? [{ id: app.id, title: app.roleTitle, subtitle: app.company, at }]
            : [];
        })
        .sort(byTime),
    ),
    action(
      "prepareInterview",
      upcomingInterviews
        .map((interview) => ({
          id: interview.applicationId,
          title: interview.roleTitle,
          subtitle: interview.company,
          at: interview.scheduledAt,
        }))
        .sort(byTime),
    ),
    action(
      "followUp",
      followUpsDue
        // Verifying the submission comes first; it is listed there.
        .filter((followUp) => !uncertainIds.has(followUp.applicationId))
        .map((followUp) => ({
          id: followUp.applicationId,
          title: followUp.roleTitle,
          subtitle: followUp.company,
          at: followUp.dueAt,
        }))
        .sort(byTime),
    ),
    action(
      "reviewClaim",
      store.claims
        .filter(
          (claim) =>
            claim.verificationStatus === "pending_review" ||
            claim.verificationStatus === "disputed" ||
            claim.verificationStatus === "unverified",
        )
        .map((claim) => ({
          id: claim.id,
          title: claim.title,
          subtitle: claim.organization,
          at: null,
        })),
    ),
    action(
      "newMatches",
      listJobsWithFitForUser(userId)
        .filter(
          (job) =>
            job.status === "active" &&
            job.eligibilityStatus === "eligible" &&
            job.recommendation === "strong_match" &&
            !appliedJobIds.has(job.id),
        )
        .sort((a, b) => b.overallScore - a.overallScore)
        .map((job) => ({
          id: job.id,
          title: job.title,
          subtitle: job.company,
          at: job.postedAt,
        })),
    ),
  ];

  return actions.filter((entry) => entry.count > 0).sort(byKindOrder);
};
