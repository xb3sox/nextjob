/* oxlint-disable i18next/no-literal-string */
import { cn } from "@workspace/ui";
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

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";
import { RadialGlow } from "~/modules/marketing/home/illustrations/backdrop";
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
        status === "current" && "border-brass dark:border-brass-bright",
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
      className="items-start! overflow-x-clip py-16! sm:max-w-6xl! sm:py-20! md:py-24!"
    >
      <div className="grid w-full grid-cols-1 items-center gap-14 md:grid-cols-[1.15fr_0.85fr] md:gap-12 lg:gap-16">
        {/* Editorial copy column */}
        <div className="flex flex-col items-start">
          <BlurFade delay={0.02}>
            <p className="text-brass-ink dark:text-brass-bright flex items-center gap-2.5 font-mono text-xs tracking-[0.02em]">
              <span aria-hidden className="h-px w-7 bg-current opacity-70" />
              {t("hero.kicker")}
            </p>
          </BlurFade>

          <BlurFade delay={0.08}>
            <h1 className="mt-5 text-[32px] leading-[1.12] font-semibold tracking-tighter text-pretty sm:text-5xl sm:leading-[1.08] md:text-[50px]">
              {t("hero.headline.lead")}{" "}
              <span className="text-brass-ink dark:text-brass-bright">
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
            <div className="text-muted-foreground mt-7 flex flex-wrap items-center gap-y-2 font-mono text-[11.5px]">
              <span className="pe-4">{t("hero.trust.receipts")}</span>
              <span className="border-s px-4">{t("hero.trust.gates")}</span>
              <span className="border-s px-4">{t("hero.trust.languages")}</span>
            </div>
          </BlurFade>
        </div>

        {/* Receipt artifact column */}
        <BlurFade delay={0.26} className="w-full">
          <div className="relative">
            <RadialGlow
              intensity={30}
              className="-inset-x-[12%] -inset-y-[18%]"
            />
            <Card className="shadow-foreground/10 relative w-full rounded-xl shadow-xs">
              {/* Wax-style seal, overlapping the top edge */}
              <div
                aria-hidden
                className="border-brass dark:border-brass-bright text-brass dark:text-brass-bright bg-card home-float absolute end-5 -top-4 z-10 grid size-11 rotate-[-8deg] place-items-center rounded-full border-[1.5px] text-[15px] font-bold"
              >
                N
              </div>

              <CardHeader className="border-border relative border-b border-dashed pb-3.5">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <CardTitle className="text-[17px] leading-snug">
                    {t("hero.receipt.title")}
                  </CardTitle>
                  <Badge variant="secondary">{t("hero.receipt.tag")}</Badge>
                </div>
                {/* Punched perforation circles along the dashed divider */}
                <span
                  aria-hidden
                  className="border-border bg-background absolute start-[-9px] top-full size-[18px] -translate-y-1/2 rounded-full border"
                />
                <span
                  aria-hidden
                  className="border-border bg-background absolute end-[-9px] top-full size-[18px] -translate-y-1/2 rounded-full border"
                />
              </CardHeader>

              <CardContent className="flex flex-col gap-4">
                {/* Sample diff */}
                <div className="border-border flex flex-col gap-0.5 border-s-2 ps-3.5">
                  <p className="text-destructive decoration-destructive/40 text-[12.5px] leading-[1.75] line-through">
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
                  className="text-muted-foreground text-2xs font-mono"
                >
                  {t("hero.receipt.digest")}
                </span>
              </CardFooter>
            </Card>
          </div>
        </BlurFade>
      </div>
    </Section>
  );
};
