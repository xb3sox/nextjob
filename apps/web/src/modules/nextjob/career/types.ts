import type {
  careerClaimItemSchema,
  careerPreferencesSchema,
  careerWorkspaceResponseSchema,
} from "@workspace/api/schema";
import type { z } from "zod";

export type CareerWorkspaceData = z.infer<typeof careerWorkspaceResponseSchema>;
export type CareerClaimItem = z.infer<typeof careerClaimItemSchema>;
export type CareerPreferences = z.infer<typeof careerPreferencesSchema>;
export type ReusableAnswer = CareerWorkspaceData["reusableAnswers"][number];
export type CandidateContact = CareerWorkspaceData["profile"]["contact"];

export interface ClaimActionPayload {
  claimId: string;
  action:
    | "confirm"
    | "edit"
    | "reject"
    | "mark_unverified"
    | "archive"
    | "resolve_conflict_keep_existing"
    | "resolve_conflict_accept_proposed";
  reason?: string;
  updates?: {
    title?: string;
    organization?: string | null;
    location?: string | null;
    startDate?: string | null;
    endDate?: string | null;
    isCurrent?: boolean;
    description?: string;
    skills?: string[];
    metrics?: string[];
  };
}
