/**
 * The numbers the mobile Interview prep and Networking screens show, by the
 * web's rules (interview-prep-workspace.tsx), so both apps agree.
 */

export interface RubricScores {
  starCompleteness: number;
  specificity: number;
  structure: number;
}

/** A mock session's score: the mean of its three rubric scores. */
export const averageRubricScore = (scores: RubricScores): number =>
  Math.round(
    (scores.starCompleteness + scores.specificity + scores.structure) / 3,
  );

/** How many of a STAR story's four parts are written. */
export const storyFilledParts = (story: {
  situation: string;
  task: string;
  action: string;
  result: string;
}): number =>
  [story.situation, story.task, story.action, story.result].filter(
    (part) => part.trim().length > 0,
  ).length;

export type ReferralStatus =
  | "draft"
  | "sent"
  | "replied"
  | "accepted"
  | "declined";

/** The `nextjob.network.referrals` key naming each status. */
export const REFERRAL_STATUS_KEY = {
  draft: "statusDraft",
  sent: "statusSent",
  replied: "statusReplied",
  accepted: "statusAccepted",
  declined: "statusDeclined",
} as const satisfies Record<ReferralStatus, string>;
