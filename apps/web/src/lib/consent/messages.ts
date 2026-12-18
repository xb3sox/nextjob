import { translations as en } from "@c15t/translations/en";
import { translations as es } from "@c15t/translations/es";

import { translations as ar } from "./translations-ar";

/**
 * Consent banner copy per site language. Used by c15t.config.ts and by the
 * ConsentRoot options: c15t takes i18n from one place, and options passed to
 * ConsentRoot without messages would leave only English.
 */
export const consentMessages = { en, es, ar };

type ConsentLanguage = keyof typeof consentMessages;

const isConsentLanguage = (locale: string): locale is ConsentLanguage =>
  Object.hasOwn(consentMessages, locale);

/**
 * Only the page's language, so the RSC payload of every route does not carry
 * the banner copy of the other languages (#557). Unknown locales get English.
 */
export const consentMessagesFor = (locale: string) => {
  const language = isConsentLanguage(locale) ? locale : "en";
  return { [language]: consentMessages[language] };
};
