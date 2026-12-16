/**
 * The consent switches, in the order the web privacy card shows them; both
 * save through `POST /privacy/consent`.
 */
export const CONSENT_FIELDS = [
  "dataProcessingConsent",
  "aiAnalysisConsent",
  "autoApplyConsent",
] as const;

export type ConsentField = (typeof CONSENT_FIELDS)[number];

/**
 * `POST /privacy/delete` answers 200 even when the database erasure failed
 * (`erased: false`): only an explicit `erased: true` counts as done.
 */
export const isErasureConfirmed = (result: unknown): boolean =>
  typeof result === "object" &&
  result !== null &&
  "erased" in result &&
  result.erased === true;

/** Same name as the web download. */
export const exportFileName = (date: Date): string =>
  `nextjob-export-${date.toISOString().slice(0, 10)}.json`;
