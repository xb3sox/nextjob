import * as z from "zod";

/**
 * The guest preview's opt-in handoff: the exact job post and CV a guest
 * previewed, kept on this device only (never in a URL, a cookie or
 * analytics) so the career page can offer them after signup. Nothing is
 * saved to the account until the candidate confirms the import.
 */
export const GUEST_HANDOFF_KEY = "nextjob:guest-handoff";

export const GUEST_HANDOFF_TTL_MS = 24 * 60 * 60 * 1000;

const MAX_TITLE_LENGTH = 120;
const MIN_TITLE_LENGTH = 3;

const guestHandoffSchema = z.object({
  version: z.literal(1),
  id: z.string().min(1),
  jobDescription: z.string().min(1).max(20000),
  resumeText: z.string().min(1).max(200000),
  createdAt: z.number().int(),
  cvImportedAt: z.number().int().nullable(),
});

export type GuestHandoff = z.infer<typeof guestHandoffSchema>;

export interface GuestHandoffInput {
  readonly jobDescription: string;
  readonly resumeText: string;
}

/** The subset of the Web Storage API the handoff uses (injectable in tests). */
export interface HandoffStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

/** localStorage, or null where storage is unavailable (SSR, blocked). */
export const getHandoffStorage = (): HandoffStorage | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};

// Same-tab writes do not fire "storage", so the handoff announces its own.
const GUEST_HANDOFF_EVENT = "nextjob:guest-handoff-change";

const notifyChange = () => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(GUEST_HANDOFF_EVENT));
  }
};

/** Subscribes to draft changes in this tab and others (useSyncExternalStore). */
export const subscribeGuestHandoff = (onChange: () => void) => {
  window.addEventListener(GUEST_HANDOFF_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(GUEST_HANDOFF_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
};

/** The stored draft as written (a stable snapshot for useSyncExternalStore). */
export const readGuestHandoffRaw = (storage: HandoffStorage): string | null => {
  try {
    return storage.getItem(GUEST_HANDOFF_KEY);
  } catch {
    return null;
  }
};

const writeDraft = (storage: HandoffStorage, draft: GuestHandoff) => {
  try {
    storage.setItem(GUEST_HANDOFF_KEY, JSON.stringify(draft));
  } catch {
    // Storage full or blocked: the handoff is simply not offered.
  }
  notifyChange();
};

export const clearGuestHandoff = (storage: HandoffStorage) => {
  try {
    storage.removeItem(GUEST_HANDOFF_KEY);
  } catch {
    // Storage blocked: there is nothing to clear.
  }
  notifyChange();
};

/** A live draft from its stored form, or null if malformed or expired. */
export const parseGuestHandoff = (
  raw: string | null,
  now: number = Date.now(),
): GuestHandoff | null => {
  if (raw === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const result = guestHandoffSchema.safeParse(parsed);
  if (!result.success) return null;
  const age = now - result.data.createdAt;
  return age >= 0 && age < GUEST_HANDOFF_TTL_MS ? result.data : null;
};

const createDraftId = (now: number): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${now}-${Math.random().toString(36).slice(2)}`;

/** Replaces any earlier draft: only the last previewed pair is offered. */
export const saveGuestHandoff = (
  storage: HandoffStorage,
  input: GuestHandoffInput,
  now: number = Date.now(),
) => {
  writeDraft(storage, {
    version: 1,
    id: createDraftId(now),
    jobDescription: input.jobDescription,
    resumeText: input.resumeText,
    createdAt: now,
    cvImportedAt: null,
  });
};

/**
 * The live draft, or null. An expired, future-dated or malformed draft is
 * removed on read, so stale personal text never lingers past its offer.
 */
export const readGuestHandoff = (
  storage: HandoffStorage,
  now: number = Date.now(),
): GuestHandoff | null => {
  const raw = readGuestHandoffRaw(storage);
  if (raw === null) return null;
  const draft = parseGuestHandoff(raw, now);
  if (draft === null) clearGuestHandoff(storage);
  return draft;
};

/**
 * Records that this draft's CV is in the account, so a retry after a failed
 * job save does not import the CV a second time. A different (newer) draft
 * is left untouched.
 */
export const markGuestHandoffCvImported = (
  storage: HandoffStorage,
  draftId: string,
  now: number = Date.now(),
) => {
  const draft = readGuestHandoff(storage, now);
  if (draft?.id !== draftId) return;
  writeDraft(storage, { ...draft, cvImportedAt: now });
};

// The draft's time comes from the browser clock, the account's from the
// server: allow this much disagreement between them.
const ACCOUNT_CLOCK_SKEW_MS = 15 * 60 * 1000;

/**
 * A draft belongs to the signup that followed the preview. An account that
 * existed before it (another person on a shared browser) is never offered
 * it.
 */
export const isGuestHandoffForAccount = (
  draft: GuestHandoff,
  accountCreatedAt: number,
): boolean => accountCreatedAt >= draft.createdAt - ACCOUNT_CLOCK_SKEW_MS;

/** The pasted post's first line as its title, when it reads like one. */
export const deriveGuestJobTitle = (jobDescription: string): string | null => {
  const firstLine = jobDescription
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstLine || firstLine.length < MIN_TITLE_LENGTH) return null;
  return firstLine.slice(0, MAX_TITLE_LENGTH);
};

/**
 * A capture URL that identifies the pasted post by a digest of its text, so
 * saving the same post again (reload, retry) reuses the same job. Only the
 * digest is in the URL, never the text.
 */
export const guestJobCaptureUrl = async (
  origin: string,
  jobDescription: string,
): Promise<string> => {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(jobDescription.trim()),
  );
  const hex = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  )
    .join("")
    .slice(0, 32);
  return `${origin}/preview#job-${hex}`;
};
