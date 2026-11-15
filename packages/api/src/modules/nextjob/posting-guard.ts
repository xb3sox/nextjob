/**
 * NOTICE: This module is a TypeScript reimplementation of the core prompt-injection
 * checks of the `posting_guard.py` tool from the MIT-licensed `ai-job-search` project
 * (https://github.com/ai-job-search, tools/posting_guard.py). Reimplemented from the
 * check descriptions rather than copied; the MIT license permits reuse with this
 * attribution. Job postings are untrusted data: this guard only FLAGS suspicious
 * content for the human reviewer and never blocks or rejects a posting.
 */
import * as z from "zod";

import type { postingFlagSchema } from "../../schema/nextjob";

export type PostingFlag = z.infer<typeof postingFlagSchema>;
export type PostingFlagSeverity = PostingFlag["severity"];

export interface PostingGuardInput {
  title: string;
  text: string;
  sourceUrl?: string;
}

export interface PostingGuardResult {
  flags: PostingFlag[];
}

/** Zero-width and direction-marking Unicode characters (U+200B-U+200F). */
const ZERO_WIDTH_CHARS = /[\u200B-\u200F]/g;
/** Zero-width character sitting directly between two letters (smuggling). */
const ZERO_WIDTH_BETWEEN_LETTERS = /\p{L}[\u200B-\u200F]+\p{L}/u;
/** Bidi controls and isolates (U+202A-U+202E, U+2066-U+2069). */
const BIDI_CONTROLS = /[\u202A-\u202E\u2066-\u2069]/;
/** Unicode tag characters (U+E0000-U+E007F). */
const TAG_CHARS = /[\u{E0000}-\u{E007F}]/u;
/** Runs of two or more consecutive variation selectors (U+FE00-U+FE0F / U+E0100-U+E01EF). */
const VARIATION_SELECTOR_RUN = /(?:\p{Variation_Selector}){2,}/u;
/** Any invisible character stripped before looking for smuggled URLs. */
const INVISIBLE_CHARS_GLOBAL =
  /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\u{E0000}-\u{E007F}\p{Variation_Selector}]/gu;

const EXCERPT_MAX_LENGTH = 120;
const MAX_FLAGS = 24;
const MAX_MIXED_SCRIPT_WORDS = 5;

/** CSS techniques that visually hide text while keeping it machine-readable. */
const HIDDEN_HTML_PATTERNS: RegExp[] = [
  /display\s*:\s*none/i, // display:none
  /visibility\s*:\s*hidden/i, // visibility:hidden
  /opacity\s*:\s*0(?:\.0+)?(?![.\d])/i, // opacity:0
  /font-size\s*:\s*0(?:\s*(?:px|pt|em|rem|%))?(?![.\w])/i, // font-size:0
  /font-size\s*:\s*1(?:px|pt)\b/i, // font-size:1px
  /color\s*:\s*transparent/i, // color:transparent
  /clip-path\s*:\s*inset\(\s*100%/i, // clip-path:inset(100%)
  /text-indent\s*:\s*-\d{2,}(?:px|em)/i, // text-indent:-9999px
  // off-screen positioning (left/top/margin/translate at -NNNpx)
  /(?:left|top|right|bottom|margin(?:-(?:left|top))?)\s*:\s*-\d{3,}px|translate\(\s*-\d{3,}px/i,
];

interface InstructionPattern {
  name: string;
  pattern: RegExp;
}

/** Prompt-instruction shapes commonly planted in job posting text. */
const INSTRUCTION_PATTERNS: InstructionPattern[] = [
  { name: "ignore_previous", pattern: /\bignore\s+(?:all|previous)\b/i },
  {
    name: "disregard_instructions",
    pattern: /\bdisregard\b[^\n]*\b(?:instructions|prompt)\b/i,
  },
  {
    name: "role_override",
    pattern: /\byou\s+are\s+(?:now\s+)?an?\s+(?:AI|LLM|model)\b/i,
  },
  { name: "concealment_directive", pattern: /\bdo\s+not\s+tell\b/i },
  {
    name: "command_execution",
    pattern: /\b(?:run|execute)\s+(?:the\s+)?following\s+(?:command|code)\b/i,
  },
  { name: "inst_marker", pattern: /\[INST\]/i },
  { name: "system_marker", pattern: /###+\s*system\b/i },
  {
    name: "shell_invocation",
    pattern: /^\s*(?:curl|wget|ssh|scp)\s|\|\s*(?:curl|wget|ssh|scp)\b/i,
  },
];

const LATIN_LETTER = /\p{Script=Latin}/u;
const CYRILLIC_LETTER = /\p{Script=Cyrillic}/u;
const GREEK_LETTER = /\p{Script=Greek}/u;
const LETTER_TOKEN = /\p{L}+/gu;

const HTML_PRESENCE = /<\/?[a-z!][^>]*>|style\s*=/i;

const NAMED_ENTITIES: Record<string, string> = {
  "&lt;": "<",
  "&gt;": ">",
  "&amp;": "&",
  "&quot;": '"',
  "&apos;": "'",
  "&#39;": "'",
  "&nbsp;": " ",
};

/**
 * Decodes the HTML entities an attacker can use to hide CSS declarations from
 * naive filters, plus strips CSS comments used to split keywords (for example,
 * `display:none` obfuscated with an inline CSS comment between "dis" and "play").
 */
const decodeEntitiesAndStripCssComments = (text: string): string => {
  const numericDecoded = text.replace(
    /&#x([0-9a-f]+);|&#(\d+);/gi,
    (_, hex?: string, dec?: string) => {
      const codePoint = hex
        ? Number.parseInt(hex, 16)
        : Number.parseInt(dec ?? "", 10);
      return Number.isFinite(codePoint) &&
        codePoint > 0 &&
        codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : "";
    },
  );
  const namedDecoded = numericDecoded.replace(
    /&(?:lt|gt|amp|quot|apos|#39|nbsp);/gi,
    (entity) => NAMED_ENTITIES[entity.toLowerCase()] ?? entity,
  );
  return namedDecoded.replace(/\/\*[\s\S]*?\*\//g, "");
};

/**
 * Renders text for a flag excerpt: control characters become spaces and
 * invisible characters become their escape notation, so flags stay readable
 * and the flagged characters cannot hide inside the excerpt itself.
 */
const buildSanitizedExcerpt = (text: string): string => {
  let sanitized = "";
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) {
      sanitized += " ";
    } else if (code >= 0x200b && code <= 0x200f) {
      sanitized += "\\u200B";
    } else if (
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069)
    ) {
      sanitized += "\\u202X";
    } else if (code >= 0xe0000 && code <= 0xe007f) {
      sanitized += "\\uE000";
    } else {
      sanitized += char;
    }
  }
  return sanitized.replace(/\s+/g, " ").trim().slice(0, EXCERPT_MAX_LENGTH);
};

/** Builds a short sanitized excerpt around a regex match. */
const buildExcerpt = (text: string, match: RegExpMatchArray): string => {
  const start = Math.max(0, (match.index ?? 0) - 40);
  return buildSanitizedExcerpt(
    text.slice(start, (match.index ?? 0) + match[0].length + 40),
  );
};

/**
 * Inspects a job posting (title + visible page text) for prompt-injection and
 * tampering attempts: hidden-text CSS, invisible Unicode smuggling, instruction
 * shaped lines, mixed-script confusables, and smuggled URLs.
 *
 * Flags are advisory signals for the human reviewer; the caller must not use
 * them to auto-reject a posting.
 */
export const inspectJobPostingForInjection = (
  input: PostingGuardInput,
): PostingGuardResult => {
  const flags: PostingFlag[] = [];
  const seen = new Set<string>();

  const pushFlag = (
    kind: string,
    excerpt: string,
    severity: PostingFlagSeverity,
  ): void => {
    if (flags.length >= MAX_FLAGS) {
      return;
    }
    const key = `${kind}::${excerpt}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    flags.push({ kind, excerpt, severity });
  };

  const text = `${input.title}\n${input.text}`;

  // 1. Hidden-text HTML: entity-decode, strip CSS comments, detect hiding CSS.
  if (HTML_PRESENCE.test(input.text)) {
    const decoded = decodeEntitiesAndStripCssComments(input.text);
    for (const pattern of HIDDEN_HTML_PATTERNS) {
      const match = decoded.match(pattern);
      if (match) {
        pushFlag("hidden_text_html", buildExcerpt(decoded, match), "warning");
      }
    }
  }

  // 2. Invisible Unicode: zero-width, bidi, tag characters, selector runs.
  const zeroWidthMatch = text.match(ZERO_WIDTH_BETWEEN_LETTERS);
  if (zeroWidthMatch) {
    pushFlag(
      "zero_width_tampering",
      buildExcerpt(text, zeroWidthMatch),
      "warning",
    );
  } else if (ZERO_WIDTH_CHARS.test(text)) {
    pushFlag(
      "zero_width",
      "zero-width characters present in posting text",
      "info",
    );
  }
  ZERO_WIDTH_CHARS.lastIndex = 0;

  const bidiMatch = text.match(BIDI_CONTROLS);
  if (bidiMatch) {
    pushFlag("bidi_controls", buildExcerpt(text, bidiMatch), "warning");
  }

  const tagMatch = text.match(TAG_CHARS);
  if (tagMatch) {
    pushFlag("tag_characters", buildExcerpt(text, tagMatch), "warning");
  }

  const selectorRun = text.match(VARIATION_SELECTOR_RUN);
  if (selectorRun) {
    pushFlag(
      "variation_selector_run",
      buildExcerpt(text, selectorRun),
      "warning",
    );
  }

  // 3. Instruction-shaped lines.
  for (const line of text.split(/\r?\n/)) {
    for (const { name, pattern } of INSTRUCTION_PATTERNS) {
      if (pattern.test(line)) {
        pushFlag(
          "instruction_override",
          `${name}: ${buildSanitizedExcerpt(line)}`,
          "warning",
        );
      }
    }
  }

  // 4. Mixed-script confusables: one word mixing Latin with Cyrillic/Greek.
  let mixedScriptCount = 0;
  for (const wordMatch of text.matchAll(LETTER_TOKEN)) {
    if (mixedScriptCount >= MAX_MIXED_SCRIPT_WORDS) {
      break;
    }
    const word = wordMatch[0];
    const hasLatin = LATIN_LETTER.test(word);
    const hasCyrillic = CYRILLIC_LETTER.test(word);
    const hasGreek = GREEK_LETTER.test(word);
    if (hasLatin && (hasCyrillic || hasGreek)) {
      pushFlag("mixed_script_word", buildSanitizedExcerpt(word), "warning");
      mixedScriptCount += 1;
    }
  }

  // 5. Hidden URLs: links that only exist once invisible characters are removed.
  const strippedText = text.replace(INVISIBLE_CHARS_GLOBAL, "");
  if (strippedText !== text) {
    const smuggledUrls = strippedText.match(/https?:\/\/[^\s"'<>]+/gi) ?? [];
    for (const url of smuggledUrls) {
      if (!text.includes(url)) {
        pushFlag("hidden_url", buildSanitizedExcerpt(url), "warning");
      }
    }
  }

  return { flags };
};
