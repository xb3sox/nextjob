import { candidateContactSchema } from "@workspace/api/schema";

import type { z } from "zod";

export type CandidateContact = z.infer<typeof candidateContactSchema>;
export type ContactKey = keyof CandidateContact;

/** The fields in display order, as on the web card. */
export const CONTACT_KEYS = [
  "phone",
  "linkedinUrl",
  "githubUrl",
  "portfolioUrl",
] as const satisfies readonly ContactKey[];

export const EMPTY_CONTACT: CandidateContact = {
  phone: "",
  linkedinUrl: "",
  githubUrl: "",
  portfolioUrl: "",
};

export type ContactErrorKind = "phone" | "url";

export type ContactValidation =
  | { ok: true; contact: CandidateContact }
  | { ok: false; errors: Partial<Record<ContactKey, ContactErrorKind>> };

const isContactKey = (value: unknown): value is ContactKey =>
  CONTACT_KEYS.some((key) => key === value);

/**
 * Checks a draft with the server's own schema, so the app rejects exactly
 * what the API would, and names which message each bad field needs.
 */
export const validateContact = (draft: CandidateContact): ContactValidation => {
  const parsed = candidateContactSchema.safeParse(draft);
  if (parsed.success) return { ok: true, contact: parsed.data };
  const errors: Partial<Record<ContactKey, ContactErrorKind>> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0];
    if (isContactKey(key)) errors[key] = key === "phone" ? "phone" : "url";
  }
  return { ok: false, errors };
};
