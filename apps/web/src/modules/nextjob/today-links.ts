import { pathsConfig } from "~/config/paths";

import type { TodayActionKind } from "@workspace/api/nextjob";

/** The query key every Today destination reads to open the named record. */
export const DEEP_LINK_PARAM = "id";

const { applications, career, interview, jobs } = pathsConfig.dashboard.user;

/** Where each kind of action is done, and where its items open. */
const ACTION_PATHS: Record<
  TodayActionKind,
  { readonly area: string; readonly item: string }
> = {
  verifySubmission: { area: applications, item: applications },
  approveApplication: { area: applications, item: applications },
  submitApplication: { area: applications, item: applications },
  replyInvitation: { area: applications, item: applications },
  replyReminder: { area: applications, item: applications },
  // The item is the application the interview belongs to.
  prepareInterview: { area: interview, item: applications },
  followUp: { area: applications, item: applications },
  reviewClaim: { area: career, item: career },
  newMatches: { area: jobs, item: jobs },
};

/** The page where a kind of action is done. */
export const todayAreaHref = (kind: TodayActionKind): string =>
  ACTION_PATHS[kind].area;

/** A link that opens the exact record a Today item names. */
export const todayItemHref = (kind: TodayActionKind, id: string): string =>
  `${ACTION_PATHS[kind].item}?${DEEP_LINK_PARAM}=${encodeURIComponent(id)}`;
