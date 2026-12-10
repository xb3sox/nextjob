import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert } from "react-native";

import { useCustomer } from "@workspace/billing-mobile";
import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-mobile/button";
import { Text } from "@workspace/ui-mobile/text";

import { billing } from "~/modules/billing/lib/api";

export const RestorePurchases = ({
  referenceId,
}: {
  readonly referenceId: string;
}) => {
  const { t } = useTranslation("billing");
  const { restorePurchases } = useCustomer();
  const queryClient = useQueryClient();
  const restore = useMutation({
    mutationFn: restorePurchases,
    onSuccess: (hasActivePurchase) => {
      void queryClient.invalidateQueries(
        billing.queries.summary.get(referenceId),
      );
      Alert.alert(
        t(
          hasActivePurchase
            ? "settings.restore.restored"
            : "settings.restore.noActivePurchases",
        ),
      );
    },
    onError: () => Alert.alert(t("settings.restore.error")),
  });

  if (!restorePurchases) return null;

  return (
    <Button
      variant="outline"
      testID="billing-restore-purchases"
      disabled={restore.isPending}
      onPress={() => restore.mutate(referenceId)}
    >
      <Text>{t("settings.restore.action")}</Text>
    </Button>
  );
};
