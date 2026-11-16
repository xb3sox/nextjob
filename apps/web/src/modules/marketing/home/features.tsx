import { BlurFade } from "@workspace/ui-web/blur-fade";
import { Icons } from "@workspace/ui-web/icons";

import { getTranslation } from "~/lib/i18n";
import {
  FigLabel,
  FitMini,
  GatesMini,
  LanguagesMini,
  LedgerMini,
  ReceiptMini,
  TailorMini,
} from "~/modules/marketing/home/illustrations/minis";
import { SectionHeader } from "~/modules/marketing/home/section-header";
import { Section } from "~/modules/marketing/layout/section";

const CHECKLIST = [
  {
    key: "trace",
    title: "features.flagship.checklist.trace.title",
    detail: "features.flagship.checklist.trace.detail",
  },
  {
    key: "confidence",
    title: "features.flagship.checklist.confidence.title",
    detail: "features.flagship.checklist.confidence.detail",
  },
  {
    key: "conversation",
    title: "features.flagship.checklist.conversation.title",
    detail: "features.flagship.checklist.conversation.detail",
  },
] as const;

// Catalogue numbers shared by every illustration on the page.
const FIGS = {
  flagship: "Fig. 01",
  receipts: "Fig. 02",
  tailoring: "Fig. 03",
  fit: "Fig. 04",
  gates: "Fig. 05",
  languages: "Fig. 06",
} as const;

const LANGS = [
  { label: "EN" },
  { label: "عربي", active: true },
  { label: "ES" },
] as const;

export const Features = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <>
      <Section
        id="flagship"
        className="items-start! border-b py-24! sm:max-w-6xl! md:py-32!"
      >
        <div className="grid w-full grid-cols-1 items-center gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
          <BlurFade inView>
            <div>
              <FigLabel>{t("features.flagship.kicker")}</FigLabel>
              <h2 className="mt-3.5 text-4xl leading-none font-semibold tracking-tighter text-balance md:text-5xl">
                {t("features.flagship.title")}
              </h2>
              <p className="text-muted-foreground mt-3.5 max-w-[52ch]">
                {t("features.items.ledger.description")}
              </p>
              <ul className="mt-7 border-t">
                {CHECKLIST.map((item) => (
                  <li
                    key={item.key}
                    className="flex items-start gap-3 border-b border-dashed py-3.5 text-sm"
                  >
                    <span aria-hidden className="text-success mt-0.5 shrink-0">
                      <Icons.Check className="size-3.5" strokeWidth={3} />
                    </span>
                    <span>
                      <b className="font-semibold">{t(item.title)}</b>{" "}
                      <span className="text-muted-foreground">
                        {t(item.detail)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </BlurFade>

          <BlurFade inView delay={0.08}>
            <div>
              <FigLabel>{FIGS.flagship}</FigLabel>
              <div className="mt-3">
                <LedgerMini
                  head={t("features.items.ledger.mini.head")}
                  count={t("features.items.ledger.mini.count")}
                  rows={[
                    {
                      claim: t("features.items.ledger.mini.row1Claim"),
                      source: t("features.items.ledger.mini.row1Source"),
                      delta: t("features.items.ledger.mini.row1Delta"),
                    },
                    {
                      claim: t("features.items.ledger.mini.row2Claim"),
                      source: t("features.items.ledger.mini.row2Source"),
                    },
                    {
                      claim: t("features.items.ledger.mini.row3Claim"),
                      source: t("features.items.ledger.mini.row3Source"),
                    },
                  ]}
                />
              </div>
            </div>
          </BlurFade>
        </div>
      </Section>

      <Section
        id="features"
        className="items-start! gap-10! py-24! sm:max-w-6xl! md:gap-12! md:py-32!"
      >
        <SectionHeader
          kicker={t("features.label")}
          title={t("features.title")}
          description={t("features.description")}
        />

        <div className="bg-border grid w-full grid-cols-1 gap-px overflow-hidden rounded-2xl border shadow-xs md:grid-cols-2 lg:grid-cols-3">
          {/* Receipts: the wide cell, mockup beside the copy on large screens */}
          <BlurFade
            inView
            className="bg-card p-7 md:col-span-2 lg:col-span-2 lg:row-span-2 lg:grid lg:grid-cols-2 lg:content-center lg:gap-7 lg:p-8"
          >
            <div>
              <FigLabel>{FIGS.receipts}</FigLabel>
              <h3 className="mt-3 text-lg font-semibold tracking-tight">
                {t("features.items.receipts.title")}
              </h3>
              <p className="text-muted-foreground mt-2 max-w-[46ch] text-[13.5px] leading-relaxed">
                {t("features.items.receipts.description")}
              </p>
            </div>
            <div className="mt-6 lg:mt-0">
              <ReceiptMini
                lines={[
                  {
                    label: t("features.items.receipts.mini.applicationLabel"),
                    value: t("features.items.receipts.mini.applicationValue"),
                    strong: true,
                  },
                  {
                    label: t("features.items.receipts.mini.sentLabel"),
                    value: t("features.items.receipts.mini.sentValue"),
                    strong: true,
                  },
                  {
                    label: t("features.items.receipts.mini.payloadLabel"),
                    value: t("hero.receipt.digest"),
                  },
                  {
                    label: t("features.items.receipts.mini.statusLabel"),
                    value: t("features.items.receipts.mini.statusValue"),
                    strong: true,
                  },
                ]}
                verify={t("features.items.receipts.mini.verify")}
              />
            </div>
          </BlurFade>

          {/* Tailoring: sentence with verified terms + stamp */}
          <BlurFade inView delay={0.06} className="bg-card p-7 lg:p-8">
            <FigLabel>{FIGS.tailoring}</FigLabel>
            <h3 className="mt-3 text-lg font-semibold tracking-tight">
              {t("features.items.tailoring.title")}
            </h3>
            <p className="text-muted-foreground mt-2 text-[13.5px] leading-relaxed">
              {t("features.items.tailoring.description")}
            </p>
            <TailorMini
              segments={[
                { text: t("features.items.tailoring.mini.seg1") },
                { text: t("features.items.tailoring.mini.term1"), term: true },
                { text: t("features.items.tailoring.mini.seg2") },
                { text: t("features.items.tailoring.mini.term2"), term: true },
                { text: t("features.items.tailoring.mini.seg3") },
              ]}
              stamp={t("features.items.tailoring.mini.stamp")}
            />
          </BlurFade>

          {/* Fit: dial + reason codes */}
          <BlurFade inView delay={0.12} className="bg-card p-7 lg:p-8">
            <FigLabel>{FIGS.fit}</FigLabel>
            <h3 className="mt-3 text-lg font-semibold tracking-tight">
              {t("features.items.fit.title")}
            </h3>
            <p className="text-muted-foreground mt-2 text-[13.5px] leading-relaxed">
              {t("features.items.fit.description")}
            </p>
            <FitMini
              score={78}
              chips={[
                { text: t("features.items.fit.mini.chip1"), tone: "plus" },
                { text: t("features.items.fit.mini.chip2"), tone: "plus" },
                { text: t("features.items.fit.mini.chip3"), tone: "minus" },
              ]}
            />
          </BlurFade>

          {/* Gates: glyph flow only */}
          <BlurFade inView delay={0.18} className="bg-card p-7 lg:p-8">
            <FigLabel>{FIGS.gates}</FigLabel>
            <h3 className="mt-3 text-lg font-semibold tracking-tight">
              {t("features.items.gates.title")}
            </h3>
            <p className="text-muted-foreground mt-2 text-[13.5px] leading-relaxed">
              {t("features.items.gates.description")}
            </p>
            <GatesMini />
          </BlurFade>

          {/* Languages: wide bottom cell */}
          <BlurFade
            inView
            delay={0.24}
            className="bg-card p-7 lg:col-span-2 lg:p-8"
          >
            <FigLabel>{FIGS.languages}</FigLabel>
            <h3 className="mt-3 text-lg font-semibold tracking-tight">
              {t("features.items.languages.title")}
            </h3>
            <p className="text-muted-foreground mt-2 max-w-[52ch] text-[13.5px] leading-relaxed">
              {t("features.items.languages.description")}
            </p>
            <LanguagesMini
              langs={LANGS}
              note={t("features.items.languages.mini.note")}
            />
          </BlurFade>
        </div>
      </Section>
    </>
  );
};
