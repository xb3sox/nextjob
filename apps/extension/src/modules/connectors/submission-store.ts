import { storage } from "wxt/utils/storage";

import type { SubmissionRecord } from "./types";
import type { WxtStorageItem } from "wxt/utils/storage";

/**
 * Submission history storage for ATS connectors.
 *
 * History used to live in `window.localStorage`, which in content scripts is
 * the host page's (ATS site's) storage — unreliable and visible to the page.
 * Records now live in `browser.storage.local` (extension-scoped) via the WXT
 * storage util, keeping the same `SubmissionRecord[]` shape. The first read
 * after this change migrates any legacy localStorage records and removes the
 * legacy key.
 */

const items = new Map<
  string,
  WxtStorageItem<SubmissionRecord[], Record<string, unknown>>
>();

const getItem = (storageKey: string) => {
  const wxtKey: `local:${string}` = `local:${storageKey}`;
  let item = items.get(wxtKey);
  if (!item) {
    item = storage.defineItem<SubmissionRecord[]>(wxtKey, { fallback: [] });
    items.set(wxtKey, item);
  }
  return item;
};

const readLegacyRecords = (storageKey: string): SubmissionRecord[] => {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return [];
    }
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed as SubmissionRecord[];
  } catch {
    // Unreadable legacy data — start fresh
    return [];
  }
};

export const getSubmissionRecords = async (
  storageKey: string,
): Promise<SubmissionRecord[]> => {
  try {
    const item = getItem(storageKey);
    const existing = await item.getValue();
    if (existing.length > 0) {
      return existing;
    }

    const legacy = readLegacyRecords(storageKey);
    if (legacy.length > 0) {
      await item.setValue(legacy);
      try {
        window.localStorage.removeItem(storageKey);
      } catch {
        // Legacy cleanup is best-effort
      }
      return legacy;
    }
    return [];
  } catch {
    // Storage unavailable (e.g. non-extension context) — empty history
    return [];
  }
};

/** Keep the most recent records only; history is a dedupe aid, not an archive. */
const MAX_SUBMISSION_RECORDS = 100;

export const saveSubmissionRecords = async (
  storageKey: string,
  records: SubmissionRecord[],
): Promise<void> => {
  try {
    await getItem(storageKey).setValue(
      records.slice(Math.max(0, records.length - MAX_SUBMISSION_RECORDS)),
    );
  } catch {
    // Storage unavailable — history stays session-only for this run
  }
};

export const clearSubmissionRecords = async (
  storageKey: string,
): Promise<void> => {
  try {
    await getItem(storageKey).removeValue();
  } catch {
    // Ignore storage failures
  }
};
