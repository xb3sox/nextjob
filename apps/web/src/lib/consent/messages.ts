import { translations as en } from "@c15t/translations/en";
import { translations as es } from "@c15t/translations/es";

import { translations as ar } from "./translations-ar";

/**
 * Consent banner copy per site language. Used by c15t.config.ts and by the
 * ConsentRoot options: c15t takes i18n from one place, and options passed to
 * ConsentRoot without messages would leave only English.
 */
export const consentMessages = { en, es, ar };
