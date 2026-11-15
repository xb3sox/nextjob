import { Badge } from "@workspace/ui-web/badge";

import { getTranslation } from "~/lib/i18n";
import { SectionHeader } from "~/modules/marketing/home/section-header";
import { Section } from "~/modules/marketing/layout/section";

const GUARANTEES = ["fabrication", "receipts", "gates", "rights"] as const;

export const Proof = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <Section
      id="proof"
      className="items-start! gap-10! py-24! sm:max-w-6xl! md:gap-12! md:py-32!"
    >
      <SectionHeader
        kicker={t("proof.label")}
        title={t("proof.title")}
        description={t("proof.description")}
      />

      <ul className="border-border/60 w-full max-w-4xl divide-y divide-dashed">
        {GUARANTEES.map((key) => (
          <li
            key={key}
            className="flex flex-col gap-3 py-6 md:flex-row md:items-baseline md:gap-10"
          >
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span
                aria-hidden
                className="bg-secondary dark:bg-primary mt-2 size-1.5 shrink-0 rounded-full"
              />
              <div className="min-w-0">
                <h3 className="text-foreground text-[15px] font-semibold">
                  {t(`proof.items.${key}.title`)}
                </h3>
                <p className="text-muted-foreground mt-1.5 text-sm leading-relaxed">
                  {t(`proof.items.${key}.mechanism`)}
                </p>
              </div>
            </div>

            <div className="shrink-0 ps-4.5 md:ps-0">
              <Badge variant="outline" className="max-w-full">
                <span className="opacity-80">{t("proof.inApp")}</span>
                <span className="truncate">
                  {t(`proof.items.${key}.where`)}
                </span>
              </Badge>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
};
