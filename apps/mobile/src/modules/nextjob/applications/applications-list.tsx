import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FlatList, View } from "react-native";

import { useTranslation } from "@workspace/i18n";
import { HttpStatusCode } from "@workspace/shared/constants";
import { InitialsAvatar } from "@workspace/ui-mobile/avatar";
import { Badge } from "@workspace/ui-mobile/badge";
import { Button } from "@workspace/ui-mobile/button";
import { Card, CardContent } from "@workspace/ui-mobile/card";
import { Spinner } from "@workspace/ui-mobile/spinner";
import { Text } from "@workspace/ui-mobile/text";

import { api } from "~/lib/api";

import type { applicationUiStatusSchema } from "@workspace/api/schema";

type ApplicationUiStatus =
  (typeof applicationUiStatusSchema)["options"][number];

interface ApplicationItem {
  id: string;
  company: string;
  title: string;
  status: ApplicationUiStatus;
  updatedAt: string;
}

// Same keys as the web workspace, in the shared dashboard namespace.
const STATUS_LABEL_KEYS = {
  Saved: "saved",
  Preparing: "preparing",
  "Needs Approval": "needsApproval",
  Ready: "ready",
  Submitting: "submitting",
  "Submission Uncertain": "submissionUncertain",
  Confirmed: "confirmed",
  Interview: "interview",
  Offer: "offer",
  Rejected: "rejected",
  Withdrawn: "withdrawn",
  Failed: "failed",
} as const satisfies Record<ApplicationUiStatus, string>;

function getStatusClasses(status: ApplicationUiStatus): {
  badge: string;
  text: string;
} {
  switch (status) {
    case "Needs Approval":
    case "Submission Uncertain":
      return {
        badge: "bg-amber-500/10 border-amber-500/25",
        text: "text-amber-700 dark:text-amber-300",
      };
    case "Confirmed":
    case "Ready":
    case "Offer":
      return {
        badge: "bg-emerald-500/10 border-emerald-500/25",
        text: "text-emerald-700 dark:text-emerald-300",
      };
    case "Interview":
    case "Submitting":
      return {
        badge: "bg-blue-500/10 border-blue-500/25",
        text: "text-blue-700 dark:text-blue-300",
      };
    case "Failed":
    case "Rejected":
      return {
        badge: "bg-red-500/10 border-red-500/25",
        text: "text-red-700 dark:text-red-300",
      };
    default:
      return {
        badge: "bg-muted border-border",
        text: "text-muted-foreground",
      };
  }
}

export function ApplicationsList() {
  const { t, i18n } = useTranslation("dashboard");
  const queryClient = useQueryClient();

  const {
    data: applications,
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["nextjob", "applications", "list"],
    queryFn: async (): Promise<ApplicationItem[]> => {
      const res = await api.nextjob.applications.$get();
      if (!res.ok) {
        throw new Error("Failed to load applications");
      }
      const json = await res.json();
      return json.applications.map((app) => ({
        id: app.id,
        company: app.company,
        title: app.roleTitle,
        status: app.uiStatus,
        updatedAt: app.updatedAt,
      }));
    },
  });

  const onActionSuccess = () => {
    void queryClient.invalidateQueries({
      queryKey: ["nextjob", "applications", "list"],
    });
    void queryClient.invalidateQueries({
      queryKey: ["nextjob", "today"],
    });
  };

  const approveMutation = useMutation({
    mutationFn: async (applicationId: string) => {
      const res = await api.nextjob.applications.approve.$post({
        json: { applicationId },
      });
      if (!res.ok) {
        throw new Error(
          res.status === HttpStatusCode.PAYMENT_REQUIRED
            ? t("nextjob.dashboard.paymentRequired")
            : t("nextjob.dashboard.actionFailed"),
        );
      }
      return res.json();
    },
    onSuccess: onActionSuccess,
  });

  const confirmSubmitMutation = useMutation({
    mutationFn: async (applicationId: string) => {
      const res = await api.nextjob.applications.submit.$post({
        json: { applicationId, hasConfirmationSignal: true },
      });
      if (!res.ok) {
        throw new Error(
          res.status === HttpStatusCode.PAYMENT_REQUIRED
            ? t("nextjob.dashboard.paymentRequired")
            : t("nextjob.dashboard.actionFailed"),
        );
      }
      return res.json();
    },
    onSuccess: onActionSuccess,
  });

  const isApproving = (applicationId: string) =>
    approveMutation.isPending && approveMutation.variables === applicationId;

  const isConfirming = (applicationId: string) =>
    confirmSubmitMutation.isPending &&
    confirmSubmitMutation.variables === applicationId;

  return (
    <FlatList
      data={applications}
      keyExtractor={(item) => item.id}
      showsVerticalScrollIndicator={false}
      contentContainerClassName="gap-3.5 py-4 pb-10"
      ListHeaderComponent={
        <View className="mb-1">
          <Text className="text-2xl font-bold">
            {t("nextjob.applications.title")}
          </Text>
          <Text className="text-muted-foreground">
            {t("nextjob.applications.subtitle")}
          </Text>
        </View>
      }
      ListEmptyComponent={
        isPending ? (
          <View className="items-center py-8">
            <Spinner />
          </View>
        ) : isError ? (
          <Card>
            <CardContent className="items-center gap-3 py-8">
              <Text className="font-semibold">
                {t("nextjob.applications.errorTitle")}
              </Text>
              <Text className="text-muted-foreground mt-1 text-center text-xs">
                {t("nextjob.applications.errorDescription")}
              </Text>
              <Button
                size="sm"
                variant="outline"
                onPress={() => void refetch()}
              >
                <Text>{t("nextjob.dashboard.retry")}</Text>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="items-center py-8">
              <Text className="font-semibold">
                {t("nextjob.applications.emptyTitle")}
              </Text>
              <Text className="text-muted-foreground mt-1 text-center text-xs">
                {t("nextjob.applications.emptyDescription")}
              </Text>
            </CardContent>
          </Card>
        )
      }
      renderItem={({ item: app }) => {
        const colors = getStatusClasses(app.status);
        return (
          <Card>
            <CardContent className="flex-row items-center gap-4 p-4">
              <InitialsAvatar
                name={app.company}
                className="size-12 rounded-xl"
                textClassName="text-base font-bold"
              />
              <View className="flex-1 gap-1">
                <Text className="text-base font-bold" numberOfLines={1}>
                  {app.title}
                </Text>
                <Text className="text-muted-foreground text-sm">
                  {app.company}
                </Text>

                <View className="mt-2 flex-row items-center justify-between">
                  <Badge variant="outline" className={colors.badge}>
                    <Text className={`text-xs font-semibold ${colors.text}`}>
                      {t(
                        `nextjob.applications.workspace.statuses.${STATUS_LABEL_KEYS[app.status]}`,
                      )}
                    </Text>
                  </Badge>
                  <Text
                    style={{ fontVariant: ["tabular-nums"] }}
                    className="text-muted-foreground text-xs"
                  >
                    {new Date(app.updatedAt).toLocaleDateString(i18n.language, {
                      month: "short",
                      day: "numeric",
                    })}
                  </Text>
                </View>

                {app.status === "Needs Approval" ? (
                  <Button
                    size="sm"
                    className="mt-2 self-start"
                    disabled={isApproving(app.id)}
                    onPress={() => approveMutation.mutate(app.id)}
                  >
                    <Text>
                      {isApproving(app.id)
                        ? t("nextjob.applications.approving")
                        : t("nextjob.applications.approve")}
                    </Text>
                  </Button>
                ) : null}

                {app.status === "Ready" ||
                app.status === "Submission Uncertain" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2 self-start"
                    disabled={isConfirming(app.id)}
                    onPress={() => confirmSubmitMutation.mutate(app.id)}
                  >
                    <Text>
                      {isConfirming(app.id)
                        ? t("nextjob.applications.confirming")
                        : t("nextjob.applications.confirmSubmit")}
                    </Text>
                  </Button>
                ) : null}
              </View>
            </CardContent>
          </Card>
        );
      }}
    />
  );
}
