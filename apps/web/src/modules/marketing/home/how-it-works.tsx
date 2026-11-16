import { cn } from "@workspace/ui";
import { BlurFade } from "@workspace/ui-web/blur-fade";

import { getTranslation } from "~/lib/i18n";

const STEPS = [
  {
    key: "import",
    title: "howItWorks.steps.import.title",
    description: "howItWorks.steps.import.description",
  },
  {
    key: "verify",
    title: "howItWorks.steps.verify.title",
    description: "howItWorks.steps.verify.description",
  },
  {
    key: "tailor",
    title: "howItWorks.steps.tailor.title",
    description: "howItWorks.steps.tailor.description",
  },
  {
    key: "approve",
    title: "howItWorks.steps.approve.title",
    description: "howItWorks.steps.approve.description",
  },
  {
    key: "submit",
    title: "howItWorks.steps.submit.title",
    description: "howItWorks.steps.submit.description",
  },
] as const;

/**
 * The pipeline runs as the page's single dark act: inverted tokens
 * (bg-foreground / text-background) flip with the theme, so it stays a deep
 * ink band in light mode and a quiet paper band in dark mode.
 */
export const HowItWorks = async () => {
  const { t } = await getTranslation({ ns: "marketing" });
  const lastIndex = STEPS.length - 1;

  return (
    <section id="how-it-works" className="bg-foreground text-background">
      <div className="mx-auto flex flex-col items-start gap-12 px-6 py-24 sm:container md:py-32">
        <BlurFade inView className="max-w-2xl">
          <p className="text-secondary dark:text-primary flex items-center gap-2.5 font-mono text-xs tracking-[0.02em]">
            <span aria-hidden className="h-px w-7 bg-current opacity-70" />
            {t("howItWorks.kicker")}
          </p>
          <h2 className="font-display mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            {t("howItWorks.title")}
          </h2>
          <p className="text-background/70 mt-3.5 max-w-[52ch]">
            {t("howItWorks.description")}
          </p>
        </BlurFade>

        <div className="grid w-full grid-cols-1 gap-9 sm:grid-cols-2 lg:grid-cols-5 lg:gap-0">
          {STEPS.map((step, index) => (
            <BlurFade
              key={step.key}
              inView
              delay={index * 0.06}
              className="relative lg:pe-5"
            >
              {index < lastIndex ? (
                <span
                  aria-hidden
                  className="border-background/25 absolute start-[58px] end-0 top-[21px] hidden border-t border-dashed lg:block"
                />
              ) : null}
              <span
                className={cn(
                  "font-display relative z-10 grid size-[42px] place-items-center rounded-full border-[1.5px] text-[15px] font-semibold",
                  index === lastIndex
                    ? "border-secondary dark:border-primary bg-secondary/20 text-secondary dark:border-primary dark:text-primary"
                    : "border-background/30 text-background/80",
                )}
              >
                {index + 1}
              </span>
              <h3 className="mt-4 text-sm font-semibold">{t(step.title)}</h3>
              <p className="text-background/70 mt-1.5 text-[13px] leading-relaxed lg:pe-2">
                {t(step.description)}
              </p>
            </BlurFade>
          ))}
        </div>
      </div>
    </section>
  );
};
