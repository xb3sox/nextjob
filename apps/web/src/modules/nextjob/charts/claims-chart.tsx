"use client";

import { Cell, Pie, PieChart, RadialBar, RadialBarChart } from "recharts";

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

import type { ChartConfig } from "@workspace/ui-web/chart";

// Vendored from the shadcn charts pattern (MIT), restyled to house tokens —
// adapted from the orphaned organization demo charts (DECISIONS.md D-05).

export type ClaimVerificationStatus =
  | "verified"
  | "pending_review"
  | "unverified"
  | "disputed"
  | "rejected"
  | "archived";

const STATUS_ORDER: readonly ClaimVerificationStatus[] = [
  "verified",
  "pending_review",
  "unverified",
  "disputed",
  "rejected",
  "archived",
];

const STATUS_COLORS: Record<ClaimVerificationStatus, string> = {
  verified: "var(--chart-1)",
  pending_review: "var(--chart-2)",
  unverified: "var(--chart-3)",
  disputed: "var(--chart-4)",
  rejected: "var(--chart-5)",
  archived: "var(--color-muted-foreground)",
};

const completenessConfig = {
  completeness: { color: "var(--chart-1)" },
} satisfies ChartConfig;

export const ClaimsChart = ({
  counts,
  completeness,
  className,
}: {
  counts: Readonly<Record<ClaimVerificationStatus, number>>;
  completeness: number;
  className?: string;
}) => {
  const { t } = useTranslation("dashboard");

  // Tooltip labels resolve through config keys; without them the raw enum
  // (pending_review…) surfaces to the user on hover.
  const donutConfig = Object.fromEntries(
    STATUS_ORDER.map(
      (status) =>
        [
          status,
          { label: t(`nextjob.career.claims.statuses.${status}`) },
        ] as const,
    ),
  ) satisfies ChartConfig;

  const donutData = STATUS_ORDER.map((status) => ({
    status,
    count: counts[status] ?? 0,
    fill: STATUS_COLORS[status],
  })).filter((entry) => entry.count > 0);

  const radialData = [
    {
      name: "completeness",
      value: completeness,
      fill: "var(--color-completeness)",
    },
  ];

  return (
    <Card
      role="group"
      className={cn("bg-background h-fit", className)}
      aria-label={t("nextjob.career.charts.claimsAria")}
    >
      <CardHeader>
        <CardTitle className="text-base">
          {t("nextjob.career.charts.claimsTitle")}
        </CardTitle>
        <CardDescription>
          {t("nextjob.career.charts.claimsDescription")}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-2 items-center gap-2">
        {donutData.length === 0 ? (
          <p className="text-muted-foreground col-span-2 py-6 text-center text-sm">
            {t("nextjob.career.charts.claimsEmpty")}
          </p>
        ) : (
          <>
            <div dir="ltr">
              <ChartContainer
                config={donutConfig}
                className="mx-auto aspect-square max-w-[160px]"
              >
                <PieChart>
                  <ChartTooltip
                    cursor={false}
                    content={<ChartTooltipContent hideLabel />}
                  />
                  <Pie
                    data={donutData}
                    dataKey="count"
                    nameKey="status"
                    innerRadius={42}
                    outerRadius={68}
                    strokeWidth={2}
                    stroke="var(--color-card)"
                  >
                    {donutData.map((entry) => (
                      <Cell key={entry.status} fill={entry.fill} />
                    ))}
                  </Pie>
                </PieChart>
              </ChartContainer>
            </div>
            <ul className="text-muted-foreground flex flex-col gap-1 text-xs">
              {donutData.map((entry) => (
                <li key={entry.status} className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ background: entry.fill }}
                  />
                  <span className="truncate">
                    {t(`nextjob.career.claims.statuses.${entry.status}`)}
                  </span>
                  <span className="ms-auto tabular-nums">{entry.count}</span>
                </li>
              ))}
            </ul>
          </>
        )}

        <div dir="ltr" className="col-span-2">
          <ChartContainer
            config={completenessConfig}
            className="mx-auto aspect-auto h-[88px] w-full max-w-[260px]"
          >
            <RadialBarChart
              data={radialData}
              innerRadius={34}
              outerRadius={58}
              startAngle={180}
              endAngle={0}
            >
              <RadialBar
                dataKey="value"
                cornerRadius={8}
                background={{ fill: "var(--color-border)" }}
              />
            </RadialBarChart>
          </ChartContainer>
          <p className="text-muted-foreground mt-1 text-center text-xs">
            {t("nextjob.career.charts.completeness", {
              value: completeness,
            })}
          </p>
        </div>
      </CardContent>
    </Card>
  );
};
