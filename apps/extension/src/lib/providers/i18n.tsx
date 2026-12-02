import { useEffect } from "react";

import {
  I18nProvider as I18nClientProvider,
  getLanguageDirection,
  useTranslation,
} from "@workspace/i18n";

import { appConfig } from "~/config/app";
import { useLocale } from "~/lib/i18n";

// Follows the language the UI renders, which the locale picker switches at
// once, so `lang` and `dir` never lag the text after a live locale change.
const DocumentLocale = () => {
  const { i18n } = useTranslation("common", { useSuspense: false });
  const language = i18n.resolvedLanguage ?? i18n.language;

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = getLanguageDirection(language);
  }, [language]);

  return null;
};

export const I18nProvider = ({ children }: { children: React.ReactNode }) => {
  const { data: locale, isLoading } = useLocale();

  if (isLoading) return null;

  return (
    <I18nClientProvider locale={locale} defaultLocale={appConfig.locale}>
      <DocumentLocale />
      {children}
    </I18nClientProvider>
  );
};
