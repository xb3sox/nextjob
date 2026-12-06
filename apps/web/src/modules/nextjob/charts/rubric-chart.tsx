"use client";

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

import type { ChartConfig } from "@workspace/ui-web/chart";

// Vendored from the shadcn charts pattern (MIT), restyled to house tokens —
// adapted from the orphaned organization demo charts (DECISIONS.md D-05).
// D-05 rejected a 3-axis radar for rubric dimensions (triangle reads as
// distorted area); bars keep each score honest on a shared 0-100 scale.

export interface RubricScores {
  readonly starCompleteness: number;
  readonly specificity: number;
  readonly structure: number;
}

const config = {
  score: { color: "var(--chart-1)" },
} satisfies ChartConfig;

export const RubricChart = ({
  scores,
  className,
}: {
  scores: RubricScores;
  className?: string;
}) => {
  const { t } = useTranslation("dashboard");

  const data = [
    {
      axis: t("nextjob.interview.charts.axisStar"),
      score: scores.starCompleteness,
      fill: "var(--color-score)",
    },
    {
      axis: t("nextjob.interview.charts.axisSpecificity"),
      score: scores.specificity,
      fill: "var(--color-score)",
    },
    {
      axis: t("nextjob.interview.charts.axisStructure"),
      score: scores.structure,
      fill: "var(--color-score)",
    },
  ];

  return (
    <Card
      role="group"
      className={cn("bg-background h-fit", className)}
      aria-label={t("nextjob.interview.charts.rubricAria")}
    >
      <CardHeader>
        <CardTitle className="text-base">
          {t("nextjob.interview.charts.rubricTitle")}
        </CardTitle>
        <CardDescription>
          {t("nextjob.interview.charts.rubricDescription")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {/* Recharts composes LTR; keep the plot fixed and let labels flip via
            the tick text so Arabic axis text reads correctly. */}
        <div dir="ltr">
          <ChartContainer config={config} className="aspect-auto h-44 w-full">
            <BarChart
              data={data}
              layout="vertical"
              margin={{ left: 4, right: 16 }}
            >
              <XAxis type="number" domain={[0, 100]} hide />
              <YAxis
                dataKey="axis"
                type="category"
                tickLine={false}
                axisLine={false}
                width={104}
                tick={{ fontSize: 12, fill: "var(--color-muted-foreground)" }}
              />
              <ChartTooltip
                cursor={false}
                content={<ChartTooltipContent hideLabel />}
              />
              <Bar dataKey="score" radius={5} barSize={18}>
                {data.map((entry) => (
                  <Cell key={entry.axis} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ChartContainer>
        </div>
      </CardContent>
    </Card>
  );
};
