/**
 * Recognizing the candidate's own contact fields (phone and profile links)
 * in an application form.
 *
 * These values are personal data, so recognition is strict. A field
 * qualifies through a whole word in its name, id, automation id or label,
 * never a substring: "tel" in "hotel" or "Tell us about yourself" does not
 * make a phone field, and "website" in "Company website" does not make a
 * portfolio field. A field that names another party (a reference, an
 * emergency contact, a manager, the company) never receives the
 * candidate's details, and a field that already holds a value is never
 * overwritten with them.
 */

export type ContactFieldKey = "phone" | "linkedin" | "github" | "portfolio";

export const CONTACT_FIELD_KEYS: ReadonlySet<string> = new Set<ContactFieldKey>(
  ["phone", "linkedin", "github", "portfolio"],
);

const PHONE_WORDS = new Set([
  "phone",
  "phonenumber",
  "telephone",
  "tel",
  "mobile",
  "mobilephone",
  "cell",
  "cellphone",
]);

const PORTFOLIO_WORDS = new Set([
  "portfolio",
  "website",
  "homepage",
  "personalwebsite",
]);

/** Words marking a field as belonging to someone other than the candidate. */
const OTHER_PARTY_WORDS = new Set([
  "reference",
  "references",
  "referee",
  "referrer",
  "emergency",
  "manager",
  "supervisor",
  "recruiter",
  "company",
  "employer",
  "organization",
  "organisation",
  "business",
]);

const splitWords = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/**
 * Words of an identifier, split on punctuation, both as written and with
 * camelCase split: "phoneNumber" gives "phonenumber", "phone" and
 * "number"; "LinkedIn" keeps "linkedin" alongside "linked" and "in".
 */
export const identifierWords = (text: string): string[] => [
  ...splitWords(text),
  ...splitWords(text.replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, "$1 $2")),
];

export interface ContactFieldSignals {
  /** name, id, data-automation-id and visible label of the field. */
  identifiers: readonly string[];
  autocomplete: string;
  inputType: string;
}

/** The candidate contact field this is, or null when it is not one. */
export const classifyContactField = ({
  identifiers,
  autocomplete,
  inputType,
}: ContactFieldSignals): ContactFieldKey | null => {
  const words = new Set(identifiers.flatMap(identifierWords));
  if ([...words].some((word) => OTHER_PARTY_WORDS.has(word))) {
    return null;
  }

  const auto = autocomplete.toLowerCase();
  if (
    auto === "tel" ||
    auto === "tel-national" ||
    [...words].some((word) => PHONE_WORDS.has(word)) ||
    inputType === "tel"
  ) {
    return "phone";
  }
  if (words.has("linkedin")) return "linkedin";
  if (words.has("github")) return "github";
  if ([...words].some((word) => PORTFOLIO_WORDS.has(word))) {
    return "portfolio";
  }
  return null;
};

/** Contact details never replace what a field already holds. */
export const mayFillContactField = (
  element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
): boolean => element.value.trim() === "";
