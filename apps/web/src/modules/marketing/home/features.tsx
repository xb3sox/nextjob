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
import { Button } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { CircularProgress } from "@workspace/ui-web/circular-progress";
import { Icons } from "@workspace/ui-web/icons";
import {
  Trace,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@workspace/ui-web/trace";

import { pathsConfig } from "~/config/paths";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";
import {
  Section,
  SectionBadge,
  SectionDescription,
  SectionHeader,
  SectionTitle,
} from "~/modules/marketing/layout/section";

interface FeaturesLocaleCopy {
  badge: string;
  title: string;
  description: string;
  fileName: string;
  fileSummary: string;
  jobTitle: string;
  jobMatchLabel: string;
  jobScoreAriaLabel: string;
  trace1: string;
  trace2: string;
  steps: {
    step1Title: string;
    step1Desc: string;
    step1Cta: string;
    step2Title: string;
    step2Desc: string;
    step2Cta: string;
    step3Title: string;
    step3Desc: string;
    step3Cta: string;
  };
}

const FEATURES_COPY: Record<"en" | "ar" | "es", FeaturesLocaleCopy> = {
  en: {
    badge: "How It Works",
    title: "From resume to submitted in three steps",
    description: "A straightforward workflow built on your real experience.",
    fileName: "Career_Ledger.pdf",
    fileSummary: "12 verified claims",
    jobTitle: "Senior Eng · Remote",
    jobMatchLabel: "Eligible ATS match",
    jobScoreAriaLabel: "Eligible ATS match 92%",
    trace1: "3 verified bullet diffs",
    trace2: "Approved & ready",
    steps: {
      step1Title: "Import Your Resume",
      step1Desc: "Upload or paste your resume once and confirm key experience.",
      step1Cta: "Set Up Profile",
      step2Title: "Pick a Matching Job",
      step2Desc: "Filter open roles matched to your skills, location, and pay.",
      step2Cta: "Explore Jobs",
      step3Title: "Tailor & Apply",
      step3Desc:
        "Review tailored resume bullets, approve, and submit in one step.",
      step3Cta: "View Applications",
    },
  },
  ar: {
    badge: "كيف يعمل",
    title: "من السيرة الذاتية إلى التقديم في ثلاث خطوات",
    description: "سير عمل واضح يعتمد على خبرتك الحقيقية دون تعقيد.",
    fileName: "سيرة_مهنية.pdf",
    fileSummary: "١٢ نقطة موثقة",
    jobTitle: "مهندس أول · عن بُعد",
    jobMatchLabel: "مؤهل للتقديم",
    jobScoreAriaLabel: "تطابق بنسبة 92%",
    trace1: "٣ تعديلات موثقة",
    trace2: "جاهز للاعتماد",
    steps: {
      step1Title: "استورد سيرتك الذاتية",
      step1Desc: "ارفع سيرتك الذاتية وثبت تفضيلات العمل مرة واحدة.",
      step1Cta: "إعداد الملف",
      step2Title: "اختر الوظيفة المناسبة",
      step2Desc: "تصفح الوظائف المطابقة لمهاراتك وموقعك وتفضيلاتك.",
      step2Cta: "استكشف الوظائف",
      step3Title: "خصص وقدّم بنقرة",
      step3Desc: "راجع نقاط سيرتك المخصصة واعتمد التقديم في خطوة واحدة.",
      step3Cta: "اعرض الطلبات",
    },
  },
  es: {
    badge: "Cómo funciona",
    title: "De tu currículum al envío en tres pasos",
    description: "Un flujo directo basado en tu experiencia real.",
    fileName: "Historial_Profesional.pdf",
    fileSummary: "12 logros verificados",
    jobTitle: "Ing. Sénior · Remoto",
    jobMatchLabel: "Ajuste ATS elegible",
    jobScoreAriaLabel: "Compatibilidad ATS 92%",
    trace1: "3 diferencias verificadas",
    trace2: "Aprobado y listo",
    steps: {
      step1Title: "Importa tu currículum",
      step1Desc:
        "Sube o pega tu currículum una vez y confirma tu experiencia clave.",
      step1Cta: "Configurar perfil",
      step2Title: "Elige una vacante compatible",
      step2Desc:
        "Filtra vacantes acordes a tus habilidades, ubicación y salario.",
      step2Cta: "Explorar empleos",
      step3Title: "Adapta y postula",
      step3Desc:
        "Revisa los puntos adaptados, aprueba y envía en un solo paso.",
      step3Cta: "Ver postulaciones",
    },
  },
};

export const Features = async () => {
  const { i18n } = await getTranslation({ ns: "marketing" });
  const localeKey =
    i18n.language === "ar" || i18n.language === "es" ? i18n.language : "en";
  const copy = FEATURES_COPY[localeKey];

  const steps = [
    {
      step: "01",
      title: copy.steps.step1Title,
      description: copy.steps.step1Desc,
      href: pathsConfig.dashboard.user.career,
      cta: copy.steps.step1Cta,
      icon: Icons.FileText,
      preview: "profile" as const,
    },
    {
      step: "02",
      title: copy.steps.step2Title,
      description: copy.steps.step2Desc,
      href: pathsConfig.dashboard.user.jobs,
      cta: copy.steps.step2Cta,
      icon: Icons.Search,
      preview: "job" as const,
    },
    {
      step: "03",
      title: copy.steps.step3Title,
      description: copy.steps.step3Desc,
      href: pathsConfig.dashboard.user.applications,
      cta: copy.steps.step3Cta,
      icon: Icons.Send,
      preview: "tailor" as const,
    },
  ] as const;

  return (
    <Section id="features" className="gap-8 sm:gap-12">
      <SectionHeader>
        <SectionBadge>{copy.badge}</SectionBadge>
        <SectionTitle>{copy.title}</SectionTitle>
        <SectionDescription>{copy.description}</SectionDescription>
      </SectionHeader>

      <div className="grid w-full grid-cols-1 gap-5 md:grid-cols-3">
        {steps.map((item, index) => {
          const Icon = item.icon;
          return (
            <BlurFade
              key={item.step}
              delay={index * 0.08}
              inView
              className="h-full"
            >
              <Card className="flex h-full flex-col justify-between">
                <CardHeader className="flex flex-col gap-3">
                  <div className="flex w-full items-center justify-between">
                    <Badge variant="outline" className="font-mono tabular-nums">
                      {item.step}
                    </Badge>
                    <Icon className="text-muted-foreground size-4" />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <CardTitle className="text-base">{item.title}</CardTitle>
                    <CardDescription>{item.description}</CardDescription>
                  </div>
                </CardHeader>

                <CardContent className="pt-0">
                  {item.preview === "profile" ? (
                    <Attachment size="sm" className="bg-muted/30 w-full">
                      <AttachmentMedia>
                        <Icons.FileText className="text-primary" />
                      </AttachmentMedia>
                      <AttachmentContent>
                        <AttachmentTitle>{copy.fileName}</AttachmentTitle>
                        <AttachmentDescription>
                          {copy.fileSummary}
                        </AttachmentDescription>
                      </AttachmentContent>
                    </Attachment>
                  ) : null}

                  {item.preview === "job" ? (
                    <div className="bg-muted/30 flex items-center justify-between gap-3 rounded-xl border px-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium">
                          {copy.jobTitle}
                        </p>
                        <p className="text-muted-foreground text-[11px]">
                          {copy.jobMatchLabel}
                        </p>
                      </div>
                      <CircularProgress
                        value={92}
                        size={36}
                        strokeWidth={3.5}
                        aria-label={copy.jobScoreAriaLabel}
                        progressClassName="text-success"
                      />
                    </div>
                  ) : null}

                  {item.preview === "tailor" ? (
                    <div className="bg-muted/30 rounded-xl border px-3 py-2.5">
                      <Trace className="gap-1.5">
                        <TraceLine className="text-xs">
                          <TraceIcon className="text-success">
                            <Icons.BadgeCheck />
                          </TraceIcon>
                          <TraceTitle>{copy.trace1}</TraceTitle>
                        </TraceLine>
                        <TraceLine className="text-xs">
                          <TraceIcon className="text-primary">
                            <Icons.Send />
                          </TraceIcon>
                          <TraceTitle>{copy.trace2}</TraceTitle>
                        </TraceLine>
                      </Trace>
                    </div>
                  ) : null}
                </CardContent>

                <CardFooter className="border-t pt-4">
                  <Button
                    variant="link"
                    size="sm"
                    className="h-auto p-0"
                    render={<TurboLink href={item.href} />}
                  >
                    <span>{item.cta}</span>
                    <Icons.ArrowRight
                      data-icon="inline-end"
                      className="rtl:rotate-180"
                    />
                  </Button>
                </CardFooter>
              </Card>
            </BlurFade>
          );
        })}
      </div>
    </Section>
  );
};
