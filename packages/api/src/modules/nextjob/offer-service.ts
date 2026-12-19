import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import { offerTermKeySchema } from "../../schema/nextjob";
import { getPilotReply } from "./application-replies";
import { assertResourceOwnership, createId, getUserStore } from "./store";

import type {
  applicationOfferPayloadSchema,
  offerChangeResultSchema,
  offerComparisonSchema,
  offerPayPeriodSchema,
  offerSummarySchema,
} from "../../schema/nextjob";
import type { ApplicationItem } from "./store";
import type * as z from "zod";

type OfferChange = z.infer<typeof applicationOfferPayloadSchema>;
type OfferSummary = z.infer<typeof offerSummarySchema>;
type OfferComparison = z.infer<typeof offerComparisonSchema>;
type OfferChangeResult = z.infer<typeof offerChangeResultSchema>;

/**
 * Pay periods per year, used only to put two offers on the same basis.
 * Working-time periods assume a full-time 52-week year (5 days, 40 hours).
 */
export const PAY_PERIODS_PER_YEAR: Record<
  z.infer<typeof offerPayPeriodSchema>,
  number
> = {
  year: 1,
  month: 12,
  week: 52,
  day: 260,
  hour: 2080,
};

const findOwnedOffer = (userId: string, applicationId: string) => {
  const store = getUserStore(userId);
  const app = store.applications.find((a) => a.id === applicationId);
  if (!app)
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Application not found.",
    });
  assertResourceOwnership(userId, app.userId, "application");
  if (app.uiStatus !== "Offer")
    throw new HttpException(HttpStatusCode.CONFLICT, {
      code: "error.conflict",
      message: "Move the application to Offer before recording offer terms.",
    });
  return { store, app };
};

const CLOSED_STAGES = new Set(["Offer", "Rejected", "Withdrawn", "Failed"]);

/**
 * Whether an open application has any reminder source: a stage follow-up,
 * a personal reminder, an employer reply deadline or a pilot commitment.
 */
const hasScheduledReminder = (app: ApplicationItem): boolean =>
  !CLOSED_STAGES.has(app.uiStatus) &&
  (app.followUpDueAt !== null ||
    Boolean(app.replyTracking?.personalReminder) ||
    Boolean(
      app.replyTracking?.entries.some(
        (entry) => entry.kind === "reply" && entry.deadline,
      ),
    ) ||
    Boolean(getPilotReply(app)?.commitment));

/** Open applications whose reminders an acceptance could pause. */
export const countOtherReminders = (applications: ApplicationItem[]): number =>
  applications.filter(hasScheduledReminder).length;

/**
 * True while the candidate keeps an accepted offer with reminders paused.
 * Nothing is deleted: clearing the acceptance or resuming restores them.
 */
export const areRemindersPaused = (applications: ApplicationItem[]): boolean =>
  applications.some(
    (app) =>
      app.uiStatus === "Offer" &&
      app.offerDetails?.decision?.outcome === "accepted" &&
      app.offerDetails.remindersPaused === true,
  );

/** What is known about one offer. Absent terms stay unknown. */
export const summarizeOffer = (
  app: ApplicationItem,
  now: number = Date.now(),
): OfferSummary => {
  const offer = app.offerDetails ?? {};
  const missing = offerTermKeySchema.options.filter((key) => {
    const value = offer[key];
    return value === undefined || (Array.isArray(value) && value.length === 0);
  });
  const deadlineAt = offer.deadline ? Date.parse(offer.deadline.at) : NaN;
  const deadlineStatus = offer.decision
    ? "decided"
    : Number.isFinite(deadlineAt)
      ? deadlineAt <= now
        ? "expired"
        : "open"
      : "unknown";
  const annualBase =
    offer.baseSalary !== undefined && offer.currency && offer.payPeriod
      ? {
          amount: Math.round(
            offer.baseSalary * PAY_PERIODS_PER_YEAR[offer.payPeriod],
          ),
          currency: offer.currency,
        }
      : null;
  return {
    applicationId: app.id,
    company: app.company,
    roleTitle: app.roleTitle,
    decision: offer.decision?.outcome ?? null,
    missing,
    deadlineStatus,
    annualBase,
  };
};

/** Every recorded offer, received ones included whatever the decision. */
export const listOffers = (
  userId: string,
  now = Date.now(),
): { offers: OfferSummary[]; otherActiveReminders: number } => {
  const { applications } = getUserStore(userId);
  return {
    offers: applications
      .filter((app) => app.uiStatus === "Offer")
      .map((app) => summarizeOffer(app, now)),
    otherActiveReminders: countOtherReminders(applications),
  };
};

/**
 * Two offers on an annual basis. Different currencies are named, never
 * converted; an offer without currency, base pay or period is incomplete.
 */
export const compareOffers = (
  userId: string,
  firstId: string,
  secondId: string,
  now = Date.now(),
): OfferComparison => {
  const first = summarizeOffer(findOwnedOffer(userId, firstId).app, now);
  const second = summarizeOffer(findOwnedOffer(userId, secondId).app, now);
  const a = first.annualBase;
  const b = second.annualBase;
  const pay: OfferComparison["pay"] =
    !a || !b
      ? { status: "incomplete" }
      : a.currency !== b.currency
        ? {
            status: "differentCurrencies",
            currencies: [a.currency, b.currency],
          }
        : {
            status: "comparable",
            currency: a.currency,
            difference: b.amount - a.amount,
          };
  return { first, second, pay };
};

/**
 * Records offer terms, a clarification or negotiation draft, the
 * candidate's decision, or pauses other reminders after an acceptance.
 * The application stays at Offer: receiving an offer is distinct from
 * accepting it, and a declined offer still counts as received.
 */
export const saveOfferChange = (
  userId: string,
  change: OfferChange,
): OfferChangeResult => {
  const { store, app } = findOwnedOffer(userId, change.applicationId);
  const offer = app.offerDetails ?? {};
  const now = new Date().toISOString();

  switch (change.action) {
    case "terms": {
      const { equity, bonus, notes, draft, decision, remindersPaused } = offer;
      const next = {
        equity,
        bonus,
        notes,
        draft,
        decision,
        remindersPaused,
        ...change.terms,
      };
      if (JSON.stringify(next) !== JSON.stringify(offer)) {
        app.offerDetails = next;
        app.updatedAt = now;
      }
      break;
    }
    case "draft":
      if (offer.draft !== change.draft) {
        app.offerDetails = { ...offer, draft: change.draft };
        app.updatedAt = now;
      }
      break;
    case "decide": {
      if ((offer.decision?.outcome ?? null) === change.outcome) break;
      app.offerDetails = {
        ...offer,
        decision: change.outcome
          ? { outcome: change.outcome, decidedAt: now }
          : undefined,
        // A new decision starts with reminders running again.
        remindersPaused: undefined,
      };
      app.updatedAt = now;
      app.events.unshift({
        id: createId("evt"),
        applicationId: app.id,
        fromState: app.internalState,
        toState: app.internalState,
        actor: userId,
        reason: change.outcome
          ? `Offer ${change.outcome}.`
          : "Offer decision cleared.",
        createdAt: now,
      });
      break;
    }
    case "pauseReminders": {
      if (change.paused && offer.decision?.outcome !== "accepted")
        throw new HttpException(HttpStatusCode.CONFLICT, {
          code: "error.conflict",
          message: "Record the acceptance before pausing other reminders.",
        });
      // A flag, not a deletion: every reminder date stays recorded.
      const remindersPaused = change.paused || undefined;
      if (offer.remindersPaused !== remindersPaused) {
        app.offerDetails = { ...offer, remindersPaused };
        app.updatedAt = now;
      }
      break;
    }
  }

  return {
    application: app,
    otherActiveReminders: countOtherReminders(store.applications),
  };
};
