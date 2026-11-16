"use client";

import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, Cell, XAxis, YAxis } from "recharts";

import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@workspace/ui-web/chart";
import { Skeleton } from "@workspace/ui-web/skeleton";

import type { applicationAnalyticsResponseSchema } from "@workspace/api/schema";
import type { ChartConfig } from "@workspace/ui-web/chart";
import type * as z from "zod";

type ApplicationAnalytics = z.infer<typeof applicationAnalyticsResponseSchema>;

type FunnelStageId = ApplicationAnalytics["funnel"][number]["id"];

const STAGE_IDS: readonly FunnelStageId[] = [
  "captured",
  "prepared",
  "submitted",
  "interview",
  "offer",
];

// Recharts 3 reads the Bar tooltip color from the datum's fill, so every
// row carries one (chart-1..5 by funnel depth).
const config = {
  captured: { color: "var(--chart-1)" },
  prepared: { color: "var(--chart-2)" },
  submitted: { color: "var(--chart-3)" },
  interview: { color: "var(--chart-4)" },
  offer: { color: "var(--chart-5)" },
} satisfies ChartConfig;

const STAGE_LABEL_KEYS: Record<
  FunnelStageId,
  `nextjob.applications.analytics.stages.${FunnelStageId}`
> = {
  captured: "nextjob.applications.analytics.stages.captured",
  prepared: "nextjob.applications.analytics.stages.prepared",
  submitted: "nextjob.applications.analytics.stages.submitted",
  interview: "nextjob.applications.analytics.stages.interview",
  offer: "nextjob.applications.analytics.stages.offer",
};

export const PipelineAnalyticsCard = ({
  className,
}: {
  className?: string;
}) => {
  const { t } = useTranslation("dashboard");
  const analyticsQuery = useQuery({
    queryKey: ["nextjob", "applications", "analytics"],
    queryFn: async () => {
      const res = await fetch("/api/nextjob/applications/analytics", {
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error("analytics-fetch-failed");
      }
      return (await res.json()) as ApplicationAnalytics;
    },
    refetchOnMount: "always",
    retry: false,
  });

  const analytics = analyticsQuery.data;

  const funnelData = analytics
    ? STAGE_IDS.map((id) => ({
        id,
        label: t(STAGE_LABEL_KEYS[id]),
        count: analytics.funnel.find((stage) => stage.id === id)?.count ?? 0,
        fill: `var(--color-${id})`,
      }))
    : [];

  return (
    <Card
      role="group"
      className={cn("bg-background h-fit", className)}
      aria-label={t("nextjob.applications.analytics.analyticsAria")}
    >
      <CardHeader>
        <CardTitle className="text-base">
          {t("nextjob.applications.analytics.analyticsTitle")}
        </CardTitle>
        {analytics ? (
          <CardDescription>
            {t("nextjob.applications.analytics.ofSubmitted", {
              count: analytics.totalSubmitted,
            })}
          </CardDescription>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {analyticsQuery.isPending ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-32 w-full" />
            <div className="grid grid-cols-3 gap-3">
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </div>
          </div>
        ) : analyticsQuery.isError || !analytics ? (
          <p className="text-muted-foreground py-2 text-sm">
            {t("nextjob.applications.workspace.transitionFailed")}
          </p>
        ) : (
          <>
            {/* Recharts composes LTR; keep the plot fixed and let labels flip
                via dir="auto" so Arabic axis text reads correctly. */}
            <div dir="ltr">
              <ChartContainer
                config={config}
                className="aspect-auto h-36 w-full"
              >
                <BarChart
                  data={funnelData}
                  layout="vertical"
                  margin={{ left: 4, right: 16 }}
                >
                  <XAxis type="number" hide />
                  <YAxis
                    dataKey="label"
                    type="category"
                    tickLine={false}
                    axisLine={false}
                    width={92}
                    tick={{
                      fontSize: 12,
                      fill: "var(--color-muted-foreground)",
                    }}
                  />
                  <ChartTooltip
                    cursor={false}
                    content={<ChartTooltipContent hideLabel />}
                  />
                  <Bar dataKey="count" radius={5} barSize={14}>
                    {funnelData.map((entry) => (
                      <Cell key={entry.id} fill={`var(--color-${entry.id})`} />
                    ))}
                  </Bar>
                </BarChart>
              </ChartContainer>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="border-border rounded-lg border px-3 py-2.5">
                <p className="text-muted-foreground text-[11px] tracking-wide uppercase">
                  {t("nextjob.applications.analytics.avgResponse")}
                </p>
                <p className="mt-1 text-lg font-semibold tabular-nums">
                  {analytics.avgResponseDays === null
                    ? t("nextjob.applications.analytics.noResponses")
                    : t("nextjob.applications.analytics.days", {
                        count: Math.max(
                          1,
                          Math.round(analytics.avgResponseDays),
                        ),
                      })}
                </p>
              </div>
              <div className="border-border rounded-lg border px-3 py-2.5">
                <p className="text-muted-foreground text-[11px] tracking-wide uppercase">
                  {t("nextjob.applications.analytics.replies")}
                </p>
                <p className="mt-1 text-lg font-semibold tabular-nums">
                  {analytics.responseCount}
                </p>
              </div>
              <div className="border-border rounded-lg border px-3 py-2.5">
                <p className="text-muted-foreground text-[11px] tracking-wide uppercase">
                  {t("nextjob.applications.analytics.ghostRate")}
                </p>
                <p className="text-destructive mt-1 text-lg font-semibold tabular-nums">
                  {analytics.ghostRatePct}%
                  <span className="text-muted-foreground ms-1.5 text-xs font-normal">
                    {t("nextjob.applications.analytics.ghosted", {
                      count: analytics.ghostCount,
                    })}
                  </span>
                </p>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
};
