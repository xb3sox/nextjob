"use client";

import { Bar, BarChart, Cell, XAxis, YAxis } from "recharts";

import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import {
  Card,
  CardContent,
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

export interface PipelineDatum {
  readonly id: "review" | "active" | "closed";
  readonly label: string;
  readonly count: number;
  /** Per-row color; recharts 3 reads the Bar tooltip color from it. */
  readonly fill: string;
}

const config = {
  review: { color: "var(--chart-1)" },
  active: { color: "var(--chart-2)" },
  closed: { color: "var(--chart-3)" },
} satisfies ChartConfig;

export const PipelineChart = ({
  data,
  className,
}: {
  data: readonly PipelineDatum[];
  className?: string;
}) => {
  const { t } = useTranslation("dashboard");

  return (
    <Card
      role="group"
      className={cn("bg-background h-fit", className)}
      aria-label={t("nextjob.applications.charts.pipelineAria")}
    >
      <CardHeader>
        <CardTitle className="text-base">
          {t("nextjob.applications.charts.pipelineTitle")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {/* Recharts composes LTR; keep the plot fixed and let labels flip via
            dir="auto" so Arabic axis text reads correctly. */}
        <div dir="ltr">
          <ChartContainer config={config} className="aspect-auto h-32 w-full">
            <BarChart
              data={data}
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
                tick={{ fontSize: 12, fill: "var(--color-muted-foreground)" }}
              />
              <ChartTooltip
                cursor={false}
                content={<ChartTooltipContent hideLabel />}
              />
              <Bar dataKey="count" radius={5} barSize={18}>
                {data.map((entry) => (
                  <Cell key={entry.id} fill={`var(--color-${entry.id})`} />
                ))}
              </Bar>
            </BarChart>
          </ChartContainer>
        </div>
      </CardContent>
    </Card>
  );
};
