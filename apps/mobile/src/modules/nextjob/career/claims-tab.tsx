import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FlatList, View } from "react-native";

import { useTranslation } from "@workspace/i18n";
import { HttpStatusCode } from "@workspace/shared/constants";
import { Badge } from "@workspace/ui-mobile/badge";
import {
  BottomSheet,
  BottomSheetCloseTrigger,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetHeader,
  BottomSheetScrollView,
  BottomSheetTitle,
  useBottomSheet,
} from "@workspace/ui-mobile/bottom-sheet";
import { Button } from "@workspace/ui-mobile/button";
import { Card, CardContent } from "@workspace/ui-mobile/card";
import { Spinner } from "@workspace/ui-mobile/spinner";
import { Text } from "@workspace/ui-mobile/text";

import { api } from "~/lib/api";

type ClaimStatus =
  | "unverified"
  | "pending_review"
  | "verified"
  | "disputed"
  | "rejected"
  | "archived";

type ClaimCategory =
  | "summary"
  | "experience"
  | "education"
  | "skill"
  | "project"
  | "certification"
  | "achievement"
  | "recommendation"
  | "portfolio"
  | "language";

interface ClaimItem {
  id: string;
  category: ClaimCategory;
  title: string;
  organization: string | null;
  verificationStatus: ClaimStatus;
  updatedAt: string;
}

type ClaimAction = "confirm" | "reject";

const STATUS_LABEL_KEYS: Record<
  ClaimStatus,
  `nextjob.career.claims.statuses.${ClaimStatus}`
> = {
  unverified: "nextjob.career.claims.statuses.unverified",
  pending_review: "nextjob.career.claims.statuses.pending_review",
  verified: "nextjob.career.claims.statuses.verified",
  disputed: "nextjob.career.claims.statuses.disputed",
  rejected: "nextjob.career.claims.statuses.rejected",
  archived: "nextjob.career.claims.statuses.archived",
} as const;

const STATUS_VARIANTS: Record<
  ClaimStatus,
  "success" | "secondary" | "destructive" | "outline"
> = {
  verified: "success",
  pending_review: "secondary",
  unverified: "secondary",
  disputed: "secondary",
  rejected: "destructive",
  archived: "outline",
} as const;

const CATEGORY_LABEL_KEYS: Record<
  ClaimCategory,
  `nextjob.career.claims.categories.${ClaimCategory}`
> = {
  summary: "nextjob.career.claims.categories.summary",
  experience: "nextjob.career.claims.categories.experience",
  education: "nextjob.career.claims.categories.education",
  skill: "nextjob.career.claims.categories.skill",
  project: "nextjob.career.claims.categories.project",
  certification: "nextjob.career.claims.categories.certification",
  achievement: "nextjob.career.claims.categories.achievement",
  recommendation: "nextjob.career.claims.categories.recommendation",
  portfolio: "nextjob.career.claims.categories.portfolio",
  language: "nextjob.career.claims.categories.language",
} as const;

const ACTIONABLE_STATUSES = new Set<ClaimStatus>([
  "unverified",
  "pending_review",
  "disputed",
]);

const isActionable = (status: ClaimStatus): boolean =>
  ACTIONABLE_STATUSES.has(status);

export function ClaimsTab() {
  const { t, i18n } = useTranslation("dashboard");
  const queryClient = useQueryClient();
  const {
    ref: sheetRef,
    open: openSheet,
    close: closeSheet,
  } = useBottomSheet();

  const [pendingAction, setPendingAction] = useState<{
    claim: ClaimItem;
    action: ClaimAction;
  } | null>(null);

  const {
    data: claims,
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["nextjob", "career", "workspace"],
    queryFn: async (): Promise<ClaimItem[]> => {
      const res = await api.nextjob.career.$get();
      if (!res.ok) {
        throw new Error(t("nextjob.mobile.claims.loadFailed"));
      }
      const json = await res.json();
      return json.claims.map((claim) => ({
        id: claim.id,
        category: claim.category,
        title: claim.title,
        organization: claim.organization,
        verificationStatus: claim.verificationStatus,
        updatedAt: claim.updatedAt,
      }));
    },
  });

  const verifyMutation = useMutation({
    mutationFn: async (input: { claimId: string; action: ClaimAction }) => {
      const res = await api.nextjob.career.claims.verify.$post({
        json: { claimId: input.claimId, action: input.action },
      });
      if (!res.ok) {
        throw new Error(
          res.status === HttpStatusCode.PAYMENT_REQUIRED
            ? t("nextjob.dashboard.paymentRequired")
            : t("nextjob.mobile.claims.actionFailed"),
        );
      }
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["nextjob", "career", "workspace"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["nextjob", "today"],
      });
      closeSheet();
    },
  });

  const openConfirmSheet = (claim: ClaimItem, action: ClaimAction) => {
    setPendingAction({ claim, action });
    openSheet();
  };

  const handleConfirm = () => {
    if (!pendingAction) return;
    verifyMutation.mutate({
      claimId: pendingAction.claim.id,
      action: pendingAction.action,
    });
  };

  const isPendingFor = (claimId: string) =>
    verifyMutation.isPending && verifyMutation.variables?.claimId === claimId;

  const renderActionButtons = (claim: ClaimItem) => {
    if (!isActionable(claim.verificationStatus)) return null;

    return (
      <View className="mt-3 flex-row gap-2">
        <Button
          size="sm"
          className="flex-1"
          disabled={isPendingFor(claim.id)}
          accessibilityLabel={t("nextjob.mobile.a11y.actionFor", {
            action: t("nextjob.mobile.claims.verify"),
            title: claim.title,
          })}
          onPress={() => openConfirmSheet(claim, "confirm")}
        >
          <Text>{t("nextjob.mobile.claims.verify")}</Text>
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="flex-1"
          disabled={isPendingFor(claim.id)}
          accessibilityLabel={t("nextjob.mobile.a11y.actionFor", {
            action: t("nextjob.mobile.claims.reject"),
            title: claim.title,
          })}
          onPress={() => openConfirmSheet(claim, "reject")}
        >
          <Text>{t("nextjob.mobile.claims.reject")}</Text>
        </Button>
      </View>
    );
  };

  return (
    // Fills the tab so the list scrolls inside it.
    <BottomSheet className="flex-1">
      <FlatList
        data={claims}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-3 px-6 pb-10 pt-2"
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View className="mb-1 gap-1">
            <Text className="text-2xl font-bold">
              {t("nextjob.mobile.claims.title")}
            </Text>
            <Text className="text-muted-foreground">
              {t("nextjob.mobile.claims.description")}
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
                  {t("nextjob.mobile.claims.loadFailed")}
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
                  {t("nextjob.mobile.claims.emptyTitle")}
                </Text>
                <Text className="text-muted-foreground mt-1 text-center text-xs">
                  {t("nextjob.mobile.claims.emptyDesc")}
                </Text>
              </CardContent>
            </Card>
          )
        }
        renderItem={({ item: claim }) => (
          <Card>
            <CardContent className="gap-2 p-4">
              <View className="flex-row items-start justify-between gap-3">
                <View className="flex-1 gap-1">
                  <Text className="text-base font-bold" numberOfLines={2}>
                    {claim.title}
                  </Text>
                  <Text className="text-muted-foreground text-sm">
                    {claim.organization ??
                      t("nextjob.mobile.claims.orgUnspecified")}
                  </Text>
                </View>
                <Badge
                  variant={STATUS_VARIANTS[claim.verificationStatus]}
                  accessible
                  accessibilityLabel={t("nextjob.mobile.a11y.status", {
                    status: t(STATUS_LABEL_KEYS[claim.verificationStatus]),
                  })}
                >
                  <Text className="text-xs">
                    {t(STATUS_LABEL_KEYS[claim.verificationStatus])}
                  </Text>
                </Badge>
              </View>

              <View className="flex-row items-center justify-between">
                <Badge variant="outline">
                  <Text className="text-xs">
                    {t(CATEGORY_LABEL_KEYS[claim.category])}
                  </Text>
                </Badge>
                <Text
                  style={{ fontVariant: ["tabular-nums"] }}
                  className="text-muted-foreground text-xs"
                >
                  {new Date(claim.updatedAt).toLocaleDateString(i18n.language, {
                    month: "short",
                    day: "numeric",
                  })}
                </Text>
              </View>

              {renderActionButtons(claim)}
            </CardContent>
          </Card>
        )}
      />

      <BottomSheetContent ref={sheetRef} name="claim-verify-confirm">
        <BottomSheetScrollView>
          <BottomSheetHeader>
            <BottomSheetTitle>
              {pendingAction?.action === "reject"
                ? t("nextjob.mobile.claims.rejectConfirmTitle")
                : t("nextjob.mobile.claims.verifyConfirmTitle")}
            </BottomSheetTitle>
            <BottomSheetDescription>
              {pendingAction?.action === "reject"
                ? t("nextjob.mobile.claims.rejectConfirmDesc")
                : t("nextjob.mobile.claims.verifyConfirmDesc")}
            </BottomSheetDescription>
          </BottomSheetHeader>

          <View className="mt-4 gap-3 pb-4">
            {verifyMutation.isError ? (
              <Text className="text-destructive text-sm">
                {verifyMutation.error instanceof Error
                  ? verifyMutation.error.message
                  : t("nextjob.mobile.claims.networkFailed")}
              </Text>
            ) : null}

            <View className="flex-row gap-2">
              <Button
                variant="outline"
                className="flex-1"
                disabled={verifyMutation.isPending}
                onPress={closeSheet}
              >
                <Text>{t("nextjob.career.claims.cancel")}</Text>
              </Button>
              <Button
                className="flex-1"
                variant={
                  pendingAction?.action === "reject" ? "destructive" : "default"
                }
                disabled={verifyMutation.isPending}
                onPress={handleConfirm}
              >
                <Text>
                  {!pendingAction
                    ? null
                    : verifyMutation.isPending
                      ? pendingAction.action === "reject"
                        ? t("nextjob.mobile.claims.rejecting")
                        : t("nextjob.mobile.claims.verifying")
                      : pendingAction.action === "reject"
                        ? t("nextjob.mobile.claims.reject")
                        : t("nextjob.mobile.claims.verify")}
                </Text>
              </Button>
            </View>

            <BottomSheetCloseTrigger asChild>
              <Button variant="ghost" size="sm" className="mt-1">
                <Text className="text-muted-foreground text-xs">
                  {t("nextjob.dashboard.close")}
                </Text>
              </Button>
            </BottomSheetCloseTrigger>
          </View>
        </BottomSheetScrollView>
      </BottomSheetContent>
    </BottomSheet>
  );
}
