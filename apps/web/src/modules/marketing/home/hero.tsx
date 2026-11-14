/* oxlint-disable i18next/no-literal-string */
import { Badge } from "@workspace/ui-web/badge";
import { BlurFade } from "@workspace/ui-web/blur-fade";
import { Button } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";

import { cn } from "@workspace/ui";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";
import { CtaButton } from "~/modules/marketing/layout/cta-button";
import { Section } from "~/modules/marketing/layout/section";

interface ReceiptTraceRowProps {
  status: "done" | "current" | "pending";
  label: string;
  statusText?: string;
}

const ReceiptTraceRow = ({
  status,
  label,
  statusText,
}: ReceiptTraceRowProps) => (
  <div className="flex items-center gap-2.5 text-[13px] leading-snug">
    <span
      className={cn(
        "grid size-4 shrink-0 place-items-center rounded-full border-[1.5px]",
        status === "done" &&
          "border-success bg-success text-success-foreground",
        status === "current" && "border-secondary dark:border-primary",
        status === "pending" && "border-border",
      )}
    >
      {status === "done" ? (
        <Icons.Check className="size-2.5" strokeWidth={3} />
      ) : null}
    </span>
    <span className="text-foreground">{label}</span>
    {statusText ? (
      <Badge variant="secondary" className="ms-auto">
        {statusText}
      </Badge>
    ) : null}
  </div>
);

export const Hero = async () => {
  const { t } = await getTranslation({ ns: ["common", "marketing"] });
  const session = await getSession();

  return (
    <Section
      id="hero"
      className="sm:max-w-6xl! items-start! py-16! sm:py-20! md:py-24!"
    >
      <div className="grid w-full grid-cols-1 items-center gap-14 md:grid-cols-[1.05fr_0.95fr] md:gap-12 lg:gap-16">
        {/* Editorial copy column */}
        <div className="flex flex-col items-start">
          <BlurFade delay={0.02}>
            <p className="text-secondary dark:text-primary flex items-center gap-2.5 font-mono text-xs tracking-[0.02em]">
              <span aria-hidden className="h-px w-7 bg-current opacity-70" />
              {t("hero.kicker")}
            </p>
          </BlurFade>

          <BlurFade delay={0.08}>
            <h1 className="font-display mt-5 text-4xl leading-[1.08] font-semibold tracking-[-0.015em] text-balance sm:text-5xl md:text-6xl">
              {t("hero.headline.lead")}{" "}
              <span className="text-secondary dark:text-primary">
                {t("hero.headline.accent")}
              </span>
            </h1>
          </BlurFade>

          <BlurFade delay={0.14}>
            <p className="text-muted-foreground mt-4 max-w-[44ch] text-base leading-[1.6] sm:text-[17px]">
              {t("product.description")}
            </p>
          </BlurFade>

          <BlurFade delay={0.2} className="w-full">
            <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3">
              <CtaButton
                initialSession={session}
                className="h-11 px-6 text-sm font-medium sm:h-12 sm:px-7 sm:text-[15px]"
              />
              <Button
                variant="outline"
                render={<TurboLink href={pathsConfig.marketing.pricing} />}
                className="h-11 px-6 text-sm font-medium sm:h-12 sm:px-7 sm:text-[15px]"
              >
                {t("cta.pricing")}
              </Button>
            </div>
            <p className="text-muted-foreground mt-6 text-sm">
              {t("hero.note")}
            </p>
          </BlurFade>
        </div>

        {/* Receipt artifact column */}
        <BlurFade delay={0.26} className="w-full">
          <Card className="relative w-full rounded-xl shadow-lg shadow-foreground/10 dark:shadow-black/40">
            {/* Wax-style seal, overlapping the top edge */}
            <div
              aria-hidden
              className="border-secondary dark:border-primary text-secondary dark:text-primary bg-card absolute -top-4 end-5 z-10 grid size-11 rotate-[-8deg] place-items-center rounded-full border-[1.5px] font-display text-[15px] font-semibold"
            >
              N
            </div>

            <CardHeader className="relative border-border border-b border-dashed pb-3.5">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <CardTitle className="font-display text-[17px] leading-snug">
                  {t("hero.receipt.title")}
                </CardTitle>
                <Badge variant="secondary">{t("hero.receipt.tag")}</Badge>
              </div>
              {/* Punched perforation circles along the dashed divider */}
              <span
                aria-hidden
                className="border-border bg-background absolute top-full left-[-9px] size-[18px] -translate-y-1/2 rounded-full border"
              />
              <span
                aria-hidden
                className="border-border bg-background absolute top-full right-[-9px] size-[18px] -translate-y-1/2 rounded-full border"
              />
            </CardHeader>

            <CardContent className="flex flex-col gap-4">
              {/* Sample diff */}
              <div className="border-border flex flex-col gap-0.5 border-s-2 ps-3.5">
                <p className="text-destructive/75 decoration-destructive/40 text-[12.5px] leading-[1.75] line-through">
                  {t("hero.receipt.removed")}
                </p>
                <p className="text-success text-[12.5px] leading-[1.75]">
                  {t("hero.receipt.added")}
                </p>
              </div>

              {/* Trace checklist */}
              <div className="grid gap-2.5">
                <ReceiptTraceRow
                  status="done"
                  label={t("hero.receipt.traceVerify")}
                  statusText={t("hero.receipt.statusDone")}
                />
                <ReceiptTraceRow
                  status="current"
                  label={t("hero.receipt.traceApprove")}
                />
                <ReceiptTraceRow
                  status="pending"
                  label={t("hero.receipt.traceSubmit")}
                />
                <ReceiptTraceRow
                  status="pending"
                  label={t("hero.receipt.traceReceipt")}
                />
              </div>
            </CardContent>

            <CardFooter className="justify-between">
              <span className="text-muted-foreground text-xs">
                {t("hero.receipt.payload")}
              </span>
              <span
                dir="ltr"
                className="text-muted-foreground font-mono text-[11px]"
              >
                {t("hero.receipt.digest")}
              </span>
            </CardFooter>
          </Card>
        </BlurFade>
      </div>
    </Section>
  );
};
