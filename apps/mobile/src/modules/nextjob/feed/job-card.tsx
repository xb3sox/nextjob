import { Linking, Pressable, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { useCSSVariable } from "uniwind";

import { useTranslation } from "@workspace/i18n";
import { InitialsAvatar } from "@workspace/ui-mobile/avatar";
import { Badge } from "@workspace/ui-mobile/badge";
import { Text } from "@workspace/ui-mobile/text";

export interface JobFitAnalysis {
  whyMatches: string[];
  requirementsMet: string[];
  missingRequired: string[];
  credibilitySource: string;
  applicationSteps: string[];
}

export interface TrustScore {
  score: number;
  label: "trusted" | "review" | "flagged";
  reasons: string[];
}

export interface Job {
  id: string;
  company: string;
  title: string;
  salary: string | null;
  sourceUrl?: string;
  sourceName?: string;
  location?: string;
  workMode?: string;
  matchScore: number;
  /** Deterministic 1-5 fit rating; not a hiring probability. */
  matchRating?: number;
  /** First hard blocker or preference deal-breaker, shown before the score. */
  vetoReason?: string;
  fitAnalysis?: JobFitAnalysis;
  trustScore?: TrustScore;
}

const WORK_MODES = ["remote", "hybrid", "on-site", "any"] as const;

type WorkMode = (typeof WORK_MODES)[number];

const isWorkMode = (value: string): value is WorkMode =>
  (WORK_MODES as readonly string[]).includes(value);

interface JobCardProps {
  job: Job;
  onInspectFit?: (job: Job) => void;
}

function CircularMatchRing({ value }: { value: number }) {
  const { t } = useTranslation("dashboard");
  const [ringBorderColor] = useCSSVariable(["--border"]).map((bound) =>
    bound?.toString(),
  );
  const size = 54;
  const strokeWidth = 2.5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, value));
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  return (
    <View
      style={{ width: size, height: size }}
      className="items-center justify-center"
      accessibilityLabel={t("nextjob.dashboard.matchScoreAccessibility", {
        score: clamped,
      })}
    >
      <Svg
        width={size}
        height={size}
        style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}
      >
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={ringBorderColor}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="#10b981"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={strokeDashoffset}
          fill="none"
        />
      </Svg>
      <Text
        style={{ fontVariant: ["tabular-nums"] }}
        className="text-foreground text-xs font-semibold"
      >
        {clamped}%
      </Text>
    </View>
  );
}

export function JobCard({ job, onInspectFit }: JobCardProps) {
  const { t } = useTranslation("dashboard");

  return (
    <View className="bg-card border-border h-[410px] w-full justify-between rounded-3xl border p-6 shadow-lg shadow-black/10">
      <View className="gap-4">
        {job.vetoReason ? (
          <Text
            className="text-destructive text-sm font-medium"
            numberOfLines={1}
          >
            {job.vetoReason}
          </Text>
        ) : null}
        <View className="flex-row items-start justify-between">
          <InitialsAvatar
            name={job.company}
            className="size-[58px] rounded-2xl"
            textClassName="text-lg font-bold"
          />
          <CircularMatchRing value={job.matchScore} />
        </View>

        <View className="mt-2 gap-1.5">
          <Text className="text-2xl font-bold" numberOfLines={2}>
            {job.title}
          </Text>
          <Text className="text-muted-foreground text-base font-medium">
            {job.company}
            {job.location ? ` · ${job.location}` : ""}
          </Text>
          {job.sourceUrl && job.sourceName && (
            <Text
              accessibilityRole="link"
              className="text-primary underline"
              onPress={() => {
                if (job.sourceUrl) void Linking.openURL(job.sourceUrl);
              }}
            >
              {job.sourceName}
            </Text>
          )}
          <View className="mt-1 flex-row flex-wrap gap-2">
            {job.workMode && job.workMode !== "any" ? (
              <Badge variant="secondary">
                <Text className="text-xs capitalize">
                  {isWorkMode(job.workMode)
                    ? t(`nextjob.dashboard.workMode.${job.workMode}`)
                    : job.workMode}
                </Text>
              </Badge>
            ) : null}
            {job.matchRating ? (
              <Badge variant="outline">
                <Text className="text-xs">
                  {t("nextjob.dashboard.matchRating", {
                    rating: job.matchRating,
                  })}
                </Text>
              </Badge>
            ) : null}
            {job.trustScore ? (
              <Badge
                variant={
                  job.trustScore.label === "trusted"
                    ? "success"
                    : job.trustScore.label === "flagged"
                      ? "destructive"
                      : "outline"
                }
              >
                <Text className="text-xs">
                  {t(`nextjob.trust.${job.trustScore.label}`)}{" "}
                  {job.trustScore.score}
                </Text>
              </Badge>
            ) : null}
          </View>
        </View>
      </View>

      <View className="gap-3">
        {onInspectFit ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("nextjob.dashboard.inspectFit")}
            onPress={() => onInspectFit(job)}
            className="border-border bg-muted/40 items-center rounded-xl border py-2.5"
          >
            <Text className="text-foreground text-xs font-semibold">
              {t("nextjob.dashboard.inspectFit")}
            </Text>
          </Pressable>
        ) : null}

        {job.salary && (
          <View className="border-border flex-row items-center justify-between border-t pt-4">
            <Text className="text-muted-foreground font-medium">
              {t("nextjob.dashboard.estSalary")}
            </Text>
            <Text
              style={{ fontVariant: ["tabular-nums"] }}
              className="text-lg font-bold"
            >
              {job.salary}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}
