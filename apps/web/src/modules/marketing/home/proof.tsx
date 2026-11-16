import { BlurFade } from "@workspace/ui-web/blur-fade";

import { getTranslation } from "~/lib/i18n";
import { SectionHeader } from "~/modules/marketing/home/section-header";
import { Section } from "~/modules/marketing/layout/section";

const GUARANTEES = ["fabrication", "receipts", "gates", "rights"] as const;

const STATS = [
  {
    key: "pipeline",
    label: "proof.stats.pipeline.label",
    value: "proof.stats.pipeline.value",
    note: "proof.stats.pipeline.note",
  },
  {
    key: "receipt",
    label: "proof.stats.receipt.label",
    value: "proof.stats.receipt.value",
    note: "proof.stats.receipt.note",
  },
  {
    key: "languages",
    label: "proof.stats.languages.label",
    value: "proof.stats.languages.value",
    note: "proof.stats.languages.note",
  },
  {
    key: "platforms",
    label: "proof.stats.platforms.label",
    value: "proof.stats.platforms.value",
    note: "proof.stats.platforms.note",
  },
] as const;

export const Proof = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <Section
      id="proof"
      className="items-start! gap-10! border-b py-24! sm:max-w-6xl! md:gap-12! md:py-32!"
    >
      <SectionHeader
        kicker={t("proof.kicker")}
        title={t("proof.title")}
        description={t("proof.description")}
      />

      <BlurFade inView className="w-full">
        <div className="hidden md:grid md:grid-cols-[64px_240px_1fr_220px] md:gap-6">
          <span />
          <span className="text-muted-foreground pb-3 font-mono text-[10.5px] tracking-[0.12em] uppercase">
            {t("proof.colGuarantee")}
          </span>
          <span className="text-muted-foreground pb-3 font-mono text-[10.5px] tracking-[0.12em] uppercase">
            {t("proof.colMechanism")}
          </span>
          <span className="text-muted-foreground pb-3 font-mono text-[10.5px] tracking-[0.12em] uppercase">
            {t("proof.colWhere")}
          </span>
        </div>

        <ul className="border-t md:border-t-0">
          {GUARANTEES.map((key, index) => (
            <li
              key={key}
              className="grid grid-cols-1 items-baseline gap-2 border-b border-dashed py-6 md:grid-cols-[64px_240px_1fr_220px] md:gap-6"
            >
              <span className="text-brass dark:text-brass-bright hidden font-mono text-xs md:block">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3 className="text-[15px] font-semibold">
                {t(`proof.items.${key}.title`)}
              </h3>
              <p className="text-muted-foreground text-sm leading-relaxed">
                {t(`proof.items.${key}.mechanism`)}
              </p>
              <p className="text-muted-foreground font-mono text-[11.5px] leading-relaxed md:text-end">
                {t(`proof.items.${key}.where`)}
              </p>
            </li>
          ))}
        </ul>
      </BlurFade>

      <BlurFade inView delay={0.08} className="w-full">
        <div className="bg-card grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-dashed shadow-xs lg:grid-cols-4">
          {STATS.map((stat) => (
            <div
              key={stat.key}
              className="flex min-w-0 flex-col gap-1 px-6 py-5 lg:px-7 lg:py-6"
            >
              <span className="text-muted-foreground font-mono text-[10.5px] tracking-[0.1em] uppercase">
                {t(stat.label)}
              </span>
              <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="font-mono text-2xl leading-none font-semibold tracking-tight whitespace-nowrap tabular-nums sm:text-[28px]">
                  {t(stat.value)}
                </span>
                <span className="text-muted-foreground font-sans text-xs font-normal">
                  {t(stat.note)}
                </span>
              </span>
            </div>
          ))}
        </div>
      </BlurFade>
    </Section>
  );
};
