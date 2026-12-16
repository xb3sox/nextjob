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

import type {
  applicationUiStatusSchema,
  replyTrackingSchema,
} from "@workspace/api/schema";
import type * as z from "zod";

type ApplicationUiStatus =
  (typeof applicationUiStatusSchema)["options"][number];

interface ApplicationItem {
  id: string;
  company: string;
  title: string;
  status: ApplicationUiStatus;
  updatedAt: string;
  replies: z.infer<typeof replyTrackingSchema>["entries"];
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
        badge: "bg-warning/10 border-warning/25",
        text: "text-warning",
      };
    case "Confirmed":
    case "Ready":
    case "Offer":
      return {
        badge: "bg-success/10 border-success/25",
        text: "text-success",
      };
    case "Interview":
    case "Submitting":
      return {
        badge: "bg-primary/10 border-primary/25",
        text: "text-primary",
      };
    case "Failed":
    case "Rejected":
      return {
        badge: "bg-destructive/10 border-destructive/25",
        text: "text-destructive",
      };
    default:
      return {
        badge: "bg-muted border-border",
        text: "text-muted-foreground",
      };
  }
}

export function ApplicationsList({ selectedId }: { selectedId?: string }) {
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
        replies: app.replyTracking?.entries ?? [],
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
      data={
        selectedId
          ? applications?.filter((app) => app.id === selectedId)
          : applications
      }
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
        const statusLabel = t(
          `nextjob.applications.workspace.statuses.${STATUS_LABEL_KEYS[app.status]}`,
        );
        // Labels start with the visible text (WCAG 2.5.3, label in name).
        const jobLabel = { title: app.title, company: app.company };
        const approveText = isApproving(app.id)
          ? t("nextjob.applications.approving")
          : t("nextjob.applications.approve");
        const confirmText = isConfirming(app.id)
          ? t("nextjob.applications.confirming")
          : t("nextjob.applications.confirmSubmit");
        return (
          <Card>
            <CardContent className="flex-row items-center gap-4 p-4">
              {/* Decorative: the company name is read from the text below. */}
              <View
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <InitialsAvatar
                  name={app.company}
                  className="size-12 rounded-xl"
                  textClassName="text-base font-bold"
                />
              </View>
              <View className="flex-1 gap-1">
                <Text className="text-base font-bold" numberOfLines={1}>
                  {app.title}
                </Text>
                <Text className="text-muted-foreground text-sm">
                  {app.company}
                </Text>

                <View className="mt-2 flex-row items-center justify-between">
                  <Badge
                    variant="outline"
                    className={colors.badge}
                    accessible
                    accessibilityLabel={t("nextjob.mobile.a11y.status", {
                      status: statusLabel,
                    })}
                  >
                    <Text className={`text-xs font-semibold ${colors.text}`}>
                      {statusLabel}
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

                {selectedId &&
                  app.replies.map((entry) => (
                    <View key={entry.id}>
                      <Text>
                        {t(`nextjob.applications.replies.kinds.${entry.kind}`)}
                      </Text>
                      <Text>
                        {entry.source} ·{" "}
                        {new Date(entry.occurredAt).toLocaleString(
                          i18n.language,
                        )}
                      </Text>
                      {entry.deadline && (
                        <Text>
                          {t("nextjob.applications.replies.deadline")} ·{" "}
                          {new Date(entry.deadline.at).toLocaleString(
                            i18n.language,
                            { timeZone: entry.deadline.timeZone },
                          )}{" "}
                          ({entry.deadline.timeZone})
                        </Text>
                      )}
                    </View>
                  ))}
                {app.status === "Needs Approval" ? (
                  <Button
                    size="sm"
                    className="mt-2 self-start"
                    disabled={isApproving(app.id)}
                    accessibilityLabel={t("nextjob.mobile.a11y.actionForJob", {
                      ...jobLabel,
                      action: approveText,
                    })}
                    accessibilityState={{ busy: isApproving(app.id) }}
                    onPress={() => approveMutation.mutate(app.id)}
                  >
                    <Text>{approveText}</Text>
                  </Button>
                ) : null}

                {app.status === "Ready" ||
                app.status === "Submission Uncertain" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2 self-start"
                    disabled={isConfirming(app.id)}
                    accessibilityLabel={t("nextjob.mobile.a11y.actionForJob", {
                      ...jobLabel,
                      action: confirmText,
                    })}
                    accessibilityState={{ busy: isConfirming(app.id) }}
                    onPress={() => confirmSubmitMutation.mutate(app.id)}
                  >
                    <Text>{confirmText}</Text>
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
