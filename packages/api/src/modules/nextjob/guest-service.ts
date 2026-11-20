import * as z from "zod";

/**
 * Guest preview (§3 P2-12): deterministic pre-signup value moment. The
 * visitor pastes a job description and their resume text; the engine
 * cross-references both and returns an honest keyword match plus the
 * visitor's own strongest lines as "proven" bullets.
 *
 * Hard rules:
 * - Nothing is persisted — the payload is processed in memory and dropped.
 * - No AI, no external calls: fully deterministic, no consent needed.
 * - Bullets are copied verbatim from the visitor's resume — zero
 *   fabrication, consistent with the verified-ledger product truth.
 */

export const guestPreviewPayloadSchema = z.object({
  jobDescription: z.string().trim().min(50).max(20000),
  resumeText: z.string().trim().min(50).max(20000),
});

export const guestPreviewResponseSchema = z.object({
  matchedKeywords: z.array(z.string()).max(12),
  missingKeywords: z.array(z.string()).max(12),
  matchPct: z.number().min(0).max(100),
  provenBullets: z.array(z.string()).max(4),
});

export type GuestPreviewPayload = z.infer<typeof guestPreviewPayloadSchema>;
export type GuestPreviewResponse = z.infer<typeof guestPreviewResponseSchema>;

const STOPWORDS: ReadonlySet<string> = new Set([
  "the",
  "and",
  "with",
  "for",
  "you",
  "your",
  "will",
  "our",
  "are",
  "have",
  "has",
  "this",
  "that",
  "from",
  "into",
  "onto",
  "about",
  "across",
  "all",
  "any",
  "who",
  "what",
  "work",
  "working",
  "role",
  "job",
  "team",
  "teams",
  "years",
  "year",
  "experience",
  "strong",
  "plus",
  "using",
  "used",
  "ability",
  "skills",
  "skill",
  "knowledge",
  "proficiency",
  "candidate",
  "candidates",
  "requirements",
  "responsibilities",
  "preferred",
  "qualifications",
  "must",
  "should",
  "their",
  "they",
  "them",
  "other",
  "others",
  "new",
  "help",
  "join",
  "company",
  "apply",
  "application",
  "opportunity",
  "benefits",
  "salary",
  "full",
  "time",
  "part",
  "remote",
  "hybrid",
  "onsite",
  "not",
  "but",
  "also",
  "can",
  "may",
  "more",
  "than",
  "over",
  "under",
  "within",
  "across",
  "including",
  "include",
  "includes",
  "etc",
  "per",
  "via",
  "well",
  "good",
  "great",
  "best",
  "like",
  "want",
  "need",
  "looking",
  "hire",
  "hiring",
  "please",
  "us",
  "we",
  "it",
  "its",
  "as",
  "at",
  "by",
  "in",
  "of",
  "on",
  "or",
  "to",
  "an",
  "a",
  "is",
  "be",
  "been",
  "being",
  "was",
  "were",
  "if",
  "so",
  "such",
  "some",
  "most",
  "both",
  "each",
  "when",
  "while",
  "during",
  "after",
  "before",
  "between",
  "through",
  "against",
  "without",
  "how",
  "why",
  "where",
  "which",
  "who",
  "whom",
  "one",
  "two",
  "three",
  "five",
  "ten",
  // Job-ad verbs and filler that are not requirements.
  "build",
  "built",
  "own",
  "ship",
  "create",
  "deliver",
  "drive",
  "excellent",
  "written",
  "required",
  "exposure",
  "understanding",
  // Arabic, as normalizeTerm leaves them: alef forms unified, no
  // diacritics, a leading "ال" dropped ("الذين" becomes "ذين"; "التي" and
  // "الذي" shrink below the length floor on their own).
  "في",
  "من",
  "علي",
  "الي",
  "عن",
  "مع",
  "هذا",
  "هذه",
  "ذلك",
  "تلك",
  "ذين",
  "كما",
  "او",
  "ان",
  "لدي",
  "عند",
  "بين",
  "كل",
  "اي",
  "قد",
  "لقد",
  "ثم",
  "حتي",
  "نحن",
  "انت",
  "هو",
  "هي",
  "هم",
  "كان",
  "تكون",
  "يكون",
  "غير",
  "بعد",
  "قبل",
  "خلال",
  "حول",
  "ضمن",
  "عبر",
  "مثل",
  "ايضا",
  "نبحث",
  "تبحث",
]);

// Any script's letters, so Arabic postings and resumes tokenize too.
const WORD_PATTERN = /\p{L}[\p{L}\p{M}\p{N}+#.]{1,}/gu;

/**
 * One key per word across spellings: lowercase, Arabic diacritics and
 * tatweel removed, alef/yaa/taa-marbuta forms unified, and a leading
 * definite article ("ال", "وال", "بال", "لل") dropped so "الخبرة" and
 * "خبرة" match.
 */
const normalizeTerm = (word: string): string =>
  word
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/^(?:وال|بال|فال|كال|ال|لل)(?=\p{L}{2})/u, "")
    .replace(/[^\p{L}\p{N}+#]+$/u, "");

// English plural to singular ("components" = "component"); "-ss" stays.
const singularize = (term: string): string =>
  term.replace(/(?<=[a-z]{3}[^s])s$/, "");

const tokenizeWords = (
  text: string,
): Array<{ term: string; display: string }> =>
  (text.match(WORD_PATTERN) ?? []).map((word) => {
    // Strip trailing punctuation so "TypeScript." and "TypeScript" count
    // as one term (mid-word dots like Node.js survive); keep the
    // posting's own casing for display so brands don't degrade.
    return {
      term: normalizeTerm(word),
      // Trailing dots are sentence punctuation, not part of the term; the
      // dot is kept only mid-word (Node.js).
      display: word.replace(/[^\p{L}\p{M}\p{N}+#.]+$/u, "").replace(/\.+$/, ""),
    };
  });

/** Real requirements shorter than the three-character floor. */
const SHORT_SKILLS: ReadonlySet<string> = new Set([
  "c#",
  "f#",
  "go",
  "js",
  "ts",
  "ui",
  "ux",
  "ai",
  "ml",
  "qa",
  "bi",
]);

const buildTermFrequency = (
  text: string,
): Map<string, { count: number; display: string }> => {
  const frequencies = new Map<string, { count: number; display: string }>();
  for (const { term: word, display } of tokenizeWords(text)) {
    // Stopwords are listed as written ("requirements"), so check before
    // folding plurals, and again after ("tools" -> "tool").
    const term = singularize(word);
    const isTooShort = term.length < 3 && !SHORT_SKILLS.has(term);
    if (STOPWORDS.has(word) || STOPWORDS.has(term) || isTooShort) {
      continue;
    }
    const existing = frequencies.get(term);
    if (existing) {
      existing.count += 1;
    } else {
      frequencies.set(term, { count: 1, display });
    }
  }
  return frequencies;
};

/** Verbatim, metric-bearing, keyword-adjacent lines make the best proof. */
const scoreResumeLine = (
  line: string,
  matchedTerms: ReadonlySet<string>,
): number => {
  const lower = line.toLowerCase();
  let score = 0;
  if (/\d/.test(line)) score += 2; // metrics
  for (const term of matchedTerms) {
    if (lower.includes(term)) score += 3;
  }
  if (line.length < 30 || line.length > 220) score -= 10;
  if (
    /^(experience|skills|education|summary|projects|certifications)$/i.test(
      line.trim(),
    )
  ) {
    score -= 10; // section headers
  }
  return score;
};

export const buildGuestPreview = (
  payload: GuestPreviewPayload,
): GuestPreviewResponse => {
  const jobFrequencies = buildTermFrequency(payload.jobDescription);
  const resumeFrequencies = buildTermFrequency(payload.resumeText);

  const matched: Array<{ term: string; count: number; display: string }> = [];
  const missing: Array<{ count: number; display: string }> = [];

  // Every requirement counts toward fit, weighted by how often the posting
  // repeats it. Frequency only orders what is shown; it never hides a
  // requirement from the score.
  let matchedWeight = 0;
  let totalWeight = 0;
  for (const [term, entry] of jobFrequencies) {
    totalWeight += entry.count;
    if (resumeFrequencies.has(term)) {
      matchedWeight += entry.count;
      matched.push({ term, count: entry.count, display: entry.display });
    } else {
      missing.push({ count: entry.count, display: entry.display });
    }
  }

  matched.sort((a, b) => b.count - a.count);
  missing.sort((a, b) => b.count - a.count);

  const matchedKeywords = matched.slice(0, 12).map((entry) => entry.display);
  const missingKeywords = missing.slice(0, 12).map((entry) => entry.display);

  const matchPct =
    totalWeight > 0 ? Math.round((matchedWeight / totalWeight) * 100) : 0;

  const matchedTerms = new Set(matched.map((entry) => entry.term));
  const provenBullets = payload.resumeText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length >= 30 && line.length <= 220)
    .map((line) => ({ line, score: scoreResumeLine(line, matchedTerms) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((entry) => entry.line.replace(/\s+/g, " "));

  return {
    matchedKeywords,
    missingKeywords,
    matchPct,
    provenBullets,
  };
};
