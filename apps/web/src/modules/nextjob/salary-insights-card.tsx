"use client";

import { useQuery } from "@tanstack/react-query";

import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";
import { Skeleton } from "@workspace/ui-web/skeleton";

import type { salaryCompAnalysisSchema } from "@workspace/api/schema";
import type * as z from "zod";

type SalaryCompAnalysis = z.infer<typeof salaryCompAnalysisSchema>;

const formatBand = (
  value: number,
  currency: string | null,
  locale: string,
): string => {
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currency ?? "USD",
      maximumFractionDigits: 0,
      notation: "compact",
    }).format(value);
  } catch {
    const thousands = Math.round(value / 1000);
    return thousands >= 1
      ? `${currency ?? "USD"} ${thousands}k`
      : `${currency ?? "USD"} ${value}`;
  }
};

export const SalaryInsightsCard = ({ className }: { className?: string }) => {
  const { t, i18n } = useTranslation("dashboard");
  const analysisQuery = useQuery({
    queryKey: ["nextjob", "jobs", "comp-analysis"],
    queryFn: async () => {
      const res = await fetch("/api/nextjob/jobs/comp-analysis", {
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error("comp-analysis-fetch-failed");
      }
      return (await res.json()) as SalaryCompAnalysis;
    },
    refetchOnMount: "always",
    retry: false,
  });

  const analysis = analysisQuery.data;

  // Supplementary insight: stay hidden on failure (no error shell) and on
  // thin data — two postings is the honest minimum for a "range"; one
  // posting is just that posting's own numbers.
  if (analysisQuery.isError) {
    return null;
  }
  if (
    !analysisQuery.isPending &&
    (!analysis || analysis.postingsAnalyzed < 2)
  ) {
    return null;
  }

  const preferenceLabel =
    analysis && analysis.preferenceVsMarket !== "unknown"
      ? t(
          `nextjob.findJobs.salaryInsights.preference.${analysis.preferenceVsMarket}` as const,
        )
      : null;

  return (
    <Card
      role="group"
      className={cn("bg-background h-fit", className)}
      aria-label={t("nextjob.findJobs.salaryInsights.title")}
    >
      <CardHeader className="flex flex-row items-center gap-2 pb-2">
        <Icons.HandCoins className="text-primary size-4" />
        <div className="min-w-0 flex-1">
          <CardTitle as="h2" className="text-sm">
            {t("nextjob.findJobs.salaryInsights.title")}
          </CardTitle>
          {analysis ? (
            <CardDescription>
              {t("nextjob.findJobs.salaryInsights.basis", {
                count: analysis.postingsAnalyzed,
                skipped: analysis.postingsSkippedNoSalary,
              })}
            </CardDescription>
          ) : null}
        </div>
        {preferenceLabel ? (
          <span
            className={cn(
              "text-xs font-medium",
              analysis?.preferenceVsMarket === "below" && "text-success",
              analysis?.preferenceVsMarket === "above" && "text-destructive",
              analysis?.preferenceVsMarket === "within" && "text-primary",
            )}
          >
            {preferenceLabel}
          </span>
        ) : null}
      </CardHeader>
      <CardContent>
        {analysisQuery.isPending ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : analysis ? (
          <div className="flex flex-col gap-4">
            {analysis.overall ? (
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ["min", analysis.overall.min],
                    ["median", analysis.overall.median],
                    ["max", analysis.overall.max],
                  ] as const
                ).map(([key, value]) => (
                  <div
                    key={key}
                    className="border-border rounded-lg border px-3 py-2"
                  >
                    <p className="text-muted-foreground text-2xs tracking-wide uppercase">
                      {t(`nextjob.findJobs.salaryInsights.${key}` as const)}
                    </p>
                    <p className="mt-0.5 text-sm font-semibold tabular-nums">
                      {formatBand(value, analysis.currency, i18n.language)}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}

            {analysis.byRole.length > 0 ? (
              <div className="flex flex-col gap-1">
                {analysis.byRole.map((role) => (
                  <div
                    key={role.roleTitle}
                    className="border-border flex items-baseline justify-between gap-3 border-b border-dashed py-1 text-xs last:border-b-0"
                  >
                    <span className="text-foreground min-w-0 truncate font-medium">
                      {role.roleTitle}
                      <span className="text-muted-foreground ms-1.5 tabular-nums">
                        ({role.count})
                      </span>
                    </span>
                    <span className="text-muted-foreground shrink-0 tabular-nums">
                      {formatBand(role.min, analysis.currency, i18n.language)}
                      {" – "}
                      {formatBand(role.max, analysis.currency, i18n.language)}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}

            {analysis.leveragePoints.length > 0 ? (
              <div>
                <p className="text-foreground text-xs font-semibold">
                  {t("nextjob.findJobs.salaryInsights.leverageTitle")}
                </p>
                <ul className="mt-1 flex flex-col gap-0.5">
                  {analysis.leveragePoints.map((point) => (
                    <li
                      key={point}
                      className="text-muted-foreground flex items-start gap-1.5 text-xs"
                    >
                      <Icons.Check className="text-success mt-0.5 size-3 shrink-0" />
                      <span className="min-w-0">{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
};
