/* oxlint-disable i18next/no-literal-string */
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@workspace/ui-web/accordion";
import { buttonVariants } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";
import { SectionHeader } from "~/modules/marketing/home/section-header";
import { Section } from "~/modules/marketing/layout/section";

const questions = [
  {
    question: "faq.question.whatIsNextjob.question",
    answer: "faq.question.whatIsNextjob.answer",
  },
  {
    question: "faq.question.howNoFabrication.question",
    answer: "faq.question.howNoFabrication.answer",
  },
  {
    question: "faq.question.verifySubmissions.question",
    answer: "faq.question.verifySubmissions.answer",
  },
  {
    question: "faq.question.uncertainSubmissions.question",
    answer: "faq.question.uncertainSubmissions.answer",
  },
  {
    question: "faq.question.extensionAutofill.question",
    answer: "faq.question.extensionAutofill.answer",
  },
  {
    question: "faq.question.importExport.question",
    answer: "faq.question.importExport.answer",
  },
  {
    question: "faq.question.conversationalUpdates.question",
    answer: "faq.question.conversationalUpdates.answer",
  },
  {
    question: "faq.question.rtlSupport.question",
    answer: "faq.question.rtlSupport.answer",
  },
  {
    question: "faq.question.privacy.question",
    answer: "faq.question.privacy.answer",
  },
] as const;

export const Faq = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <Section
      id="faq"
      className="items-start! gap-10! py-24! sm:max-w-6xl! md:gap-12! md:py-32! lg:flex-row lg:items-start lg:gap-14"
    >
      <SectionHeader
        kicker={t("faq.label")}
        title={t("faq.title")}
        description={t("faq.description")}
        descriptionClassName="max-w-[44ch]"
        className="grow basis-0"
      >
        <div className="pt-2">
          <TurboLink
            href={pathsConfig.marketing.contact}
            className={buttonVariants({
              variant: "outline",
              className:
                "group border-border/70 hover:bg-muted/50 h-10 px-4 text-xs font-medium transition-colors sm:text-sm",
            })}
          >
            <span>{t("faq.cta")}</span>
            <Icons.ArrowRight className="ms-1.5 size-3.5 transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" />
          </TurboLink>
        </div>
      </SectionHeader>

      <Accordion multiple className="w-full grow basis-0 gap-2.5">
        {questions.map((question) => (
          <AccordionItem
            key={question.question}
            value={question.question}
            className="border-border/60 hover:bg-muted/30 rounded-xl border px-4 transition-colors sm:px-5"
          >
            <AccordionTrigger className="text-foreground py-4 text-start text-sm font-medium hover:no-underline sm:text-base">
              {t(question.question)}
            </AccordionTrigger>
            <AccordionContent className="text-muted-foreground pt-1 pb-4 text-xs leading-relaxed font-normal sm:text-sm">
              {t(question.answer)}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </Section>
  );
};
