"use client";

import { Cell, Pie, PieChart } from "recharts";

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

// Verification truth is semantic, never theme-palette: moss = verified,
// destructive = conflict/rejected, secondary carries the pending amber under
// the ink brand theme (a dedicated --warning token is the proper fix for
// stock themes; tracked in DECISIONS.md).
const STATUS_COLORS: Record<ClaimVerificationStatus, string> = {
  verified: "var(--color-success)",
  pending_review: "var(--color-secondary)",
  unverified: "var(--color-muted-foreground)",
  disputed: "var(--color-destructive)",
  rejected: "var(--color-destructive)",
  archived: "var(--color-muted-foreground)",
};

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

        {/* Completeness as a ledger line: progress rings are a named
            anti-reference in PRODUCT.md and mirrored badly in RTL. */}
        <p className="text-muted-foreground col-span-2 border-t border-dashed pt-2.5 text-center font-mono text-xs">
          {t("nextjob.career.charts.completeness", {
            value: completeness,
          })}
        </p>
      </CardContent>
    </Card>
  );
};
