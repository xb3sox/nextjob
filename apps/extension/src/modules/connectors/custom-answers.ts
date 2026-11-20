/**
 * Matching a form field to one of the candidate's reusable answers.
 *
 * The server sends only answers its autofill policy allows, keyed by the
 * answer's category. A field receives an answer only when one of its
 * identifiers (name, id, label) is that category, compared in a canonical
 * form: lowercase, with every run of punctuation or spaces as one
 * underscore. Substring matching was unsafe: a "relocation" answer filled
 * a "relocation_notes" field, and overlapping categories depended on order.
 */

/** "Notice period", "notice-period" and "NOTICE_PERIOD" are the same key. */
export const toAnswerKey = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "_")
    .replace(/^_+|_+$/g, "");

/**
 * The answer whose category equals one of `identifiers`, or "" when none
 * does. Empty identifiers never match.
 */
export const findCustomAnswer = (
  identifiers: readonly string[],
  answers: Readonly<Record<string, string>> | undefined,
): string => {
  if (!answers) return "";
  const byKey = new Map<string, string>();
  for (const [category, value] of Object.entries(answers)) {
    const key = toAnswerKey(category);
    if (key && !byKey.has(key)) byKey.set(key, value);
  }
  for (const identifier of identifiers) {
    const key = toAnswerKey(identifier);
    const value = key ? byKey.get(key) : undefined;
    if (value) return value;
  }
  return "";
};
