/* oxlint-disable i18next/no-literal-string */
import {
  Attachment,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from "@workspace/ui-web/attachment";
import { Badge } from "@workspace/ui-web/badge";
import { BlurFade } from "@workspace/ui-web/blur-fade";
import { BorderBeam } from "@workspace/ui-web/border-beam";
import { Button } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { CircularProgress } from "@workspace/ui-web/circular-progress";
import {
  CodeBlock,
  CodeBlockContent,
  CodeBlockHeader,
  CodeBlockLine,
  CodeBlockTitle,
} from "@workspace/ui-web/code-block";
import { Icons } from "@workspace/ui-web/icons";
import {
  Trace,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@workspace/ui-web/trace";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";
import { CtaButton } from "~/modules/marketing/layout/cta-button";
import { Section, SectionBadge } from "~/modules/marketing/layout/section";

interface HeroPreviewLocaleCopy {
  fileName: string;
  fileSummary: string;
  targetLabel: string;
  targetRole: string;
  gateBadge: string;
  fitAriaLabel: string;
  diffHeader: string;
  removedLine: string;
  addedLine: string;
  trace1: string;
  trace2: string;
  trace3: string;
}

const HERO_PREVIEW_COPY: Record<"en" | "ar" | "es", HeroPreviewLocaleCopy> = {
  en: {
    fileName: "Verified_Career_Profile.pdf",
    fileSummary: "18 verified claims · 0 unverified",
    targetLabel: "Target ATS Role",
    targetRole: "Staff Platform Engineer · Stripe",
    gateBadge: "Human Approval Gate",
    fitAriaLabel: "ATS job match score 94%",
    diffHeader: "Resume Bullet Diff · Verified Facts Only",
    removedLine:
      "Built distributed TypeScript services for internal product teams.",
    addedLine:
      "Architected TypeScript & PostgreSQL APIs serving 1.2M daily requests with 99.98% uptime.",
    trace1: "Every metric traced to claim ledger",
    trace2: "Zero invented titles, dates, or tools",
    trace3: "Ready for one-click approve & submit",
  },
  ar: {
    fileName: "السيرة_الموحدة.pdf",
    fileSummary: "١٨ نقطة خبرة موثقة",
    targetLabel: "الوظيفة المستهدفة",
    targetRole: "مهندس منصات أول · العمل عن بُعد",
    gateBadge: "بانتظار موافقتك",
    fitAriaLabel: "نسبة التطابق 94%",
    diffHeader: "معاينة الفرق المرئي للسيرة المخصصة",
    removedLine: "طوّرت خدمات TypeScript موزعة لفرق المنتجات الداخلية.",
    addedLine:
      "صممت واجهات TypeScript وPostgreSQL تخدم 1.2 مليون طلب يومياً بجاهزية 99.98%.",
    trace1: "تم ربط جميع الأرقام بملفك الموثق",
    trace2: "نسبة اختلاق ٠٪ وفق سياسة الصدق الصارمة",
    trace3: "جاهز للاعتماد والإرسال الفوري",
  },
  es: {
    fileName: "Perfil_Profesional_Verificado.pdf",
    fileSummary: "18 logros verificados · 0 sin verificar",
    targetLabel: "Puesto ATS objetivo",
    targetRole: "Ingeniero de Plataforma Staff · Stripe",
    gateBadge: "Puerta de aprobación humana",
    fitAriaLabel: "Compatibilidad ATS del 94%",
    diffHeader: "Diferencias del currículum · Solo hechos verificados",
    removedLine:
      "Desarrollé servicios distribuidos en TypeScript para equipos internos.",
    addedLine:
      "Arquitecté APIs en TypeScript y PostgreSQL con 1.2M de peticiones diarias y 99.98% de disponibilidad.",
    trace1: "Cada métrica vinculada a tu registro",
    trace2: "Cero cargos, fechas ni herramientas inventadas",
    trace3: "Listo para aprobar y enviar en un clic",
  },
};

export const Hero = async () => {
  const { t, i18n } = await getTranslation({ ns: ["common", "marketing"] });
  const session = await getSession();
  const localeKey =
    i18n.language === "ar" || i18n.language === "es" ? i18n.language : "en";
  const preview = HERO_PREVIEW_COPY[localeKey];

  return (
    <Section
      id="hero"
      className="gap-6 pt-6 pb-8 sm:gap-8 sm:pt-10 sm:pb-12 md:pt-14"
    >
      {/* Announcement Pill Badge */}
      <BlurFade delay={0.02}>
        <TurboLink
          href={pathsConfig.dashboard.user.index}
          className="inline-flex transition-transform hover:scale-[1.01]"
        >
          <SectionBadge className="border-border/60 bg-muted/40 hover:bg-muted/70 gap-2 px-3 py-1 text-xs backdrop-blur-sm">
            <span className="relative flex size-2 shrink-0">
              <span className="bg-primary absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 motion-reduce:animate-none" />
              <span className="bg-primary relative inline-flex size-2 rounded-full" />
            </span>
            <span className="text-foreground font-semibold tracking-tight">
              {t("hero.badge")}
            </span>
            <span
              data-orientation="vertical"
              role="none"
              className="bg-border/80 h-3.5 w-px shrink-0"
            />
            <span className="text-muted-foreground max-w-[260px] truncate font-normal sm:max-w-none">
              {t("announcement")}
            </span>
            <Icons.ChevronRight className="text-muted-foreground ms-1 size-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" />
          </SectionBadge>
        </TurboLink>
      </BlurFade>

      {/* Main Headline */}
      <BlurFade delay={0.08}>
        <h1 className="mt-2 max-w-4xl text-center text-4xl leading-[1.06] font-semibold tracking-[-0.035em] text-balance sm:text-6xl md:text-7xl lg:text-[5.25rem]">
          {t("product.title")}
        </h1>
      </BlurFade>

      {/* Product Subtitle */}
      <BlurFade delay={0.14}>
        <p className="text-muted-foreground mx-auto max-w-2xl text-center text-base leading-relaxed font-normal text-balance sm:text-lg md:text-xl">
          {t("product.description")}
        </p>
      </BlurFade>

      {/* Action Buttons */}
      <BlurFade delay={0.2}>
        <div className="mx-auto flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:gap-3">
          <CtaButton
            initialSession={session}
            className="h-11 px-6 text-sm font-medium shadow-sm transition-all hover:shadow-md sm:h-12 sm:px-8 sm:text-base"
          />

          <Button
            variant="outline"
            render={<TurboLink href={pathsConfig.dashboard.user.jobs} />}
            className="border-border/70 hover:bg-muted/50 h-11 px-6 text-sm font-medium transition-all sm:h-12 sm:px-8 sm:text-base"
          >
            {t("cta.buy.join.button")}
          </Button>
        </div>
      </BlurFade>

      {/* Live Tailoring Preview */}
      <BlurFade delay={0.26} className="mt-2 w-full max-w-4xl">
        <Card className="bg-card/95 relative overflow-hidden text-start shadow-lg backdrop-blur-sm">
          <BorderBeam size={180} duration={10} borderWidth={1.5} />
          <CardHeader className="flex flex-col justify-between gap-4 space-y-0 border-b pb-4 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-3">
              <Attachment size="sm" className="bg-muted/40">
                <AttachmentMedia>
                  <Icons.FileText className="text-primary" />
                </AttachmentMedia>
                <AttachmentContent>
                  <AttachmentTitle>{preview.fileName}</AttachmentTitle>
                  <AttachmentDescription>
                    {preview.fileSummary}
                  </AttachmentDescription>
                </AttachmentContent>
              </Attachment>
              <Icons.ArrowRight className="text-muted-foreground hidden size-4 sm:block rtl:rotate-180" />
              <div className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-xs">
                  {preview.targetLabel}
                </span>
                <CardTitle className="text-sm font-semibold">
                  {preview.targetRole}
                </CardTitle>
              </div>
            </div>

            <div className="flex items-center gap-3 self-end sm:self-center">
              <Badge variant="outline" className="font-mono text-xs">
                {preview.gateBadge}
              </Badge>
              <CircularProgress
                value={94}
                size={44}
                strokeWidth={4}
                aria-label={preview.fitAriaLabel}
                progressClassName="text-success"
              />
            </div>
          </CardHeader>

          <CardContent className="grid gap-5 pt-5 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <CodeBlock size="sm" className="bg-muted/25">
                <CodeBlockHeader className="border-b pb-2.5">
                  <CodeBlockTitle>{preview.diffHeader}</CodeBlockTitle>
                </CodeBlockHeader>
                <CodeBlockContent wrap dir="auto" className="py-2.5 text-xs">
                  <CodeBlockLine variant="removed">
                    {preview.removedLine}
                  </CodeBlockLine>
                  <CodeBlockLine variant="added">
                    {preview.addedLine}
                  </CodeBlockLine>
                </CodeBlockContent>
              </CodeBlock>
            </div>

            <div className="flex flex-col justify-center lg:col-span-5">
              <Trace className="gap-2.5">
                <TraceLine>
                  <TraceIcon className="text-success">
                    <Icons.BadgeCheck />
                  </TraceIcon>
                  <TraceTitle className="text-foreground font-medium">
                    {preview.trace1}
                  </TraceTitle>
                </TraceLine>
                <TraceLine>
                  <TraceIcon className="text-success">
                    <Icons.ShieldCheck />
                  </TraceIcon>
                  <TraceTitle>{preview.trace2}</TraceTitle>
                </TraceLine>
                <TraceLine>
                  <TraceIcon className="text-primary">
                    <Icons.Send />
                  </TraceIcon>
                  <TraceTitle>{preview.trace3}</TraceTitle>
                </TraceLine>
              </Trace>
            </div>
          </CardContent>
        </Card>
      </BlurFade>
    </Section>
  );
};
