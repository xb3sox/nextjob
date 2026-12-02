import { useQuery } from "@tanstack/react-query";
import { View } from "react-native";

import { BillingReference } from "@workspace/billing";
import { useTranslation } from "@workspace/i18n";
import { Text } from "@workspace/ui-mobile/text";

import { useBillingReferences } from "~/lib/providers/billing";
import { BillingEmpty, BillingLoading } from "~/modules/billing/layout";
import { billing } from "~/modules/billing/lib/api";
import { OrdersList } from "~/modules/billing/orders/list/orders-list";
import { BillingInfo } from "~/modules/billing/portal/billing-info";
import { RestorePurchases } from "~/modules/billing/restore-purchases";
import { SubscriptionsList } from "~/modules/billing/subscriptions/list/subscriptions-list";
import { ScrollView } from "~/modules/common/styled";

export default function Billing() {
  const { t } = useTranslation("billing");
  const { personal, legacy, restore, isPending } = useBillingReferences();
  const personalSummary = useQuery({
    ...billing.queries.summary.get(personal.id),
    enabled: Boolean(personal.id),
  });
  const legacySummary = useQuery({
    ...billing.queries.summary.get(legacy?.id),
    enabled: Boolean(legacy?.id) && !isPending,
  });

  if (
    isPending ||
    personalSummary.isPending ||
    (legacy && legacySummary.isPending)
  ) {
    return <BillingLoading />;
  }

  const hasPersonalPurchases = personalSummary.data?.some(
    (customer) =>
      customer.subscriptions.length > 0 || customer.orders.length > 0,
  );
  const hasLegacyPurchases = legacySummary.data?.some(
    (customer) =>
      customer.subscriptions.length > 0 || customer.orders.length > 0,
  );
  const legacyPurchases = legacy && hasLegacyPurchases ? legacy : null;
  const restorePersonal = restore?.type === BillingReference.USER;

  if (!hasPersonalPurchases && !legacyPurchases) {
    return (
      <View className="bg-background flex-1">
        <BillingEmpty
          referenceType={BillingReference.USER}
          showUpgrade={restorePersonal}
        />
        {restorePersonal && (
          <View className="px-6 pb-4">
            <RestorePurchases referenceId={personal.id} />
          </View>
        )}
      </View>
    );
  }

  return (
    <ScrollView
      className="bg-background px-6"
      contentContainerClassName="gap-8 pt-4 pb-8"
      showsVerticalScrollIndicator={false}
    >
      {hasPersonalPurchases && <PurchasedPlans reference={personal} />}
      {restorePersonal && <RestorePurchases referenceId={personal.id} />}
      {legacyPurchases && (
        <View className="gap-5">
          <Text className="text-2xl font-semibold">
            {t("settings.legacySubscription")}
          </Text>
          <PurchasedPlans reference={legacyPurchases} />
          {restore?.id === legacyPurchases.id && (
            <RestorePurchases referenceId={legacyPurchases.id} />
          )}
        </View>
      )}
    </ScrollView>
  );
}

const PurchasedPlans = ({
  reference,
}: {
  readonly reference: { readonly id: string; readonly type: BillingReference };
}) => (
  <View className="gap-8">
    <SubscriptionsList
      referenceId={reference.id}
      referenceType={reference.type}
    />
    <OrdersList referenceId={reference.id} referenceType={reference.type} />
    <BillingInfo referenceId={reference.id} referenceType={reference.type} />
  </View>
);
