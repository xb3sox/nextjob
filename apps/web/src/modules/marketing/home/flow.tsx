import { cn } from "@workspace/ui";
import { BlurFade } from "@workspace/ui-web/blur-fade";
import { Icons } from "@workspace/ui-web/icons";

import { getTranslation } from "~/lib/i18n";
import { FilmDialog } from "~/modules/marketing/home/film-dialog";
import {
  LedgerMini,
  ReceiptMini,
  TailorMini,
} from "~/modules/marketing/home/illustrations/minis";
import { SectionHeader } from "~/modules/marketing/home/section-header";
import { Section } from "~/modules/marketing/layout/section";

import type { ReactNode } from "react";

/**
 * How NextJob works, as four rows: what happens, beside a replica of the
 * screen where it happens. Rows alternate sides on wide screens.
 */
export const Flow = async () => {
  const { t, i18n } = await getTranslation({ ns: "marketing" });

  const steps: Array<{
    key: "record" | "tailor" | "approve" | "receipt";
    visual: ReactNode;
  }> = [
    {
      key: "record",
      visual: (
        <LedgerMini
          head={t("flow.visual.ledger.head")}
          count={t("flow.visual.ledger.count")}
          rows={[
            {
              claim: t("flow.visual.ledger.row1Claim"),
              source: t("flow.visual.ledger.row1Source"),
            },
            {
              claim: t("flow.visual.ledger.row2Claim"),
              source: t("flow.visual.ledger.row2Source"),
            },
            {
              claim: t("flow.visual.ledger.row3Claim"),
              source: t("flow.visual.ledger.row3Source"),
            },
          ]}
        />
      ),
    },
    {
      key: "tailor",
      visual: (
        <Panel>
          <p className="text-muted-foreground text-xs">
            {t("flow.visual.tailor.head")}
          </p>
          <TailorMini
            segments={[
              { text: t("flow.visual.tailor.seg1") },
              { text: t("flow.visual.tailor.term1"), term: true },
              { text: t("flow.visual.tailor.seg2") },
              { text: t("flow.visual.tailor.term2"), term: true },
              { text: t("flow.visual.tailor.seg3") },
            ]}
            stamp={t("flow.visual.tailor.stamp")}
          />
        </Panel>
      ),
    },
    {
      key: "approve",
      visual: (
        <Panel>
          <div aria-hidden className="flex flex-col gap-4">
            <p className="text-sm font-medium">{t("hero.demo.role")}</p>
            <ul className="divide-y border-y text-[13.5px]">
              {[
                t("hero.demo.approve.resume"),
                t("hero.demo.approve.answers"),
                t("hero.demo.approve.letter"),
              ].map((line) => (
                <li key={line} className="flex items-center gap-2.5 py-2.5">
                  <Icons.FileText className="text-muted-foreground size-3.5 shrink-0" />
                  {line}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="bg-warning/10 text-warning dark:bg-warning/20 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium">
                <Icons.Clock className="size-3" />
                {t("hero.demo.approve.status")}
              </span>
              <span className="bg-primary text-primary-foreground rounded-md px-3 py-1.5 text-xs font-medium">
                {t("hero.demo.approve.action")}
              </span>
            </div>
          </div>
        </Panel>
      ),
    },
    {
      key: "receipt",
      visual: (
        <Panel>
          <ReceiptMini
            lines={[
              {
                label: t("flow.visual.receipt.applicationLabel"),
                value: t("flow.visual.receipt.applicationValue"),
                strong: true,
              },
              {
                label: t("flow.visual.receipt.sentLabel"),
                value: t("flow.visual.receipt.sentValue"),
              },
              {
                label: t("flow.visual.receipt.payloadLabel"),
                value: t("hero.demo.receipt.digestValue"),
              },
            ]}
            verify={t("flow.visual.receipt.verify")}
          />
        </Panel>
      ),
    },
  ];

  return (
    <Section
      id="how-it-works"
      className="items-start! gap-14! border-t py-20! md:gap-20! md:py-28!"
    >
      {/* The header and the note share one wrapper, so the note's distance
          from the header is its own and does not depend on the section's gap. */}
      <div className="flex flex-col gap-4">
        <SectionHeader
          title={t("flow.title")}
          description={t("flow.description")}
        />
        {/* The screens below show a named role, company and digest. None of it
            is a real person or result, and the page says so. */}
        <p className="text-muted-foreground flex items-start gap-2 text-sm">
          <Icons.Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          {t("flow.sampleNote")}
        </p>
        <div className="mt-2">
          <FilmDialog
            locale={i18n.language}
            text={{
              trigger: t("flow.film.trigger"),
              title: t("flow.film.title"),
              description: t("flow.film.description"),
              transcriptTitle: t("flow.film.transcriptTitle"),
              unsupported: t("flow.film.unsupported"),
              transcript: [
                t("flow.film.beat1"),
                t("flow.film.beat2"),
                t("flow.film.beat3"),
                t("flow.film.beat4"),
                t("flow.film.beat5"),
                t("flow.film.beat6"),
              ],
            }}
          />
        </div>
      </div>

      <ol className="flex w-full flex-col gap-16 md:gap-24">
        {steps.map((step, index) => (
          <li
            key={step.key}
            className="grid grid-cols-1 items-center gap-8 lg:grid-cols-2 lg:gap-20"
          >
            <BlurFade inView className={cn(index % 2 === 1 && "lg:order-last")}>
              <p className="text-muted-foreground font-mono text-sm tabular-nums">
                {String(index + 1).padStart(2, "0")}
              </p>
              <h3 className="mt-3 text-2xl font-semibold tracking-tight text-balance md:text-[1.75rem]">
                {t(`flow.steps.${step.key}.title`)}
              </h3>
              <p className="text-muted-foreground mt-3 max-w-[48ch] leading-relaxed text-pretty">
                {t(`flow.steps.${step.key}.body`)}
              </p>
            </BlurFade>
            <BlurFade inView delay={0.08} className="w-full">
              {step.visual}
            </BlurFade>
          </li>
        ))}
      </ol>

      <p className="text-muted-foreground flex items-center gap-2.5 text-sm">
        <Icons.Globe2 className="size-4 shrink-0" aria-hidden />
        {t("flow.languages")}
      </p>
    </Section>
  );
};

const Panel = ({ children }: { children: ReactNode }) => (
  <div className="bg-card rounded-xl border p-5 shadow-xs sm:p-6">
    {children}
  </div>
);
