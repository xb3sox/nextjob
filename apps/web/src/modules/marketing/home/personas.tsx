import { BlurFade } from "@workspace/ui-web/blur-fade";

import { getTranslation } from "~/lib/i18n";
import { SectionHeader } from "~/modules/marketing/home/section-header";
import { Section } from "~/modules/marketing/layout/section";

const PERSONAS = [
  {
    key: "engineer",
    tag: "personas.items.engineer.tag",
    statement: "personas.items.engineer.statement",
    chipA: "personas.items.engineer.chipA",
    chipB: "personas.items.engineer.chipB",
  },
  {
    key: "switcher",
    tag: "personas.items.switcher.tag",
    statement: "personas.items.switcher.statement",
    chipA: "personas.items.switcher.chipA",
    chipB: "personas.items.switcher.chipB",
  },
  {
    key: "arabic",
    tag: "personas.items.arabic.tag",
    statement: "personas.items.arabic.statement",
    chipA: "personas.items.arabic.chipA",
    chipB: "personas.items.arabic.chipB",
  },
] as const;

export const Personas = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <Section
      id="personas"
      className="items-start! gap-10! border-b py-24! sm:max-w-6xl! md:gap-12! md:py-32!"
    >
      <SectionHeader
        kicker={t("personas.kicker")}
        title={t("personas.title")}
        description={t("personas.description")}
      />

      <div className="grid w-full grid-cols-1 gap-10 md:grid-cols-3 md:gap-0">
        {PERSONAS.map((persona, index) => (
          <BlurFade
            key={persona.key}
            inView
            delay={index * 0.06}
            className="md:border-s md:px-8 md:first:border-s-0 md:first:ps-0 md:last:pe-0"
          >
            <p className="text-brass dark:text-brass-bright font-mono text-[10.5px] tracking-[0.12em] uppercase">
              {t(persona.tag)}
            </p>
            <p
              className="mt-4 text-[19px] leading-snug font-semibold tracking-tight text-balance"
              dir={persona.key === "arabic" ? "rtl" : undefined}
            >
              {t(persona.statement)}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {[persona.chipA, persona.chipB].map((chip) => (
                <span
                  key={chip}
                  className="text-muted-foreground bg-background rounded-full border px-2.5 py-1 font-mono text-[10.5px]"
                >
                  {t(chip)}
                </span>
              ))}
            </div>
          </BlurFade>
        ))}
      </div>
    </Section>
  );
};
