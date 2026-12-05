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

import { applicationAnalyticsQueryKey } from "./application-analytics-query";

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
  const { t, i18n } = useTranslation("dashboard");
  const analyticsQuery = useQuery({
    queryKey: applicationAnalyticsQueryKey,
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
  const numberFormat = new Intl.NumberFormat(i18n.resolvedLanguage, {
    maximumFractionDigits: 1,
  });
  const percentFormat = new Intl.NumberFormat(i18n.resolvedLanguage, {
    style: "percent",
  });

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
        <CardTitle as="h2" className="text-base">
          {t("nextjob.applications.analytics.analyticsTitle")}
        </CardTitle>
        {analytics ? (
          <CardDescription>
            {t("nextjob.applications.analytics.ofSubmitted", {
              submitted: numberFormat.format(analytics.totalSubmitted),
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
            {t("nextjob.applications.analytics.analyticsError")}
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

            {/* Stats as ledger rows, not boxes: no cards inside a card. */}
            <dl className="divide-border flex flex-col divide-y">
              {(
                [
                  ["acknowledgements", analytics.replyCounts.acknowledgement],
                  ["replies", analytics.replyCounts.substantive],
                  ["interviews", analytics.replyCounts.interview],
                  ["rejections", analytics.replyCounts.confirmedRejection],
                ] as const
              ).map(([label, count]) => (
                <div
                  key={label}
                  className="flex items-baseline justify-between gap-3 py-2"
                >
                  <dt className="text-muted-foreground text-xs">
                    {t(`nextjob.applications.analytics.${label}`)}
                  </dt>
                  <dd className="text-base font-semibold tabular-nums">
                    {numberFormat.format(count)}
                  </dd>
                </div>
              ))}
              <div className="flex items-baseline justify-between gap-3 py-2">
                <dt className="text-muted-foreground text-xs">
                  {t("nextjob.applications.analytics.avgResponse")}
                </dt>
                <dd className="text-base font-semibold tabular-nums">
                  {analytics.avgResponseDays === null
                    ? t("nextjob.applications.analytics.noResponses")
                    : t("nextjob.applications.analytics.days", {
                        days: numberFormat.format(analytics.avgResponseDays),
                      })}
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2">
                <dt className="text-muted-foreground text-xs">
                  {t("nextjob.applications.analytics.noReply", {
                    days: numberFormat.format(analytics.noReply.windowDays),
                  })}
                </dt>
                <dd className="space-y-1">
                  {analytics.noReply.ratePct !== null && (
                    <p className="text-base font-semibold tabular-nums">
                      {percentFormat.format(analytics.noReply.ratePct / 100)}
                    </p>
                  )}
                  <p className="text-muted-foreground text-xs">
                    {analytics.noReply.eligibleCount > 0
                      ? t("nextjob.applications.analytics.noReplyDenominator", {
                          count: analytics.noReply.eligibleCount,
                          unanswered: numberFormat.format(
                            analytics.noReply.count,
                          ),
                          eligible: numberFormat.format(
                            analytics.noReply.eligibleCount,
                          ),
                          days: numberFormat.format(
                            analytics.noReply.windowDays,
                          ),
                        })
                      : t("nextjob.applications.analytics.noReplyEmpty", {
                          days: numberFormat.format(
                            analytics.noReply.windowDays,
                          ),
                        })}
                  </p>
                  {analytics.noReply.pendingCount > 0 && (
                    <p className="text-muted-foreground text-xs">
                      {t("nextjob.applications.analytics.noReplyPending", {
                        count: analytics.noReply.pendingCount,
                        pending: numberFormat.format(
                          analytics.noReply.pendingCount,
                        ),
                        days: numberFormat.format(analytics.noReply.windowDays),
                      })}
                    </p>
                  )}
                  {analytics.noReply.missingDateCount > 0 && (
                    <p className="text-muted-foreground text-xs">
                      {t("nextjob.applications.analytics.noReplyUndated", {
                        count: analytics.noReply.missingDateCount,
                        undated: numberFormat.format(
                          analytics.noReply.missingDateCount,
                        ),
                      })}
                    </p>
                  )}
                </dd>
              </div>
            </dl>
          </>
        )}
      </CardContent>
    </Card>
  );
};
