import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { View } from "react-native";

import { useTranslation } from "@workspace/i18n";
import { Badge } from "@workspace/ui-mobile/badge";
import { Button } from "@workspace/ui-mobile/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui-mobile/card";
import { Progress } from "@workspace/ui-mobile/progress";
import { Spinner } from "@workspace/ui-mobile/spinner";
import { Text } from "@workspace/ui-mobile/text";

import { pathsConfig } from "~/config/paths";
import { api } from "~/lib/api";

interface TodaySnapshot {
  /** Server-computed count of applications submitted today (server-local date). */
  appliedToday?: number;
  dailyTarget: number;
  pendingApproval: number;
  topMatchCount: number;
  verifiedClaims: number;
  automationMode: "review_first" | "auto_apply";
}

export function DashboardSummary() {
  const { t } = useTranslation("dashboard");
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["nextjob", "today"],
    queryFn: async (): Promise<TodaySnapshot> => {
      const res = await api.nextjob.today.$get();
      if (!res.ok) {
        throw new Error("Failed to load today's pipeline");
      }
      const json = await res.json();
      return {
        appliedToday: json.metrics.appliedTodayCount,
        dailyTarget: json.preferences.dailyApplicationCap,
        pendingApproval: json.metrics.applicationsReadyForApprovalCount,
        topMatchCount: json.metrics.suitableJobsCount,
        verifiedClaims: new Set(
          json.documents.flatMap((doc) => doc.sourceClaimIds),
        ).size,
        automationMode: json.preferences.automationMode,
      };
    },
  });

  if (isPending) {
    return (
      <View className="items-center py-10">
        <Spinner />
      </View>
    );
  }

  if (isError || !data) {
    return (
      <View className="items-center justify-center gap-3 py-16">
        <Text className="text-center text-lg font-semibold">
          {t("nextjob.dashboard.pipelineErrorTitle")}
        </Text>
        <Text className="text-muted-foreground text-center">
          {t("nextjob.dashboard.pipelineErrorDescription")}
        </Text>
        <Button variant="outline" onPress={() => void refetch()}>
          <Text>{t("nextjob.dashboard.retry")}</Text>
        </Button>
      </View>
    );
  }

  const appliedToday = data.appliedToday;
  const progressPct =
    appliedToday != null && data.dailyTarget > 0
      ? Math.min(100, Math.round((appliedToday / data.dailyTarget) * 100))
      : 0;

  return (
    <View className="gap-5">
      {appliedToday != null ? (
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>{t("nextjob.dashboard.dailyCapTitle")}</CardTitle>
            <Badge variant="outline">
              <Text className="text-xs font-medium">
                {data.automationMode === "auto_apply"
                  ? t("nextjob.dashboard.assistedQueue")
                  : t("nextjob.dashboard.reviewFirst")}
              </Text>
            </Badge>
          </CardHeader>
          <CardContent className="gap-3">
            <View className="flex-row items-end justify-between">
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className="text-3xl font-bold"
              >
                {appliedToday}
              </Text>
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className="text-muted-foreground pb-1"
              >
                {t("nextjob.dashboard.dailyCapSuffix", {
                  count: data.dailyTarget,
                })}
              </Text>
            </View>
            <Progress value={progressPct} className="w-full" />
            <Text
              style={{ fontVariant: ["tabular-nums"] }}
              className="text-muted-foreground text-xs"
            >
              {t("nextjob.dashboard.verifiedClaimsCount", {
                count: data.verifiedClaims,
              })}
            </Text>
          </CardContent>
        </Card>
      ) : null}

      <View className="flex-row gap-3">
        <Card className="flex-1">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              {t("nextjob.dashboard.needsApproval")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Text
              style={{ fontVariant: ["tabular-nums"] }}
              className="text-primary text-3xl font-bold"
            >
              {data.pendingApproval}
            </Text>
          </CardContent>
        </Card>

        <Card className="flex-1">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              {t("nextjob.dashboard.topMatches")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Text
              style={{ fontVariant: ["tabular-nums"] }}
              className="text-foreground text-3xl font-bold"
            >
              {data.topMatchCount}
            </Text>
          </CardContent>
        </Card>
      </View>

      <View className="gap-2.5">
        <Text className="mb-1 text-base font-semibold">
          {t("nextjob.dashboard.quickActions")}
        </Text>
        <Button
          variant="default"
          onPress={() => router.navigate(pathsConfig.dashboard.user.jobs)}
        >
          <Text>{t("nextjob.dashboard.reviewMatchingRoles")}</Text>
        </Button>
        <Button
          variant="outline"
          onPress={() =>
            router.navigate(pathsConfig.dashboard.user.applications)
          }
        >
          <Text>{t("nextjob.dashboard.inspectApprovalQueue")}</Text>
        </Button>
        <Button
          variant="outline"
          onPress={() => router.navigate(pathsConfig.dashboard.user.ai)}
        >
          <Text>{t("nextjob.dashboard.openCareerCopilot")}</Text>
        </Button>
      </View>
    </View>
  );
}
