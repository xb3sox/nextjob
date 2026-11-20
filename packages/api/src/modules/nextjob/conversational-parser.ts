/**
 * Reads a short career update written in English, Arabic or Spanish ("I
 * was promoted to Staff Engineer at Acme", "تمت ترقيتي إلى مدير منتج",
 * "Obtuve la certificación AWS Solutions Architect") into the fields of a
 * proposed claim. It never invents anything: what the message does not say
 * stays null, and the candidate reviews the proposal before it counts.
 */

export type ConversationalCategory = "experience" | "certification" | "skill";

export interface ConversationalUpdate {
  category: ConversationalCategory;
  /** The role, certification or skills named; null if none was found. */
  title: string | null;
  /** The organization named in the message; null if none was. */
  organization: string | null;
  /** Skills listed after a "learned …" phrase. */
  skills: string[];
}

/** Letters and digits in any script, plus what names and titles use. */
const NAME = String.raw`[\p{L}\p{N}][\p{L}\p{N}\p{M}\s/&+#.'’-]*?`;
const END = String.raw`\s*[.!؟?]*\s*$`;
/**
 * Not inside a word, in any script (\b only sees ASCII letters): keeps
 * "learned" from reading as "earned". Arabic triggers do without it, as
 * و (and) attaches to the next word.
 */
const WORD_START = String.raw`(?<!\p{L})`;

/** Arabic vowel marks, shadda, sukun, superscript alef, and tatweel. */
const AR_MARKS = String.raw`[\u064B-\u065F\u0670\u0640]*`;

/**
 * An Arabic trigger phrase that also matches when written with vowel
 * marks, tatweel or another form of alef. The text a pattern captures
 * keeps whatever the candidate wrote.
 */
const arabic = (...phrases: string[]): string =>
  phrases
    .map((phrase) =>
      // Arabic letters are single code units, so this splits by letter.
      Array.from(phrase)
        .map((ch) => {
          if (/\s/u.test(ch)) return String.raw`\s+`;
          if ("اأإآ".includes(ch)) return `[اأإآ]${AR_MARKS}`;
          return ch + AR_MARKS;
        })
        .join(""),
    )
    .join("|");

/** A list of skills: like NAME, but commas and list words are allowed. */
const LIST = String.raw`[\p{L}\p{N}][^.!؟?]*?`;

const PROMOTION: readonly RegExp[] = [
  // English
  new RegExp(
    String.raw`${WORD_START}promoted\s+(?:to|as)\s+(?:an?\s+|the\s+)?(?<title>${NAME})(?:\s+(?:at|with)\s+(?<org>${NAME}))?${END}`,
    "iu",
  ),
  // Spanish
  new RegExp(
    String.raw`${WORD_START}(?:me\s+(?:ascendieron|promovieron)|fui\s+(?:ascendid[oa]|promovid[oa]))\s+(?:a|como)\s+(?:la\s+|el\s+)?(?<title>${NAME})(?:\s+en\s+(?<org>${NAME}))?${END}`,
    "iu",
  ),
  // Arabic
  new RegExp(
    String.raw`(?:${arabic("تمت ترقيتي", "ترقيت", "رقيت")})\s+(?:${arabic("إلى منصب", "إلى", "لمنصب")})\s+(?<title>${NAME})(?:\s+(?:${arabic("في", "لدى")})\s+(?<org>${NAME}))?${END}`,
    "u",
  ),
];

const CERTIFICATION: readonly RegExp[] = [
  new RegExp(
    String.raw`${WORD_START}(?:earned|completed|passed|got|obtained)\s+(?:the\s+|my\s+|an?\s+)?(?<title>${NAME})${END}`,
    "iu",
  ),
  new RegExp(
    String.raw`${WORD_START}certified\s+in\s+(?<title>${NAME})${END}`,
    "iu",
  ),
  new RegExp(
    String.raw`${WORD_START}(?:obtuve|complet[ée]|aprob[ée]|me\s+certifiqu[ée]\s+en)\s+(?:la\s+|el\s+|mi\s+)?(?<title>${NAME})${END}`,
    "iu",
  ),
  new RegExp(
    String.raw`(?:${arabic("حصلت على", "أكملت", "اجتزت", "نلت")})\s+(?<title>${NAME})${END}`,
    "u",
  ),
];

const SKILLS: readonly RegExp[] = [
  new RegExp(
    String.raw`${WORD_START}(?:learned|learnt|added\s+skills?|(?:now\s+)?proficient\s+in|picked\s+up)\s+(?<skills>${LIST})${END}`,
    "iu",
  ),
  new RegExp(
    String.raw`${WORD_START}(?:aprend[ií]|ahora\s+domino|a[ñn]ad[ií]\s+(?:la\s+)?habilidad(?:es)?(?:\s+de)?)\s+(?<skills>${LIST})${END}`,
    "iu",
  ),
  new RegExp(
    String.raw`(?:${arabic("أضفت مهارات", "أضفت مهارة", "تعلمت", "أتقنت")})\s+(?<skills>${LIST})${END}`,
    "u",
  ),
];

const clean = (value: string | undefined): string | null => {
  const trimmed = value?.trim().replace(/\s+/g, " ") ?? "";
  return trimmed.length > 0 ? trimmed.slice(0, 120) : null;
};

const firstMatch = (
  patterns: readonly RegExp[],
  message: string,
): Record<string, string | undefined> | null => {
  for (const pattern of patterns) {
    const groups = pattern.exec(message)?.groups;
    if (groups) return groups;
  }
  return null;
};

/** Splits "Rust, Go and Kotlin" / "Rust y Go" / "Rust و Go" into skills. */
const splitSkills = (text: string): string[] =>
  text
    // \b does not see Arabic letters, so list words need spaces around them.
    .split(/\s*[,،;]\s*|\s+(?:and|y|e)\s+|\s+و[\u064B-\u065F]*\s*/iu)
    .map((skill) => skill.trim())
    .filter((skill) => skill.length > 0)
    .slice(0, 20);

export const parseConversationalUpdate = (
  message: string,
): ConversationalUpdate => {
  const text = message.trim();

  const promotion = firstMatch(PROMOTION, text);
  if (promotion) {
    return {
      category: "experience",
      title: clean(promotion.title),
      organization: clean(promotion.org),
      skills: [],
    };
  }

  const certification = firstMatch(CERTIFICATION, text);
  if (certification) {
    return {
      category: "certification",
      title: clean(certification.title),
      // The issuer is rarely named; it is left for the candidate.
      organization: null,
      skills: [],
    };
  }

  const skills = firstMatch(SKILLS, text);
  if (skills?.skills) {
    const listed = splitSkills(skills.skills);
    return {
      category: "skill",
      title: listed.length > 0 ? listed.join(", ").slice(0, 120) : null,
      organization: null,
      skills: listed,
    };
  }

  return {
    category: "experience",
    title: null,
    organization: null,
    skills: [],
  };
};
