import type { TodayActionKind } from "@workspace/api/nextjob";

/** The mobile screens a Today action can open. */
export type TodayDestination = "applications" | "jobs" | "claims" | "interview";

/**
 * Where each Today action is done on mobile. `null` would mean the app
 * has no screen for it, so the action is listed without a link.
 */
export const TODAY_DESTINATION: Record<
  TodayActionKind,
  TodayDestination | null
> = {
  verifySubmission: "applications",
  approveApplication: "applications",
  submitApplication: "applications",
  replyInvitation: "applications",
  replyReminder: "applications",
  prepareInterview: "interview",
  followUp: "applications",
  reviewClaim: "claims",
  newMatches: "jobs",
};

export type TodayDateLabel =
  | "submitted"
  | "approved"
  | "scheduled"
  | "due"
  | "posted";

/** Which date an item shows, by kind; the same rule as the web queue. */
export const TODAY_DATE_LABEL: Record<TodayActionKind, TodayDateLabel | null> =
  {
    verifySubmission: "submitted",
    approveApplication: null,
    submitApplication: "approved",
    replyInvitation: "due",
    replyReminder: "due",
    prepareInterview: "scheduled",
    followUp: "due",
    reviewClaim: null,
    newMatches: "posted",
  };

/** A short day ("Nov 19") in the reader's locale, or null for a bad date. */
export const formatTodayDay = (iso: string, locale: string): string | null => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
};
