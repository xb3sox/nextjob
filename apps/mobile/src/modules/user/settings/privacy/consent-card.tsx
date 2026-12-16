import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { View } from "react-native";

import { useTranslation } from "@workspace/i18n";
import { Card, CardContent } from "@workspace/ui-mobile/card";
import { Spinner } from "@workspace/ui-mobile/spinner";
import { Switch } from "@workspace/ui-mobile/switch";
import { Text } from "@workspace/ui-mobile/text";

import { api } from "~/lib/api";
import { CONSENT_FIELDS } from "~/modules/nextjob/privacy/privacy-actions";

import type { ConsentField } from "~/modules/nextjob/privacy/privacy-actions";

interface ConsentState {
  dataProcessingConsent: boolean;
  aiAnalysisConsent: boolean;
  autoApplyConsent: boolean;
}

const ROW_KEYS: Record<ConsentField, { labelKey: string; descKey: string }> = {
  dataProcessingConsent: {
    labelKey: "nextjob.privacy.consent.dataProcessing",
    descKey: "nextjob.privacy.consent.dataProcessingDesc",
  },
  aiAnalysisConsent: {
    labelKey: "nextjob.privacy.consent.aiAnalysis",
    descKey: "nextjob.privacy.consent.aiAnalysisDesc",
  },
  autoApplyConsent: {
    labelKey: "nextjob.privacy.consent.autoApply",
    descKey: "nextjob.privacy.consent.autoApplyDesc",
  },
};

// Same switches, same order as the web privacy card.
const CONSENT_ROWS = CONSENT_FIELDS.map((field) => ({
  field,
  ...ROW_KEYS[field],
}));

export function ConsentCard() {
  const { t } = useTranslation("dashboard");
  const queryClient = useQueryClient();

  const {
    data: consent,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["nextjob", "privacy", "consent"],
    queryFn: async (): Promise<ConsentState> => {
      const res = await api.nextjob.privacy.consent.$get();
      if (!res.ok) throw new Error("load failed");
      return res.json();
    },
  });

  const mutation = useMutation({
    mutationFn: async (patch: Partial<ConsentState>) => {
      const res = await api.nextjob.privacy.consent.$post({ json: patch });
      if (!res.ok) throw new Error("save failed");
      return res.json();
    },
    // Optimistic then revert on failure: consent must always reflect server
    // truth once the request settles.
    onMutate: async (patch) => {
      await queryClient.cancelQueries({
        queryKey: ["nextjob", "privacy", "consent"],
      });
      const previous = queryClient.getQueryData<ConsentState>([
        "nextjob",
        "privacy",
        "consent",
      ]);
      queryClient.setQueryData<ConsentState>(
        ["nextjob", "privacy", "consent"],
        (old) => (old ? { ...old, ...patch } : old),
      );
      return { previous };
    },
    onError: (_error, _patch, context) => {
      if (context?.previous) {
        queryClient.setQueryData(
          ["nextjob", "privacy", "consent"],
          context.previous,
        );
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: ["nextjob", "privacy", "consent"],
      });
    },
  });

  return (
    <Card>
      <CardContent className="gap-4">
        <View className="gap-1">
          <Text className="font-medium">
            {t("nextjob.privacy.consent.title")}
          </Text>
          <Text className="text-muted-foreground text-xs">
            {t("nextjob.privacy.consent.desc")}
          </Text>
        </View>

        {isError ? (
          <Text
            className="text-destructive text-xs"
            onPress={() => void refetch()}
          >
            {t("nextjob.privacy.consent.saveFailed")}
          </Text>
        ) : !consent ? (
          <Spinner className="size-5" />
        ) : (
          CONSENT_ROWS.map((row) => (
            <View
              key={row.field}
              className="flex-row items-start justify-between gap-6"
            >
              <View className="flex-1 gap-1">
                <Text className="text-sm">
                  {t(row.labelKey as "nextjob.privacy.consent.title")}
                </Text>
                <Text className="text-muted-foreground text-xs">
                  {t(row.descKey as "nextjob.privacy.consent.desc")}
                </Text>
              </View>
              <Switch
                aria-label={
                  t("nextjob.privacy.consent.ariaPrefix") +
                  t(row.labelKey as "nextjob.privacy.consent.title")
                }
                checked={consent[row.field]}
                disabled={mutation.isPending}
                onCheckedChange={(checked) =>
                  mutation.mutate({ [row.field]: checked })
                }
              />
            </View>
          ))
        )}

        {mutation.isError && (
          <Text className="text-destructive text-xs">
            {t("nextjob.privacy.consent.saveFailed")}
          </Text>
        )}
      </CardContent>
    </Card>
  );
}
