import { useQuery } from "@tanstack/react-query";
import { View } from "react-native";

import { BillingReference } from "@workspace/billing";

import { authClient } from "~/lib/auth";
import { BillingEmpty, BillingLoading } from "~/modules/billing/layout";
import { billing } from "~/modules/billing/lib/api";
import { OrdersList } from "~/modules/billing/orders/list/orders-list";
import { BillingInfo } from "~/modules/billing/portal/billing-info";
import { RestorePurchases } from "~/modules/billing/restore-purchases";
import { SubscriptionsList } from "~/modules/billing/subscriptions/list/subscriptions-list";
import { ScrollView } from "~/modules/common/styled";

export default function Billing() {
  const session = authClient.useSession();
  const userId = session.data?.user.id ?? "";
  const summary = useQuery({
    ...billing.queries.summary.get(userId),
    enabled: !!userId,
  });

  if (summary.isPending) {
    return <BillingLoading />;
  }

  const hasPurchases = summary.data?.some(
    (customer) =>
      customer.subscriptions.length > 0 || customer.orders.length > 0,
  );

  if (summary.isError || !hasPurchases) {
    return (
      <View className="bg-background flex-1">
        <BillingEmpty referenceType={BillingReference.USER} />
        <View className="px-6 pb-4">
          <RestorePurchases userId={userId} />
        </View>
      </View>
    );
  }

  return (
    <ScrollView
      className="bg-background px-6"
      contentContainerClassName="gap-8 pt-4 pb-8"
      showsVerticalScrollIndicator={false}
    >
      <SubscriptionsList
        referenceId={userId}
        referenceType={BillingReference.USER}
      />
      <OrdersList referenceId={userId} referenceType={BillingReference.USER} />
      <BillingInfo referenceId={userId} referenceType={BillingReference.USER} />
      <RestorePurchases userId={userId} />
    </ScrollView>
  );
}
