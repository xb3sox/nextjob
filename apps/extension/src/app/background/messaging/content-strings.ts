import { getI18n, getLanguageDirection } from "@workspace/i18n";

import { isRecord } from "~/app/content/panel-text";
import { getLocale } from "~/lib/i18n";
import { Message, onMessage } from "~/lib/messaging";

import type { ContentStrings } from "~/lib/messaging";

/**
 * The content script cannot read the locale cookie or load translation
 * chunks, so the background sends the in-page panel's copy once per page.
 */
const getContentStrings = async (): Promise<ContentStrings> => {
  const client = await getI18n({ locale: await getLocale(), ns: "dashboard" });
  const locale = client.resolvedLanguage ?? client.language;
  // The raw templates, not t(): t() would interpolate {{count}} and the
  // other placeholders with nothing before the panel can fill them.
  const raw = (language: string): unknown =>
    client.getResource(language, "dashboard", "nextjob.extension.content");
  const strings = raw(locale) ?? raw("en");
  return {
    locale,
    dir: getLanguageDirection(locale),
    strings: isRecord(strings) ? strings : {},
  };
};

onMessage(Message.CONTENT_STRINGS, () => getContentStrings());
