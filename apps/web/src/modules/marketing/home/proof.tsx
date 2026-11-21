import { BlurFade } from "@workspace/ui-web/blur-fade";
import { Icons } from "@workspace/ui-web/icons";

import { getTranslation } from "~/lib/i18n";
import { SectionHeader } from "~/modules/marketing/home/section-header";
import { Section } from "~/modules/marketing/layout/section";

const GUARANTEES = ["fabrication", "receipts", "gates", "rights"] as const;

/**
 * Each guarantee names the mechanism behind it and the screen where a
 * candidate can check it, instead of a row of marketing numbers.
 */
export const Proof = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <Section
      id="guarantees"
      className="items-start! gap-12! border-t py-20! md:gap-16! md:py-28!"
    >
      <SectionHeader
        title={t("proof.title")}
        description={t("proof.description")}
      />

      <ul className="grid w-full grid-cols-1 gap-x-16 gap-y-12 md:grid-cols-2">
        {GUARANTEES.map((key, index) => (
          <BlurFade
            key={key}
            inView
            delay={(index % 2) * 0.06}
            className="flex gap-4"
          >
            <li className="contents">
              <span className="bg-success/10 text-success dark:bg-success/20 mt-0.5 grid size-7 shrink-0 place-items-center rounded-full">
                <Icons.Check className="size-3.5" strokeWidth={3} aria-hidden />
              </span>
              <div>
                <h3 className="text-lg font-semibold tracking-tight">
                  {t(`proof.items.${key}.title`)}
                </h3>
                <p className="text-muted-foreground mt-2 leading-relaxed text-pretty">
                  {t(`proof.items.${key}.mechanism`)}
                </p>
                <p className="mt-3 text-sm">
                  <span className="text-muted-foreground">
                    {t("proof.colWhere")}:
                  </span>{" "}
                  {t(`proof.items.${key}.where`)}
                </p>
              </div>
            </li>
          </BlurFade>
        ))}
      </ul>
    </Section>
  );
};
