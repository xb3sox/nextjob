import * as z from "zod";

import type { $ZodRawIssue } from "zod/v4/core";

interface PlainMessages {
  required: string;
  min: (count: number) => string;
  max: (count: number) => string;
  exact: (count: number) => string;
  email: string;
  minValue: (value: number) => string;
  maxValue: (value: number) => string;
}

/**
 * Plain wording for the form issues people actually hit (empty, too
 * short, too long, a bad email, a number out of range). Zod's own locales
 * print the type and an operator ("expected string to have >=8
 * characters"), which reads as an error dump.
 *
 * The Arabic avoids putting the number next to the noun: the noun's form
 * depends on the count (3-10 plural, 11+ singular), so it states the limit
 * as "minimum number of characters: 8" instead.
 */
const PLAIN_MESSAGES: Record<string, PlainMessages> = {
  en: {
    required: "Required",
    min: (count) => `Must be at least ${count} characters`,
    max: (count) =>
      `Must be at most ${count} ${count === 1 ? "character" : "characters"}`,
    exact: (count) =>
      `Must be exactly ${count} ${count === 1 ? "character" : "characters"}`,
    email: "Enter a valid email address",
    minValue: (value) => `Must be at least ${value}`,
    maxValue: (value) => `Must be at most ${value}`,
  },
  es: {
    required: "Obligatorio",
    min: (count) => `Debe tener al menos ${count} caracteres`,
    max: (count) =>
      `Debe tener como máximo ${count} ${count === 1 ? "carácter" : "caracteres"}`,
    exact: (count) =>
      `Debe tener exactamente ${count} ${count === 1 ? "carácter" : "caracteres"}`,
    email: "Introduce un correo electrónico válido",
    minValue: (value) => `Debe ser al menos ${value}`,
    maxValue: (value) => `Debe ser como máximo ${value}`,
  },
  ar: {
    required: "هذا الحقل مطلوب",
    min: (count) => `الحد الأدنى لعدد الأحرف: ${count}`,
    max: (count) => `الحد الأقصى لعدد الأحرف: ${count}`,
    exact: (count) => `عدد الأحرف المطلوب: ${count}`,
    email: "أدخل بريدًا إلكترونيًا صالحًا",
    minValue: (value) => `يجب ألا تقل القيمة عن ${value}`,
    maxValue: (value) => `يجب ألا تزيد القيمة عن ${value}`,
  },
};

const getPlainMessage = (
  messages: PlainMessages,
  issue: $ZodRawIssue,
): string | undefined => {
  if (issue.code === "invalid_type" && issue.input === undefined) {
    return messages.required;
  }

  if (issue.code === "invalid_format" && issue.format === "email") {
    return messages.email;
  }

  // Inclusive number limits only; exclusive ones keep Zod's wording.
  if (issue.origin === "number" && issue.inclusive) {
    if (issue.code === "too_small") {
      return messages.minValue(Number(issue.minimum));
    }
    if (issue.code === "too_big") {
      return messages.maxValue(Number(issue.maximum));
    }
  }

  if (issue.origin !== "string") {
    return undefined;
  }

  if (issue.code === "too_small") {
    const minimum = Number(issue.minimum);
    if (issue.exact) return messages.exact(minimum);
    // An empty value against .min(1) (or .nonempty()) means it is missing.
    if (minimum <= 1) return messages.required;
    return messages.min(minimum);
  }

  if (issue.code === "too_big") {
    const maximum = Number(issue.maximum);
    return issue.exact ? messages.exact(maximum) : messages.max(maximum);
  }

  return undefined;
};

/**
 * Zod's locale for `locale`, with plain wording for common text-field
 * issues. Every other issue keeps Zod's translated message.
 */
export const withPlainMessages = (
  locale: string,
  zodLocale: typeof z.locales.en,
): typeof z.locales.en => {
  const messages = PLAIN_MESSAGES[locale] ?? PLAIN_MESSAGES.en;

  return () => {
    const base = zodLocale();
    return {
      ...base,
      localeError: (issue) =>
        (messages && getPlainMessage(messages, issue)) ??
        base.localeError?.(issue),
    };
  };
};
