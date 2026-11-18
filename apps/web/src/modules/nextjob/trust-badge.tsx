"use client";

import { useTranslation } from "@workspace/i18n";
import { Badge } from "@workspace/ui-web/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { CircularProgress } from "@workspace/ui-web/circular-progress";
import { Icons } from "@workspace/ui-web/icons";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui-web/tooltip";
import {
  Trace,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@workspace/ui-web/trace";

import type {
  postingFlagSchema,
  trustScoreSchema,
} from "@workspace/api/schema";
import type { TFunction } from "i18next";
import type * as z from "zod";

type TrustScore = z.infer<typeof trustScoreSchema>;
type PostingFlag = z.infer<typeof postingFlagSchema>;

const getTrustBadgeVariant = (label: TrustScore["label"]) => {
  switch (label) {
    case "trusted":
      return "success" as const;
    case "flagged":
      return "destructive" as const;
    default:
      // Worth a look before applying; not a failure.
      return "warning" as const;
  }
};

const getTrustLabel = (label: TrustScore["label"], t: TFunction<"dashboard">) =>
  t(`nextjob.trust.${label}`);

const getTrustIcon = (label: TrustScore["label"]) => {
  switch (label) {
    case "trusted":
      return <Icons.ShieldCheck />;
    case "flagged":
      return <Icons.AlertCircle />;
    default:
      return <Icons.Eye />;
  }
};

interface TrustBadgeProps {
  readonly trustScore: TrustScore;
}

export const TrustBadge = ({ trustScore }: TrustBadgeProps) => {
  const { t } = useTranslation("dashboard");
  const label = getTrustLabel(trustScore.label, t);
  const topReasons = trustScore.reasons.slice(0, 2);

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Badge
            variant={getTrustBadgeVariant(trustScore.label)}
            className="focus-visible:ring-ring/40 cursor-help focus-visible:ring-[3px] focus-visible:outline-none"
            tabIndex={0}
          />
        }
      >
        {getTrustIcon(trustScore.label)}
        <span>{label}</span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">
        <span className="sr-only">
          {t("nextjob.trust.badgeAria", { label })}
        </span>
        {topReasons.length > 0 ? (
          <ul className="flex flex-col gap-1 text-[11px]">
            {topReasons.map((reason, idx) => (
              <li key={idx}>{reason}</li>
            ))}
          </ul>
        ) : (
          <span className="text-[11px]">{t("nextjob.trust.noReasons")}</span>
        )}
      </TooltipContent>
    </Tooltip>
  );
};

interface TrustScoreCardProps {
  readonly trustScore: TrustScore;
  readonly postingFlags?: PostingFlag[];
}

export const TrustScoreCard = ({
  trustScore,
  postingFlags,
}: TrustScoreCardProps) => {
  const { t } = useTranslation("dashboard");
  const label = getTrustLabel(trustScore.label, t);
  const hasFlags = (postingFlags?.length ?? 0) > 0;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
        <div className="flex flex-col gap-0.5">
          <CardTitle className="text-sm">
            {t("nextjob.trust.cardTitle")}
          </CardTitle>
          <CardDescription className="text-xs">{label}</CardDescription>
        </div>
        <CircularProgress
          value={trustScore.score}
          size={44}
          strokeWidth={3.5}
          aria-label={t("nextjob.trust.scoreAria", { score: trustScore.score })}
          progressClassName={
            trustScore.label === "flagged"
              ? "text-destructive"
              : trustScore.label === "trusted"
                ? "text-success"
                : "text-primary"
          }
          renderLabel={(v) => `${v}`}
        />
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-xs">
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground text-[11px] font-medium">
            {t("nextjob.trust.reasonsHeading")}
          </span>
          {trustScore.reasons.length === 0 ? (
            <p className="text-muted-foreground text-[11px]">
              {t("nextjob.trust.noReasons")}
            </p>
          ) : (
            <Trace>
              {trustScore.reasons.map((reason, idx) => (
                <TraceLine key={idx} className="text-xs">
                  <TraceIcon
                    className={
                      trustScore.label === "flagged"
                        ? "text-destructive"
                        : "text-primary"
                    }
                  >
                    <Icons.Info />
                  </TraceIcon>
                  <TraceTitle className="overflow-visible whitespace-normal">
                    {reason}
                  </TraceTitle>
                </TraceLine>
              ))}
            </Trace>
          )}
        </div>

        {hasFlags && (
          <div className="flex flex-col gap-1.5">
            <span className="text-muted-foreground text-[11px] font-medium">
              {t("nextjob.trust.flagsHeading")}
            </span>
            {(postingFlags ?? []).map((flag, idx) => (
              <div
                key={idx}
                className="flex flex-col gap-0.5 rounded-md border p-2"
              >
                <div className="flex items-center gap-1.5">
                  <Badge
                    variant={
                      flag.severity === "warning" ? "destructive" : "outline"
                    }
                    className="text-[10px]"
                  >
                    {flag.severity === "warning"
                      ? t("nextjob.trust.flagWarning")
                      : t("nextjob.trust.flagInfo")}
                  </Badge>
                  <span className="text-[11px] font-medium">{flag.kind}</span>
                </div>
                <p className="text-muted-foreground line-clamp-2 text-[11px]">
                  {flag.excerpt}
                </p>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
