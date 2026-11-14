import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { View } from "react-native";

import { Badge } from "@workspace/ui-mobile/badge";
import { Button } from "@workspace/ui-mobile/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui-mobile/card";
import { Progress } from "@workspace/ui-mobile/progress";
import { Text } from "@workspace/ui-mobile/text";

import { pathsConfig } from "~/config/paths";
import { api } from "~/lib/api";

interface TodaySnapshot {
  dailyApplied: number;
  dailyTarget: number;
  pendingApproval: number;
  topMatchCount: number;
  verifiedClaims: number;
  automationMode: "review_first" | "auto_apply";
}

const FALLBACK_SNAPSHOT: TodaySnapshot = {
  dailyApplied: 4,
  dailyTarget: 15,
  pendingApproval: 2,
  topMatchCount: 6,
  verifiedClaims: 12,
  automationMode: "review_first",
};

export function DashboardSummary() {
  const { data } = useQuery({
    queryKey: ["nextjob", "today"],
    queryFn: async (): Promise<TodaySnapshot> => {
      try {
        const res = await api.nextjob.today.$get();
        if (!res.ok) return FALLBACK_SNAPSHOT;
        const json = await res.json();
        const todayPrefix = new Date().toISOString().slice(0, 10);
        return {
          dailyApplied: json.applications.filter((app) =>
            app.submittedAt?.startsWith(todayPrefix),
          ).length,
          dailyTarget: json.preferences.dailyApplicationCap,
          pendingApproval: json.metrics.applicationsReadyForApprovalCount,
          topMatchCount: json.metrics.suitableJobsCount,
          verifiedClaims:
            new Set(json.documents.flatMap((doc) => doc.sourceClaimIds)).size ||
            FALLBACK_SNAPSHOT.verifiedClaims,
          automationMode: json.preferences.automationMode,
        };
      } catch {
        return FALLBACK_SNAPSHOT;
      }
    },
    initialData: FALLBACK_SNAPSHOT,
  });

  const progressPct =
    data.dailyTarget > 0
      ? Math.min(100, Math.round((data.dailyApplied / data.dailyTarget) * 100))
      : 0;

  return (
    <View className="gap-5">
      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Daily Application Cap</CardTitle>
          <Badge variant="outline">
            <Text className="text-xs font-medium">
              {data.automationMode === "auto_apply"
                ? "Assisted Queue"
                : "Review First"}
            </Text>
          </Badge>
        </CardHeader>
        <CardContent className="gap-3">
          <View className="flex-row items-end justify-between">
            <Text
              style={{ fontVariant: ["tabular-nums"] }}
              className="text-3xl font-bold"
            >
              {data.dailyApplied}
            </Text>
            <Text
              style={{ fontVariant: ["tabular-nums"] }}
              className="text-muted-foreground pb-1"
            >
              / {data.dailyTarget} daily cap
            </Text>
          </View>
          <Progress value={progressPct} className="w-full" />
          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className="text-muted-foreground text-xs"
          >
            {data.verifiedClaims} verified claims
          </Text>
        </CardContent>
      </Card>

      <View className="flex-row gap-3">
        <Card className="flex-1">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Needs Approval</CardTitle>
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
            <CardTitle className="text-base">Top Matches</CardTitle>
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
        <Text className="mb-1 text-base font-semibold">Quick Actions</Text>
        <Button
          variant="default"
          onPress={() => router.navigate(pathsConfig.dashboard.user.jobs)}
        >
          <Text>Review Matching Roles</Text>
        </Button>
        <Button
          variant="outline"
          onPress={() =>
            router.navigate(pathsConfig.dashboard.user.applications)
          }
        >
          <Text>Inspect Approval Queue</Text>
        </Button>
        <Button
          variant="outline"
          onPress={() => router.navigate(pathsConfig.dashboard.user.ai)}
        >
          <Text>Open Career Copilot</Text>
        </Button>
      </View>
    </View>
  );
}
